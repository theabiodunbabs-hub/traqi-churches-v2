-- Round 17: outreach for an event.
-- Anyone on the team, member or not, opens one link (traqi.church/heirs/charisma26/outreach), enters the outreach's
-- four-digit code once, and records each person met. Traqi files them: a registration and ticket for the event,
-- a follow-up for the church, salvation or prayer. The printed flyer's QR tags self-registrations to the outreach.
-- The invite challenge board shows each outreach (and Direct invite) as an unranked line.
-- Safe to run more than once. Run after round 16.

-- ---------- Volunteers: people on the team who aren't (or aren't signed in to) Traqi ----------
create table if not exists outreach_volunteers (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  outreach_id text not null,
  token text not null,
  person_id uuid,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (church_id, id)
);
create unique index if not exists outreach_volunteers_token on outreach_volunteers (token);
alter table outreach_volunteers enable row level security;
drop policy if exists "read volunteers" on outreach_volunteers;
create policy "read volunteers" on outreach_volunteers for select using (outreach_staff(church_id));
revoke insert, update, delete on outreach_volunteers from anon, authenticated;

create index if not exists outreach_contacts_outreach on outreach_contacts (church_id, (data->>'outreachId'));
create index if not exists registrations_outreach on registrations (church_id, event_id, (data->>'outreachId'));

-- ---------- Who invited them, and which outreach brought them, only change through the functions here ----------
create or replace function registrations_invite_guard() returns trigger
language plpgsql as $$
declare keys text[] := array['inviteAsked', 'invitedById', 'invitedVia', 'invitedByName', 'inviteAsk',
                             'source', 'outreachId', 'contactId', 'recordedById', 'recordedByName']; k text;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.data := new.data - keys;
  if tg_op = 'UPDATE' then
    foreach k in array keys loop
      if old.data ? k then new.data := new.data || jsonb_build_object(k, old.data->k); end if;
    end loop;
  end if;
  return new;
end $$;

-- People who only came for the event are followed up by whoever registered them, not the follow-up team
create or replace function auto_assign_contact() returns trigger
language plpgsql security definer set search_path = public as $$
declare fu uuid[];
begin
  if new.assignee_id is null and coalesce(new.data->>'followUp', '') <> 'registrar' then
    select array_agg(gm.person_id) into fu from group_members gm join groups g on g.id = gm.group_id
     where g.church_id = new.church_id and 'followup' = any (g.tags);
    select best_follower(new.church_id, new.by_id, coalesce(fu, array(select follow_team(new.church_id)))) into new.assignee_id;
    if new.assignee_id is not null then new.data := jsonb_set(new.data, '{assigneeId}', to_jsonb(new.assignee_id::text)); end if;
  end if;
  return new;
end $$;

-- ---------- The link ----------
-- The outreach behind a link: by event (traqi.church/heirs/charisma26/outreach) or by its own name (…/heirs/outreach/ojota)
create or replace function outreach_lookup(p_church text, p_event text, p_slug text, p_code text) returns outreaches
language plpgsql stable security definer set search_path = public as $$
declare c uuid; ev text; o outreaches;
begin
  select id into c from churches where slug = lower(p_church);
  if c is null then return null; end if;
  if nullif(p_event, '') is not null then
    select id into ev from events where church_id = c and slug = lower(p_event);
    if ev is null then return null; end if;
    select * into o from outreaches where church_id = c and data->>'eventId' = ev and (p_code is null or data->>'code' = p_code)
     order by (data->>'date') desc limit 1;
  else
    select * into o from outreaches where church_id = c and (data->>'slug' = lower(p_slug) or id = p_slug) and (p_code is null or data->>'code' = p_code) limit 1;
  end if;
  return o;
end $$;
revoke execute on function outreach_lookup(text, text, text, text) from public, anon, authenticated;

-- The link works from the day before the outreach to the day after, unless the lead paused it
create or replace function outreach_link_open(o outreaches) returns boolean
language sql stable set search_path = public as $$
  select not coalesce((o.data->>'paused')::boolean, false)
     and lagos_today()::date between (o.data->>'date')::date - 1 and (o.data->>'date')::date + 1
$$;

-- What the page shows. Without the code: only that the link exists. With it: the outreach, its event and church.
create or replace function outreach_open(p_church text, p_event text, p_slug text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o outreaches; e events; ch churches;
begin
  select * into ch from churches where slug = lower(p_church);
  o := outreach_lookup(p_church, p_event, p_slug, null);
  if o.id is null then raise exception 'This outreach link isn''t there'; end if;
  if nullif(p_event, '') is not null then select * into e from events where church_id = ch.id and slug = lower(p_event); end if;
  if nullif(p_code, '') is null then
    return jsonb_build_object('needsCode', true, 'church', jsonb_build_object('name', ch.name, 'logo', ch.profile->>'logo', 'color', ch.profile->>'color'),
      'event', case when e.id is not null then jsonb_build_object('title', e.data->>'title') end);
  end if;
  o := outreach_lookup(p_church, p_event, p_slug, p_code);
  if o.id is null then raise exception 'That code isn''t right. Ask the outreach lead for it.'; end if;
  if not outreach_link_open(o) then raise exception 'This outreach link is closed. Ask the outreach lead.'; end if;
  if e.id is null and o.data->>'eventId' is not null then select * into e from events where church_id = ch.id and id = o.data->>'eventId'; end if;
  return jsonb_build_object(
    'outreach', jsonb_build_object('id', o.id, 'name', o.data->>'name', 'date', o.data->>'date', 'areas', coalesce(o.data->'areas', '[]'::jsonb), 'area', o.data->>'area'),
    'church', jsonb_build_object('name', ch.name, 'slug', ch.slug, 'country', ch.country, 'logo', ch.profile->>'logo', 'color', ch.profile->>'color'),
    'event', case when e.id is not null then jsonb_build_object('id', e.id, 'slug', e.slug, 'title', e.data->>'title', 'start', e.data->>'start', 'end', e.data->>'end', 'venue', e.data->>'venue', 'open', e.status = 'published') end);
end $$;
grant execute on function outreach_open(text, text, text, text) to anon, authenticated;

-- Joining the team on this phone: name and phone once (a signed-in member is matched to their record)
create or replace function outreach_join(p_church text, p_event text, p_slug text, p_code text, p_who jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o outreaches; me uuid; p people; tok text; vid text; fn text; ln text; ph text; ctry text; n int;
begin
  o := outreach_lookup(p_church, p_event, p_slug, nullif(p_code, ''));
  if o.id is null or nullif(p_code, '') is null then raise exception 'That code isn''t right. Ask the outreach lead for it.'; end if;
  if not outreach_link_open(o) then raise exception 'This outreach link is closed. Ask the outreach lead.'; end if;
  select country into ctry from churches where id = o.church_id;
  me := case when auth.uid() is not null then my_person(o.church_id) end;
  if me is not null then
    select * into p from people where id = me;
    fn := p.first_name; ln := p.last_name; ph := p.phone;
  else
    fn := nullif(trim(coalesce(p_who->>'firstName', '')), ''); ln := nullif(trim(coalesce(p_who->>'lastName', '')), ''); ph := trim(coalesce(p_who->>'phone', ''));
    if fn is null or ln is null then raise exception 'Enter your first and last name'; end if;
    if length(regexp_replace(ph, '\D', '', 'g')) < 10 then raise exception 'Enter your phone number'; end if;
    -- A member using the link without signing in is still recognised by their number
    select id into me from people where church_id = o.church_id and phone_key(phone, ctry) = phone_key(ph, ctry) and inactive is null limit 1;
  end if;
  select count(*) into n from outreach_volunteers where church_id = o.church_id and outreach_id = o.id;
  if n >= 300 then raise exception 'This outreach has reached its limit of 300 phones'; end if;
  vid := gen_random_uuid()::text;
  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into outreach_volunteers (id, church_id, outreach_id, token, person_id, data)
  values (vid, o.church_id, o.id, tok, me, jsonb_build_object('id', vid, 'firstName', fn, 'lastName', ln, 'phone', intl_phone(ph, ctry), 'area', nullif(p_who->>'area', ''), 'at', now()));
  return jsonb_build_object('token', tok, 'volunteerId', vid, 'name', fn || ' ' || ln, 'member', me is not null);
end $$;
grant execute on function outreach_join(text, text, text, text, jsonb) to anon, authenticated;

-- ---------- Recording someone met ----------
create or replace function outreach_capture(p_token text, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v outreach_volunteers; o outreaches; c uuid; ctry text; e events; prev outreach_contacts; open text[];
        fn text := nullif(trim(coalesce(p_entry->>'firstName', '')), ''); ln text := nullif(trim(coalesce(p_entry->>'lastName', '')), '');
        ph text; wa text; mail text := nullif(lower(trim(coalesce(p_entry->>'email', ''))), ''); key text; wkey text;
        cid text := nullif(p_entry->>'id', ''); pid uuid; rid text; tk text; st text; already boolean := false; taken int; cap int; cat text;
        pool uuid[]; who uuid; registrar boolean := false; nm text; recent int; vname text; d jsonb;
begin
  select * into v from outreach_volunteers where token = p_token;
  if v.id is null then raise exception 'Open the outreach link again'; end if;
  select * into o from outreaches where church_id = v.church_id and id = v.outreach_id;
  if o.id is null or not outreach_link_open(o) then raise exception 'This outreach link is closed. Ask the outreach lead.'; end if;
  c := o.church_id;
  select country into ctry from churches where id = c;
  open := array(select jsonb_array_elements_text(coalesce(p_entry->'openTo', '[]'::jsonb)));
  if coalesce(array_length(open, 1), 0) = 0 then raise exception 'Tap what they''re open to'; end if;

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

  -- Met twice at this outreach: one person, with both answers
  select * into prev from outreach_contacts where church_id = c and data->>'outreachId' = o.id and phone_key(data->>'phone', ctry) = key limit 1;
  if prev.id is not null then
    update outreach_contacts set data = data || jsonb_strip_nulls(jsonb_build_object(
        'openTo', (select jsonb_agg(distinct x) from (select jsonb_array_elements_text(coalesce(prev.data->'openTo', '[]'::jsonb)) x union select unnest(open)) t),
        'email', coalesce(prev.data->>'email', mail))), updated_at = now()
     where church_id = c and id = prev.id;
    return jsonb_strip_nulls(jsonb_build_object('kind', 'saved', 'again', true, 'name', prev.data->>'name', 'ticket', prev.data->>'ticket',
      'email', coalesce(prev.data->>'email', mail), 'phone', prev.data->>'phone', 'whatsapp', coalesce(prev.data->>'whatsapp', prev.data->>'phone')));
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
  if 'salvation' = any (open) or 'church' = any (open) then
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
  if not registrar then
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
  insert into outreach_contacts (id, church_id, data, by_id, assignee_id, phone) values (cid, c, d, v.person_id, who, ph);

  return jsonb_strip_nulls(jsonb_build_object('kind', 'saved', 'name', nm, 'ticket', tk, 'status', st, 'already', already, 'email', mail, 'phone', ph, 'whatsapp', wa));
end $$;
grant execute on function outreach_capture(text, jsonb) to anon, authenticated;

-- "My people": what this phone recorded, while the event is ahead and for a week after
create or replace function outreach_mine(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v outreach_volunteers; o outreaches; e events; last date;
begin
  select * into v from outreach_volunteers where token = p_token;
  if v.id is null then raise exception 'Open the outreach link again'; end if;
  select * into o from outreaches where church_id = v.church_id and id = v.outreach_id;
  if o.data->>'eventId' is not null then select * into e from events where church_id = o.church_id and id = o.data->>'eventId'; end if;
  last := greatest((o.data->>'date')::date, coalesce(((e.data->>'end')::timestamptz at time zone 'Africa/Lagos')::date, (o.data->>'date')::date)) + 7;
  if lagos_today()::date > last then raise exception 'This list has closed'; end if;
  return jsonb_build_object('name', (v.data->>'firstName') || ' ' || (v.data->>'lastName'), 'open', outreach_link_open(o),
    'reached', coalesce((o.data->>'reached')::int, 0),
    'people', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'name', x.data->>'name', 'phone', x.data->>'phone', 'whatsapp', coalesce(x.data->>'whatsapp', x.data->>'phone'),
        'openTo', x.data->'openTo', 'ticket', x.data->>'ticket', 'at', x.data->>'at',
        'came', (select jsonb_array_length(coalesce(r.data->'checkins', '[]'::jsonb)) > 0 from registrations r where r.church_id = x.church_id and r.id = x.data->>'registrationId')))
        order by x.data->>'at' desc)
      from outreach_contacts x where x.church_id = v.church_id and x.data->'by'->>'volunteerId' = v.id), '[]'::jsonb));
end $$;
grant execute on function outreach_mine(text) to anon, authenticated;

-- ---------- The flyer QR: self-registrations tagged to the outreach (traqi.church/heirs/charisma26?from=<outreach>) ----------
create or replace function register_event(p_slug text, p_event text, p_reg jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb; c uuid; ev text; o text := nullif(left(coalesce(p_reg->>'outreach', ''), 60), '');
begin
  res := register_event_do(p_slug, p_event, p_reg - 'outreach', null);
  if o is not null and coalesce(res->>'status', '') <> 'already' then
    select id into c from churches where slug = p_slug;
    select id into ev from events where church_id = c and slug = p_event;
    if exists (select 1 from outreaches where church_id = c and id = o and data->>'eventId' = ev) then
      update registrations set data = data || jsonb_build_object('source', 'flyer', 'outreachId', o)
       where church_id = c and event_id = ev and data->>'invitedById' is null and data->>'outreachId' is null
         and data->>'ticket' in (select x->>'ticket' from jsonb_array_elements(coalesce(res->'tickets', '[]'::jsonb)) x);
    end if;
  end if;
  return res;
end $$;
grant execute on function register_event(text, text, jsonb) to anon, authenticated;

-- ---------- Tickets and details by email: what the server may send, once ----------
-- A registration made in the last 30 minutes (any route), found by its ticket, with its email
create or replace function ticket_to_send(p_church text, p_event text, p_ticket text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('churchId', r.church_id, 'regId', r.id, 'name', r.data->>'name', 'firstName', coalesce(r.data->>'firstName', split_part(r.data->>'name', ' ', 1)),
           'email', r.data->>'email', 'ticket', r.data->>'ticket', 'status', r.data->>'status',
           'event', jsonb_build_object('title', e.data->>'title', 'start', e.data->>'start', 'end', e.data->>'end', 'venue', e.data->>'venue', 'mode', e.data->>'mode', 'slug', e.slug),
           'help', (select x.data->'help' from outreach_contacts x where x.church_id = r.church_id and x.id = r.data->>'contactId'))
    from churches ch join events e on e.church_id = ch.id and e.slug = lower(p_event)
    join registrations r on r.church_id = ch.id and r.event_id = e.id and r.data->>'ticket' = p_ticket
   where ch.slug = lower(p_church) and (r.data->>'at')::timestamptz > now() - interval '30 minutes' and r.data->>'email' is not null
$$;
revoke execute on function ticket_to_send(text, text, text) from public, anon, authenticated;

-- Someone who said Maybe, with an email, recorded in the last 30 minutes: the server sends the event's details once
create or replace function details_to_send(p_contact text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('churchId', x.church_id, 'contactId', x.id, 'firstName', x.data->>'firstName', 'email', x.data->>'email',
           'event', jsonb_build_object('title', e.data->>'title', 'start', e.data->>'start', 'end', e.data->>'end', 'venue', e.data->>'venue', 'mode', e.data->>'mode', 'slug', e.slug))
    from outreach_contacts x join events e on e.church_id = x.church_id and e.id = x.data->>'eventId'
   where x.id = p_contact and x.data->'openTo' ? 'maybe' and x.data->>'email' is not null and (x.data->>'at')::timestamptz > now() - interval '30 minutes'
$$;
revoke execute on function details_to_send(text) from public, anon, authenticated;

-- People who said Maybe, with an email: the event's details now (by the server, once) and a reminder 3 days before
create or replace function outreach_maybe_due(c uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with due as (
    select x.id, x.data->>'email' as email, x.data->>'firstName' as fn, e.slug, e.data as ed
      from outreach_contacts x join events e on e.church_id = x.church_id and e.id = x.data->>'eventId' and e.status = 'published'
     where x.church_id = c and x.data->'openTo' ? 'maybe' and x.data->>'email' is not null and x.data->>'remindedAt' is null
       and ((e.data->>'start')::timestamptz at time zone 'Africa/Lagos')::date = lagos_today()::date + 3
       and not exists (select 1 from registrations r where r.church_id = c and r.event_id = e.id and phone_key(r.data->>'phone', null) = phone_key(x.data->>'phone', null))),
  marked as (update outreach_contacts x set data = x.data || jsonb_build_object('remindedAt', now()) from due where x.church_id = c and x.id = due.id returning due.*)
  select coalesce(jsonb_agg(jsonb_build_object('to', email, 'firstName', fn, 'event', ed || jsonb_build_object('slug', slug))), '[]'::jsonb) into out from marked;
  return out;
end $$;
revoke execute on function outreach_maybe_due(uuid) from public, anon, authenticated;

-- ---------- The invite challenge board: outreach and Direct invite as unranked lines ----------
-- A new function beside round 11's challenge_rows, so running an older round's file again still works
create or replace function challenge_board_rows(c uuid, ch text) returns table (person_id uuid, name text, dept text, direct boolean, outreach boolean, registered int, checked_in int, rank int, in_rank int, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  with k as (select * from event_challenges where church_id = c and id = ch),
  ev as (select (e.data->>'start')::timestamptz <= now() as started from events e, k where e.church_id = c and e.id = k.event_id),
  b as (
    select r.*, case
      when r.data->>'invitedById' is not null then 'p:' || (r.data->>'invitedById')
      when r.data->>'outreachId' is not null and r.data->>'recordedById' is not null and (select coalesce((data->>'outreachCounts')::boolean, false) from k) then 'p:' || (r.data->>'recordedById')
      when r.data->>'outreachId' is not null then 'o:' || (r.data->>'outreachId')
      else 'd' end as grp
    from challenge_regs(c, ch) r),
  g as (
    select grp, max(data->>'invitedByName') as nm, count(*)::int as reg,
           (count(*) filter (where jsonb_array_length(coalesce(data->'checkins', '[]'::jsonb)) > 0 and (select started from ev)))::int as inn, max((data->>'at')::timestamptz) as last_at
      from b group by grp),
  gp as (select g.*, case when grp like 'p:%' then substr(grp, 3)::uuid end as pid from g)
  select gp.pid,
         case when gp.grp = 'd' then 'Direct invite'
              when gp.grp like 'o:%' then coalesce((select o.data->>'name' from outreaches o where o.church_id = c and o.id = substr(gp.grp, 3)), 'Outreach')
              else coalesce(p.first_name || ' ' || p.last_name, gp.nm, 'Someone') end,
         case when gp.pid is null then null else (select coalesce(pg.name, gr.name) from group_members gm join groups gr on gr.id = gm.group_id left join groups pg on pg.id = gr.parent_id
            where gm.person_id = gp.pid and gm.church_id = c order by gm.joined_at, gr.kind, gr.name limit 1) end,
         gp.grp = 'd', gp.grp like 'o:%', gp.reg, gp.inn,
         case when gp.pid is not null then (rank() over (partition by gp.pid is not null order by gp.reg desc))::int end,
         case when gp.pid is not null and gp.inn > 0 then (rank() over (partition by gp.pid is not null and gp.inn > 0 order by gp.inn desc))::int end, gp.last_at
    from gp left join people p on p.id = gp.pid
$$;
revoke execute on function challenge_board_rows(uuid, text) from public, anon, authenticated;

create or replace function event_leaderboard(p_church uuid, p_challenge text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k event_challenges; e events; me uuid := my_person(p_church); tz text;
begin
  if me is null then raise exception 'Sign in to your church first'; end if;
  select * into k from event_challenges where church_id = p_church and id = p_challenge;
  if k.id is null then raise exception 'That challenge is no longer there'; end if;
  select * into e from events where church_id = p_church and id = k.event_id;
  if e.status <> 'published' and not (event_editor(p_church, k.event_id) or on_committee(p_church, k.event_id)) then raise exception 'That challenge isn''t open yet'; end if;
  select coalesce(time_zone, 'Africa/Lagos') into tz from churches where id = p_church;
  return jsonb_build_object(
    'started', (e.data->>'start')::timestamptz <= now(),
    'rows', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', x.name, 'dept', x.dept, 'direct', nullif(x.direct, false), 'outreach', nullif(x.outreach, false),
                                'me', coalesce(x.person_id = me, false), 'registered', x.registered, 'checkedIn', x.checked_in, 'rank', x.rank, 'inRank', x.in_rank))
                              order by x.rank nulls last, x.outreach, x.registered desc, x.last_at, x.name) from challenge_board_rows(p_church, p_challenge) x), '[]'::jsonb),
    'direct', (select jsonb_build_object('total', count(*), 'checkedIn', count(*) filter (where jsonb_array_length(coalesce(r.data->'checkins', '[]'::jsonb)) > 0),
                 'kinds', jsonb_build_object('before', count(*) filter (where invite_direct_kind(r.data) = 'before'), 'blank', count(*) filter (where invite_direct_kind(r.data) = 'blank'),
                   'unmatched', count(*) filter (where invite_direct_kind(r.data) = 'unmatched'), 'no', count(*) filter (where invite_direct_kind(r.data) = 'no'),
                   'waiting', count(*) filter (where invite_direct_kind(r.data) = 'waiting'), 'walkin', count(*) filter (where invite_direct_kind(r.data) = 'walkin')))
                 from challenge_regs(p_church, p_challenge) r where r.data->>'invitedById' is null and r.data->>'outreachId' is null),
    'total', (select count(*) from challenge_regs(p_church, p_challenge)),
    'trend', coalesce((select jsonb_agg(jsonb_build_object('d', t.d, 'n', t.n, 'invited', t.i) order by t.d) from (
        select to_char((r.data->>'at')::timestamptz at time zone tz, 'YYYY-MM-DD') as d, count(*) as n, count(*) filter (where r.data->>'invitedById' is not null) as i
          from challenge_regs(p_church, p_challenge) r group by 1) t), '[]'::jsonb));
end $$;
grant execute on function event_leaderboard(uuid, text) to authenticated;

create or replace function my_challenges(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', k.id, 'eventId', e.id, 'event', e.data->>'title', 'slug', e.slug, 'name', k.data->>'name', 'end', k.data->>'end', 'prize', k.data->>'prize', 'target', (k.data->>'target')::int,
           'registered', coalesce(m.registered, 0), 'rank', m.rank)) order by k.data->>'end'), '[]'::jsonb)
    from event_challenges k join events e on e.church_id = k.church_id and e.id = k.event_id and e.status = 'published'
    join churches ch on ch.id = k.church_id
    left join lateral (select x.registered, x.rank from challenge_board_rows(c, k.id) x where x.person_id = my_person(c)) m on true
   where k.church_id = c and my_person(c) is not null and k.status = 'open' and (e.data->>'end')::timestamptz > now()
     and (now() at time zone coalesce(ch.time_zone, 'Africa/Lagos'))::date between (k.data->>'start')::date and (k.data->>'end')::date
$$;
grant execute on function my_challenges(uuid) to authenticated;

notify pgrst, 'reload schema';
