-- Round 18: the outreach form follows the conversation. Safe to run more than once. Run after round 17.
--
-- * Met twice at the same outreach (same phone): their answers are merged AND acted on. Coming now registers
--   them and gives a ticket (before, a second "Coming" was only noted), and a new prayer point is kept.
-- * Prayer: the prayer point also goes to the Prayer page ("From the … outreach"), for the people who already
--   see prayer requests there, so the prayer team prays even when someone else makes the follow-up call.
-- * outreach_seen: as soon as a phone number is typed, the form says if someone on the team already met them.

create or replace function outreach_capture(p_token text, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v outreach_volunteers; o outreaches; c uuid; ctry text; e events; prev outreach_contacts; open text[];
        fn text := nullif(trim(coalesce(p_entry->>'firstName', '')), ''); ln text := nullif(trim(coalesce(p_entry->>'lastName', '')), '');
        ph text; wa text; mail text := nullif(lower(trim(coalesce(p_entry->>'email', ''))), ''); key text; wkey text;
        cid text := nullif(p_entry->>'id', ''); pid uuid; rid text; tk text; st text; already boolean := false; taken int; cap int; cat text;
        pool uuid[]; who uuid; registrar boolean := false; nm text; recent int; vname text; d jsonb;
        merging boolean := false; pt text := nullif(left(trim(coalesce(p_entry->>'prayerPoint', '')), 600), ''); pr prayer_requests;
begin
  select * into v from outreach_volunteers where token = p_token;
  if v.id is null then raise exception 'Open the outreach link again'; end if;
  select * into o from outreaches where church_id = v.church_id and id = v.outreach_id;
  if o.id is null or not outreach_link_open(o) then raise exception 'This outreach link is closed. Ask the outreach lead.'; end if;
  c := o.church_id;
  select country into ctry from churches where id = c;
  open := array(select jsonb_array_elements_text(coalesce(p_entry->'openTo', '[]'::jsonb)));
  if coalesce(array_length(open, 1), 0) = 0 then raise exception 'Tap what they said: at least one'; end if;

  -- Not interested: counted, nothing kept
  if 'none' = any (open) then
    update outreaches set data = jsonb_set(data, '{reached}', to_jsonb(coalesce((data->>'reached')::int, 0) + 1)), updated_at = now() where church_id = c and id = o.id;
    return jsonb_build_object('kind', 'counted');
  end if;
  if not open <@ array['coming', 'maybe', 'church', 'prayer', 'salvation'] then raise exception 'Unknown choice'; end if;
  if 'coming' = any (open) and 'maybe' = any (open) then raise exception 'Choose Coming or Maybe, not both'; end if;
  if cid is null or length(cid) > 60 then raise exception 'Refresh the page and try again'; end if;

  -- Sent twice after a lost signal: the first save stands
  select * into prev from outreach_contacts where church_id = c and id = cid;
  if prev.id is not null then
    return jsonb_strip_nulls(jsonb_build_object('kind', 'saved', 'again', true, 'name', prev.data->>'name', 'ticket', prev.data->>'ticket', 'email', prev.data->>'email',
      'phone', prev.data->>'phone', 'whatsapp', coalesce(prev.data->>'whatsapp', prev.data->>'phone')));
  end if;

  if fn is null or ln is null then raise exception 'Enter their first and last name'; end if;
  if length(regexp_replace(coalesce(p_entry->>'phone', ''), '\D', '', 'g')) < 10 then raise exception 'Enter a phone number with at least 10 digits'; end if;
  if nullif(p_entry->>'whatsapp', '') is not null and length(regexp_replace(p_entry->>'whatsapp', '\D', '', 'g')) < 10 then raise exception 'Enter a WhatsApp number with at least 10 digits'; end if;
  if mail is not null and mail !~ '^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$' then raise exception 'That email doesn''t look right'; end if;
  if not coalesce((p_entry->>'consent')::boolean, false) then raise exception 'Ask if the church may contact them, then tick the box'; end if;

  -- At most 40 people in 10 minutes from one phone (people added with "Add someone with them" don't count)
  if p_entry->>'withId' is null then
    select count(*) into recent from outreach_contacts where church_id = c and data->'by'->>'volunteerId' = v.id
      and data->>'withId' is null and (data->>'at')::timestamptz > now() - interval '10 minutes';
    if recent >= 40 then raise exception 'You''ve added 40 people in 10 minutes. Wait a few minutes, then carry on.'; end if;
  end if;

  ph := intl_phone(p_entry->>'phone', ctry);
  wa := coalesce(nullif(intl_phone(nullif(p_entry->>'whatsapp', ''), ctry), ''), ph);
  key := phone_key(ph, ctry); wkey := phone_key(wa, ctry);
  nm := fn || ' ' || ln;
  vname := (v.data->>'firstName') || ' ' || (v.data->>'lastName');

  -- Met twice at this outreach (same phone): one person with everything they said, and whatever the new answers need
  -- (Coming registers them now, a new prayer point reaches the Prayer page)
  select * into prev from outreach_contacts where church_id = c and data->>'outreachId' = o.id and phone_key(data->>'phone', ctry) = key limit 1;
  if prev.id is not null then
    merging := true; cid := prev.id;
    open := array(select distinct x from (select jsonb_array_elements_text(coalesce(prev.data->'openTo', '[]'::jsonb)) x union select unnest(open)) t);
    if 'coming' = any (open) and 'maybe' = any (open) then open := array_remove(open, 'maybe'); end if;
  end if;

  select id into pid from people where church_id = c and inactive is null and phone_key(phone, ctry) in (key, wkey) limit 1;

  -- Coming: a registration for the event, unless they're registered already
  if 'coming' = any (open) and o.data->>'eventId' is not null then
    select * into e from events where church_id = c and id = o.data->>'eventId';
    if e.id is null or e.status <> 'published' then raise exception 'Registration for this event isn''t open yet'; end if;
    perform pg_advisory_xact_lock(hashtext(c::text || '|' || e.id));
    select id, data->>'ticket', data->>'status' into rid, tk, st from registrations
     where church_id = c and event_id = e.id and data->>'byRegId' is null and phone_key(data->>'phone', ctry) in (key, wkey) limit 1;
    if rid is not null then already := true;
    else
      select coalesce(sum(1 + coalesce((data->>'guests')::int, 0)), 0) into taken from registrations where church_id = c and event_id = e.id and data->>'status' = 'confirmed';
      cap := nullif(e.data->>'capacity', '')::int;
      st := case when coalesce((e.data->>'needsApproval')::boolean, false) then 'pending' when cap is not null and taken + 1 > cap then 'waitlist' else 'confirmed' end;
      select x->>'id' into cat from jsonb_array_elements(coalesce(e.data->'categories', '[]'::jsonb)) x
       where coalesce((x->>'live')::boolean, true) and not coalesce((x->>'private')::boolean, false) limit 1;
      tk := next_event_ticket(c, e);
      rid := gen_random_uuid()::text;
      insert into registrations (id, church_id, event_id, person_id, data)
      values (rid, c, e.id, pid, jsonb_strip_nulls(jsonb_build_object(
        'id', rid, 'eventId', e.id, 'personId', pid, 'name', nm, 'firstName', fn, 'lastName', ln,
        'phone', wa, 'altPhone', case when wa <> ph then ph end, 'email', mail,
        'guests', 0, 'days', '[]'::jsonb, 'answers', '{}'::jsonb, 'type', 'individual', 'category', cat,
        'ticket', tk, 'status', st, 'checkins', '[]'::jsonb, 'sessions', '[]'::jsonb, 'checkinLog', '[]'::jsonb, 'at', now(),
        'source', 'outreach', 'outreachId', o.id, 'contactId', cid, 'recordedById', v.person_id, 'recordedByName', vname)));
    end if;
  end if;

  -- One follow-up person, from the team that fits: church or salvation → follow-up (plus the outreach's extra followers);
  -- prayer only → the prayer department; coming or maybe only → the person who registered them
  -- Gave their life to Christ or visiting the church comes first, then prayer, then the person who registered them.
  -- Only one person calls them; met again, they keep the person already following them up.
  if merging and prev.assignee_id is not null then
    who := prev.assignee_id;
  elsif 'salvation' = any (open) or 'church' = any (open) then
    select array_agg(distinct x) into pool from (
      select gm.person_id x from group_members gm join groups g on g.id = gm.group_id where g.church_id = c and 'followup' = any (g.tags)
      union select gm.person_id from group_members gm where gm.church_id = c and gm.group_id::text = any (array(select jsonb_array_elements_text(coalesce(o.data->'extraFollowers'->'groupIds', '[]'::jsonb))))
      union select gm.person_id from group_members gm where gm.church_id = c and gm.is_leader and coalesce((o.data->'extraFollowers'->>'leaders')::boolean, false)) t;
  elsif 'prayer' = any (open) then
    select array_agg(gm.person_id) into pool from group_members gm join groups g on g.id = gm.group_id
     where g.church_id = c and (g.id::text = o.data->>'prayerGroupId' or (o.data->>'prayerGroupId' is null and g.kind = 'department' and g.name ~* '(prayer|intercess)'));
    if pool is null then select array_agg(gm.person_id) into pool from group_members gm join groups g on g.id = gm.group_id where g.church_id = c and 'followup' = any (g.tags); end if;
  else
    registrar := true;
  end if;
  if not registrar and who is null then
    pool := coalesce(pool, array(select follow_team(c)));
    who := best_follower(c, coalesce(v.person_id, pid), pool);
    -- Nobody to match against (a volunteer met someone new): the least busy on the team
    if who is null then
      select x into who from unnest(pool) x join people pp on pp.id = x and pp.church_id = c and pp.inactive is null
       order by (select count(*) from outreach_contacts oc where oc.church_id = c and oc.assignee_id = x and oc.data->>'status' = 'new'), x limit 1;
    end if;
  end if;

  d := jsonb_strip_nulls(jsonb_build_object(
    'id', cid, 'name', nm, 'firstName', fn, 'lastName', ln, 'phone', ph, 'whatsapp', case when wa <> ph then wa end, 'email', mail,
    'gender', case when p_entry->>'gender' in ('M', 'F') then p_entry->>'gender' end, 'area', nullif(trim(coalesce(p_entry->>'area', '')), ''),
    'openTo', to_jsonb(open), 'children', nullif((p_entry->>'children')::int, 0),
    'help', case when coalesce(p_entry->'help', '{}'::jsonb) <> '{}'::jsonb then p_entry->'help' end,
    'prayerPoint', nullif(left(trim(coalesce(p_entry->>'prayerPoint', '')), 600), ''),
    'outreachId', o.id, 'eventId', o.data->>'eventId', 'byId', coalesce(v.person_id::text, ''),
    'by', case when v.person_id is null then jsonb_build_object('volunteerId', v.id, 'name', vname, 'phone', v.data->>'phone') else jsonb_build_object('volunteerId', v.id) end,
    'withId', nullif(p_entry->>'withId', ''), 'at', now(), 'consent', true, 'status', 'new',
    'assigneeId', who, 'followUp', case when registrar then 'registrar' end,
    'registrationId', rid, 'ticket', tk, 'personId', pid));
  if merging then
    update outreach_contacts set assignee_id = coalesce(assignee_id, who), updated_at = now(), data = data || jsonb_strip_nulls(jsonb_build_object(
        'openTo', to_jsonb(open), 'email', coalesce(data->>'email', mail), 'whatsapp', coalesce(data->>'whatsapp', d->>'whatsapp'),
        'area', coalesce(data->>'area', d->>'area'), 'gender', coalesce(data->>'gender', d->>'gender'),
        'children', nullif(greatest(coalesce((data->>'children')::int, 0), coalesce((d->>'children')::int, 0)), 0),
        'help', case when coalesce(d->'help', '{}'::jsonb) <> '{}'::jsonb then coalesce(data->'help', '{}'::jsonb) || (d->'help') end,
        'prayerPoint', case when pt is null then data->>'prayerPoint' when data->>'prayerPoint' is null or position(pt in data->>'prayerPoint') > 0 then coalesce(data->>'prayerPoint', pt) else (data->>'prayerPoint') || E'\n' || pt end,
        'registrationId', coalesce(data->>'registrationId', rid), 'ticket', coalesce(data->>'ticket', tk),
        'assigneeId', coalesce(data->>'assigneeId', who::text), 'followUp', case when registrar and data->>'assigneeId' is null then 'registrar' end,
        'personId', coalesce(data->>'personId', pid::text)))
     where church_id = c and id = cid
     returning * into prev;
  else
    insert into outreach_contacts (id, church_id, data, by_id, assignee_id, phone) values (cid, c, d, v.person_id, who, ph) returning * into prev;
  end if;
  -- A merged contact no longer waits on its first volunteer alone
  if merging and not registrar then update outreach_contacts set data = data - 'followUp' where church_id = c and id = cid and data->>'followUp' = 'registrar' and assignee_id is not null; end if;

  -- Prayer: the request goes to the Prayer page too, so the prayer team prays even when someone else makes the call
  if 'prayer' = any (open) then
    select * into pr from prayer_requests where church_id = c and data->>'contactId' = cid limit 1;
    if pr.id is null then
      insert into prayer_requests (id, church_id, person_id, data) values ('pry-' || cid, c, pid, jsonb_strip_nulls(jsonb_build_object(
        'id', 'pry-' || cid, 'personId', pid, 'body', coalesce(prev.data->>'prayerPoint', 'Asked for prayer at the outreach.'), 'at', now(), 'prayed', '[]'::jsonb,
        'contactId', cid, 'from', jsonb_build_object('outreachId', o.id, 'outreach', o.data->>'name', 'name', prev.data->>'name', 'by', vname))))
      on conflict (church_id, id) do nothing;
    elsif prev.data->>'prayerPoint' is not null and pr.data->>'body' is distinct from prev.data->>'prayerPoint' then
      update prayer_requests set data = jsonb_set(data, '{body}', to_jsonb(prev.data->>'prayerPoint')), updated_at = now() where church_id = c and id = pr.id;
    end if;
  end if;

  return jsonb_strip_nulls(jsonb_build_object('kind', 'saved', 'again', merging, 'name', prev.data->>'name', 'ticket', coalesce(prev.data->>'ticket', tk), 'status', st, 'already', already,
    'email', coalesce(prev.data->>'email', mail), 'phone', prev.data->>'phone', 'whatsapp', coalesce(prev.data->>'whatsapp', prev.data->>'phone')));
end $$;
grant execute on function outreach_capture(text, jsonb) to anon, authenticated;

-- "Already met?": called while the worker types a phone number. Only for someone on this outreach's team (their token),
-- and only what the worker needs: the first name, who met them, what they said, and if they're registered.
create or replace function outreach_seen(p_token text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v outreach_volunteers; o outreaches; ctry text; key text; x outreach_contacts; reg boolean := false;
begin
  select * into v from outreach_volunteers where token = p_token;
  if v.id is null or length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 10 then return null; end if;
  select * into o from outreaches where church_id = v.church_id and id = v.outreach_id;
  select country into ctry from churches where id = o.church_id;
  key := phone_key(intl_phone(p_phone, ctry), ctry);
  select * into x from outreach_contacts where church_id = o.church_id and data->>'outreachId' = o.id and phone_key(data->>'phone', ctry) = key limit 1;
  if o.data->>'eventId' is not null then
    select exists (select 1 from registrations where church_id = o.church_id and event_id = o.data->>'eventId' and phone_key(data->>'phone', ctry) = key) into reg;
  end if;
  if x.id is null and not reg then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object('firstName', x.data->>'firstName', 'by', coalesce(x.data->'by'->>'name', (select first_name || ' ' || last_name from people where id = x.by_id)),
    'mine', x.data->'by'->>'volunteerId' = v.id, 'at', x.data->>'at', 'openTo', x.data->'openTo', 'registered', reg));
end $$;
grant execute on function outreach_seen(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
