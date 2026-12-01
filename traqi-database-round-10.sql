-- Round 10: invite links. Everyone with a login gets one invite name for all their church's events
-- (traqi.church/heirs/rise-2026/tunde), and every registration remembers who invited the person.
-- Also: phone numbers kept with their country code. Safe to run more than once. Run after round 9.

-- ---------- Phone numbers with their country code ----------
create or replace function dial_of(country text) returns text language sql immutable as $$
  select case country when 'Nigeria' then '234' when 'Ghana' then '233' when 'Kenya' then '254' when 'South Africa' then '27' when 'Uganda' then '256'
    when 'United Kingdom' then '44' when 'United States' then '1' when 'Canada' then '1' end
$$;
-- 0803 123 4567 in a Nigerian church becomes +2348031234567. A number that already has a code keeps it.
create or replace function intl_phone(p text, country text) returns text language sql immutable as $$
  with x as (select trim(coalesce(p, '')) as t, regexp_replace(coalesce(p, ''), '\D', '', 'g') as d, dial_of(country) as dial,
                    case country when 'Nigeria' then 10 when 'United Kingdom' then 10 when 'United States' then 10 when 'Canada' then 10 else 9 end as n)
  select case
    when d = '' then t
    when t like '+%' and dial is not null and dial <> '1' and d like dial || '0%' then '+' || dial || substr(d, length(dial) + 2)
    when t like '+%' then '+' || d
    when d like '00%' then '+' || substr(d, 3)
    when dial is null then t
    when d like dial || '%' and length(d) = length(dial) + n then '+' || d
    when d like '0%' and length(d) = n + 1 and dial <> '1' then '+' || dial || substr(d, 2)
    when length(d) = n and d not like '0%' then '+' || dial || d
    else t end
  from x
$$;
-- What numbers are compared by: the last 10 digits, once both have their country code
create or replace function phone_key(p text, country text) returns text language sql immutable as $$
  select right(regexp_replace(intl_phone(p, country), '\D', '', 'g'), 10)
$$;

-- ---------- Invite names ----------
alter table people add column if not exists invite_code text;
create unique index if not exists people_invite_code on people (church_id, invite_code) where invite_code is not null;
-- Every invite name ever given. A name is never used again, even after its owner's record is gone.
create table if not exists invite_codes (
  church_id uuid not null references churches on delete cascade,
  code text not null,
  person_id uuid references people on delete set null,
  at timestamptz not null default now(),
  primary key (church_id, code)
);
alter table invite_codes enable row level security;
revoke all on invite_codes from anon, authenticated;
create index if not exists invite_codes_person on invite_codes (person_id);

-- Letters and numbers only: accents, spaces and punctuation go
create or replace function invite_slug(t text) returns text language sql immutable as $$
  select regexp_replace(normalize(translate(replace(replace(replace(lower(coalesce(t, '')), 'ß', 'ss'), 'æ', 'ae'), 'œ', 'oe'), 'øłđıɛɔŋɓɗƙ', 'oldieonbdk'), NFKD), '[^a-z0-9]', '', 'g')
$$;
-- Words that mean something else in a link
create or replace function invite_reserved(s text) returns boolean language sql immutable as $$
  select slug_reserved(s) or s = any (array['here','opengraphimage','twitterimage','icon','appleicon','sitemap','robots','manifest','favicon','page','layout','route',
    'edit','registration','feedback','programme','speakers','event','official','live','watch','null','undefined','guest','member'])
$$;
-- First name, then letters of the surname one at a time until it's free, then a number
create or replace function invite_code_for(c uuid, p_first text, p_last text) returns text
language plpgsql stable security definer set search_path = public as $$
declare f text := invite_slug(p_first); l text := invite_slug(p_last); k text; i int;
begin
  if f = '' then f := l; l := ''; end if;
  if f = '' then f := 'friend'; end if;
  for i in 0..length(l) loop
    k := f || left(l, i);
    if not invite_reserved(k) and not exists (select 1 from invite_codes where church_id = c and code = k) then return k; end if;
  end loop;
  i := 2;
  loop
    k := f || l || i::text;
    if not exists (select 1 from invite_codes where church_id = c and code = k) then return k; end if;
    i := i + 1;
  end loop;
end $$;

-- Given once, when the person first has a login. One at a time per church.
create or replace function people_invite_assign() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null or new.invite_code is not null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('invite-code|' || new.church_id::text));
  new.invite_code := invite_code_for(new.church_id, new.first_name, new.last_name);
  return new;
end $$;
create or replace function people_invite_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.invite_code is not null then
    insert into invite_codes (church_id, code, person_id) values (new.church_id, new.invite_code, new.id)
      on conflict (church_id, code) do update set person_id = excluded.person_id;
  end if;
  return null;
end $$;
-- Nobody sets or changes an invite name from the app. (Runs as the person making the change, so it can tell.)
create or replace function people_invite_guard() returns trigger
language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then new.invite_code := null; else new.invite_code := old.invite_code; end if;
  end if;
  return new;
end $$;
drop trigger if exists people_invite_1_guard on people;
create trigger people_invite_1_guard before insert or update on people for each row execute function people_invite_guard();
drop trigger if exists people_invite_2_assign on people;
create trigger people_invite_2_assign before insert or update on people for each row execute function people_invite_assign();
drop trigger if exists people_invite_3_keep on people;
create trigger people_invite_3_keep after insert or update on people for each row execute function people_invite_keep();

-- Everyone who already has a login, in the order their accounts were made
do $$
declare r record;
begin
  for r in select p.id from people p join auth.users u on u.id = p.user_id where p.invite_code is null order by u.created_at, p.created_at, p.id loop
    update people set invite_code = null where id = r.id;
  end loop;
end $$;

-- ---------- Who may manage an event (its page, its challenges, who invited whom) ----------
create or replace function event_editor(c uuid, ev text) returns boolean
language sql stable security definer set search_path = public as $$
  select my_person(c) is not null and (is_pastor(c) or committee_picker(c) or has_perm(c, 'events.manage') or heads_tag(c, array['media'], false)
    or committee_can(c, ev, 'landing')
    or exists (select 1 from events e where e.church_id = c and e.id = ev and (e.created_by = my_person(c)
         or exists (select 1 from jsonb_array_elements(coalesce(e.data->'coOrganisers', '[]'::jsonb)) o
                     where o->>'status' = 'approved' and leads_group(c, o->>'groupId')))))
$$;
drop policy if exists "read registrations" on registrations;
create policy "read registrations" on registrations for select using (person_id = my_person(church_id) or has_perm(church_id, 'events.manage') or is_pastor(church_id)
  or on_committee(church_id, event_id) or on_duty(church_id, event_id, 'followup') or on_duty(church_id, event_id, 'registration') or committee_can(church_id, event_id, 'checkin')
  or event_editor(church_id, event_id));

-- ---------- Invite links ----------
-- "Invited by: Tunde Adebayo" on the form. The full name only, and only for a published event.
create or replace function event_inviter(p_slug text, p_event text, p_code text) returns text
language sql stable security definer set search_path = public as $$
  select p.first_name || ' ' || p.last_name
    from churches c join events e on e.church_id = c.id and e.slug = p_event and e.status = 'published'
    join invite_codes ic on ic.church_id = c.id and ic.code = lower(trim(coalesce(p_code, '')))
    join people p on p.id = ic.person_id and p.inactive is null and p.extra->'removed' is null
   where c.slug = p_slug
$$;
grant execute on function event_inviter(text, text, text) to anon, authenticated;
-- The signed-in person's own invite name in this church
create or replace function my_invite_code(p_slug text) returns text
language sql stable security definer set search_path = public as $$
  select p.invite_code from people p join churches c on c.id = p.church_id where c.slug = p_slug and p.user_id = auth.uid() limit 1
$$;
grant execute on function my_invite_code(text) to authenticated;

-- ---------- Their picture on their invite ----------
-- Private until the person shares that event's invite. Sharing puts it on for that event (they need a picture, and can switch it off);
-- for an event they never shared, nobody sees it, even by guessing their link. One choice per person per event.
create table if not exists invite_faces (
  church_id uuid not null references churches on delete cascade,
  event_id text not null,
  person_id uuid not null references people on delete cascade,
  shared boolean not null,
  at timestamptz not null default now(),
  primary key (church_id, event_id, person_id)
);
alter table invite_faces enable row level security;
revoke all on invite_faces from anon, authenticated;

-- Frame: circle, or a square with soft corners
create or replace function invite_face(p people) returns jsonb
language sql immutable as $$
  select case when nullif(p.photo_url, '') is not null
    then jsonb_build_object('photo', p.photo_url, 'frame', case when p.prefs->>'inviteFrame' = 'square' then 'square' else 'circle' end) else '{}'::jsonb end
$$;
-- What an invite link shows to anyone: the full name, and their picture if they've made it public for this event. Published events only.
create or replace function event_invite_card(p_slug text, p_event text, p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', p.first_name || ' ' || p.last_name)
         || case when exists (select 1 from invite_faces f where f.church_id = c.id and f.event_id = e.id and f.person_id = p.id and f.shared) then invite_face(p) else '{}'::jsonb end
    from churches c join events e on e.church_id = c.id and e.slug = p_event and e.status = 'published'
    join invite_codes ic on ic.church_id = c.id and ic.code = lower(trim(coalesce(p_code, '')))
    join people p on p.id = ic.person_id and p.inactive is null and p.extra->'removed' is null
   where c.slug = p_slug
$$;
grant execute on function event_invite_card(text, text, text) to anon, authenticated;
-- The signed-in person's own card for an event: their invite name, and the picture that will go out when they share it
drop function if exists my_invite_card(text);
create or replace function my_invite_card(p_slug text, p_event text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', p.invite_code, 'name', p.first_name || ' ' || p.last_name)
         || case when coalesce((select f.shared from invite_faces f where f.church_id = c.id and f.event_id = e.id and f.person_id = p.id), true) then invite_face(p) else '{}'::jsonb end
    from people p join churches c on c.id = p.church_id left join events e on e.church_id = c.id and e.slug = p_event
   where c.slug = p_slug and p.user_id = auth.uid() and p.invite_code is not null limit 1
$$;
grant execute on function my_invite_card(text, text) to authenticated;
-- My choices: { event id: true or false }. An event that isn't here was never shared.
create or replace function my_faces(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(event_id, shared), '{}'::jsonb) from invite_faces where church_id = c and person_id = my_person(c)
$$;
grant execute on function my_faces(uuid) to authenticated;
-- Sharing my invite for an event: my picture is on for it, unless I've already chosen. Nothing happens without a picture.
create or replace function share_my_face(p_slug text, p_event text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c uuid; ev text; p people;
begin
  select id into c from churches where slug = p_slug;
  select * into p from people where church_id = c and user_id = auth.uid() limit 1;
  select id into ev from events where church_id = c and slug = p_event and status = 'published';
  if p.id is null or ev is null or nullif(p.photo_url, '') is null then return false; end if;
  insert into invite_faces (church_id, event_id, person_id, shared) values (c, ev, p.id, true) on conflict do nothing;
  return (select shared from invite_faces where church_id = c and event_id = ev and person_id = p.id);
end $$;
grant execute on function share_my_face(text, text) to authenticated;
-- Switching it on or off for an event myself
create or replace function set_my_face(p_slug text, p_event text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid; ev text; me uuid;
begin
  select id into c from churches where slug = p_slug;
  me := my_person(c);
  select id into ev from events where church_id = c and slug = p_event;
  if me is null or ev is null then raise exception 'Sign in to your church first'; end if;
  insert into invite_faces (church_id, event_id, person_id, shared) values (c, ev, me, p_on)
    on conflict (church_id, event_id, person_id) do update set shared = excluded.shared, at = now();
end $$;
grant execute on function set_my_face(text, text, boolean) to authenticated;

-- ---------- Who invited this person? ----------
-- Names are compared without capitals, accents, punctuation or order: "ADEBAYO, Túndé" is "Tunde Adebayo"
create or replace function invite_norm(t text) returns text language sql immutable as $$
  select coalesce(string_agg(w, ' ' order by w collate "C"), '') from (
    select invite_slug(x) as w from regexp_split_to_table(regexp_replace(coalesce(t, ''), '[''’`]', '', 'g'), '[\s\-.,_/]+') x) s where w <> ''
$$;
-- What to keep on a registration. Order: the link; an exact name that belongs to one person; the single closest name (they're asked).
-- A tie, nobody, themselves or nothing typed is a direct registration.
create or replace function invite_attrib(c uuid, p_code text, p_typed text, p_self uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare typed text := left(trim(regexp_replace(coalesce(p_typed, ''), '\s+', ' ', 'g')), 80); k text; p people; n int; top record;
        base jsonb := jsonb_build_object('inviteAsked', true);
begin
  if nullif(trim(coalesce(p_code, '')), '') is not null then
    select pp.* into p from invite_codes ic join people pp on pp.id = ic.person_id and pp.inactive is null and pp.extra->'removed' is null
     where ic.church_id = c and ic.code = lower(trim(p_code));
    if p.id is not null then
      if p.id = any (p_self) then return base; end if;
      return base || jsonb_build_object('invitedById', p.id, 'invitedVia', 'link', 'invitedByName', p.first_name || ' ' || p.last_name);
    end if;
  end if;
  k := invite_norm(typed);
  if typed = '' then return base; end if;
  if k = '' then return base || jsonb_build_object('invitedByName', typed); end if;
  select count(*) into n from people x where x.church_id = c and x.inactive is null and x.extra->'removed' is null and invite_norm(x.first_name || ' ' || x.last_name) = k;
  if n = 1 then
    select x.* into p from people x where x.church_id = c and x.inactive is null and x.extra->'removed' is null and invite_norm(x.first_name || ' ' || x.last_name) = k;
    if p.id = any (p_self) then return base; end if;
    return base || jsonb_build_object('invitedById', p.id, 'invitedVia', 'exact', 'invitedByName', p.first_name || ' ' || p.last_name);
  elsif n > 1 then
    return base || jsonb_build_object('invitedByName', typed);
  end if;
  select s.id, s.nm, count(*) over (partition by s.score) as same into top from (
    select x.id, x.first_name || ' ' || x.last_name as nm, round(similarity(invite_norm(x.first_name || ' ' || x.last_name), k)::numeric, 3) as score
      from people x where x.church_id = c and x.inactive is null and x.extra->'removed' is null) s
   where s.score >= 0.5 order by s.score desc limit 1;
  if not found or top.same > 1 then return base || jsonb_build_object('invitedByName', typed); end if;
  if top.id = any (p_self) then return base; end if;
  return base || jsonb_build_object('invitedByName', typed, 'inviteAsk', jsonb_build_object('personId', top.id, 'name', top.nm, 'typed', typed, 'status', 'waiting', 'at', now()));
end $$;
revoke execute on function invite_attrib(uuid, text, text, uuid[]) from public, anon, authenticated;
revoke execute on function invite_code_for(uuid, text, text) from public, anon, authenticated;

-- The invite details on a registration only change through the functions here, never by saving the registration
-- from the app (an out-of-date phone can't wipe or forge who invited someone).
create or replace function registrations_invite_guard() returns trigger
language plpgsql as $$
declare keys text[] := array['inviteAsked', 'invitedById', 'invitedVia', 'invitedByName', 'inviteAsk']; k text;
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
drop trigger if exists registrations_invite_guard on registrations;
create trigger registrations_invite_guard before insert or update on registrations for each row execute function registrations_invite_guard();

-- ---------- Registering (from round 8), with who invited them ----------
create or replace function register_event_do(p_slug text, p_event text, p_reg jsonb, p_self uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid; ctry text; e events; taken int; cap int; st text; tk text; rid text; lead_id text; pid uuid; o jsonb; i int := 0;
        key text; out jsonb := '[]'::jsonb; okey text; others jsonb := coalesce(p_reg->'others', '[]'::jsonb);
        fn text := nullif(trim(coalesce(p_reg->>'firstName', '')), '');
        ln text := nullif(trim(coalesce(p_reg->>'lastName', '')), '');
        full_name text; cat jsonb; cat_id text := nullif(p_reg->>'category', ''); cat_used int; cat_cap int;
        self uuid[]; inv jsonb; mine jsonb;
begin
  if p_reg ? 'firstName' or p_reg ? 'lastName' then
    if fn is null then raise exception 'Enter your first name'; end if;
    if ln is null then raise exception 'Enter your last name'; end if;
    full_name := fn || ' ' || ln;
  else
    full_name := trim(coalesce(p_reg->>'name', ''));
  end if;
  if length(regexp_replace(coalesce(p_reg->>'phone', ''), '\D', '', 'g')) < 10 then raise exception 'Enter a valid phone number'; end if;
  if length(full_name) < 2 then raise exception 'Enter your name'; end if;
  if p_reg ? 'firstName' and coalesce(p_reg->>'email', '') !~ '^\S+@\S+\.\S+$' then raise exception 'Enter a valid email address'; end if;
  if jsonb_array_length(others) > 20 then raise exception 'You can register up to 20 people at once'; end if;
  select id, country into c, ctry from churches where slug = p_slug;
  key := phone_key(p_reg->>'phone', ctry);
  select * into e from events where church_id = c and slug = p_event and status = 'published';
  if e.id is null then raise exception 'This event is not open for registration'; end if;
  -- At the venue (with its check-in code), people can still register on the day after online registration closes
  if e.data->>'closesAt' is not null and now() > (e.data->>'closesAt')::timestamptz and venue_code_ok(e, p_reg->>'venueCode') <> 'ok' then raise exception 'Registration has closed'; end if;
  if (e.data->>'end') is not null and now() > (e.data->>'end')::timestamptz then raise exception 'This event has ended'; end if;
  perform pg_advisory_xact_lock(hashtext(c::text || '|' || e.id));

  -- Ticket category: one the person may choose (public and live, or private with its own link)
  if cat_id is not null then
    select x into cat from jsonb_array_elements(coalesce(e.data->'categories', '[]'::jsonb)) x
     where x->>'id' = cat_id and coalesce((x->>'live')::boolean, true)
       and (not coalesce((x->>'private')::boolean, false) or x->>'token' = coalesce(p_reg->>'categoryToken', ''));
    if cat is null then raise exception 'That ticket type isn''t available'; end if;
  elsif exists (select 1 from jsonb_array_elements(coalesce(e.data->'categories', '[]'::jsonb)) x
                 where coalesce((x->>'live')::boolean, true) and not coalesce((x->>'private')::boolean, false)) then
    raise exception 'Choose a ticket type';
  end if;

  -- Already registered: give back their tickets. The first inviter stays.
  select id into lead_id from registrations
   where church_id = c and event_id = e.id and data->>'byRegId' is null and phone_key(data->>'phone', ctry) = key limit 1;
  if lead_id is not null then
    select jsonb_agg(jsonb_build_object('name', data->>'name', 'ticket', data->>'ticket', 'status', 'already', 'category', data->>'category') order by (data->>'byRegId') nulls first)
      into out from registrations where church_id = c and event_id = e.id and (id = lead_id or data->>'byRegId' = lead_id);
    return jsonb_build_object('status', 'already', 'ticket', out->0->>'ticket', 'tickets', out);
  end if;

  select coalesce(sum(1 + coalesce((data->>'guests')::int, 0)), 0) into taken from registrations where church_id = c and event_id = e.id and data->>'status' = 'confirmed';
  cap := nullif(e.data->>'capacity', '')::int;
  if cat is not null then
    cat_cap := nullif(cat->>'limit', '')::int;
    select count(*) into cat_used from registrations where church_id = c and event_id = e.id and data->>'category' = cat_id and data->>'status' in ('confirmed', 'pending');
    if cat_cap is not null and cat_used + 1 + jsonb_array_length(others) > cat_cap then
      raise exception 'Sorry, % tickets are all taken', cat->>'name';
    end if;
  end if;

  -- Who invited them, worked out here from a link or a typed name. People registered together share it.
  select array_agg(id) into self from people where church_id = c and (id = p_self or phone_key(phone, ctry) = key
     or (position('@' in coalesce(p_reg->>'email', '')) > 0 and lower(email) = lower(trim(p_reg->>'email'))));
  inv := invite_attrib(c, p_reg->>'inviteCode', p_reg->>'invitedBy', coalesce(self, '{}'));

  for o in select jsonb_build_object('name', full_name, 'firstName', fn, 'lastName', ln, 'phone', p_reg->>'phone', 'altPhone', nullif(trim(coalesce(p_reg->>'altPhone', '')), ''), 'email', p_reg->>'email', 'answers', coalesce(p_reg->'answers', '{}'::jsonb))
           union all select x from jsonb_array_elements(others) x loop
    if length(trim(coalesce(o->>'name', ''))) < 2 then raise exception 'Enter a name for everyone you register'; end if;
    st := case when coalesce((e.data->>'needsApproval')::boolean, false) then 'pending'
               when cap is not null and taken + 1 > cap then 'waitlist' else 'confirmed' end;
    if st = 'confirmed' then taken := taken + 1; end if;
    tk := next_event_ticket(c, e);
    rid := gen_random_uuid()::text;
    okey := phone_key(coalesce(nullif(o->>'phone', ''), case when i = 0 then p_reg->>'phone' end, ''), ctry);
    pid := null;
    if length(okey) = 10 then select id into pid from people where church_id = c and phone_key(phone, ctry) = okey limit 1; end if;
    -- Someone registered along with others can't be their own inviter
    mine := case when pid is not null and pid::text in (coalesce(inv->>'invitedById', ''), coalesce(inv->'inviteAsk'->>'personId', '')) then jsonb_build_object('inviteAsked', true) else inv end;
    insert into registrations (id, church_id, event_id, person_id, data)
    values (rid, c, e.id, pid, jsonb_strip_nulls(jsonb_build_object(
      'id', rid, 'eventId', e.id, 'personId', pid, 'name', trim(o->>'name'),
      'firstName', nullif(trim(coalesce(o->>'firstName', '')), ''), 'lastName', nullif(trim(coalesce(o->>'lastName', '')), ''),
      'phone', intl_phone(coalesce(nullif(o->>'phone', ''), p_reg->>'phone'), ctry), 'altPhone', nullif(intl_phone(o->>'altPhone', ctry), ''), 'email', nullif(lower(trim(o->>'email')), ''),
      'guests', 0, 'days', coalesce(p_reg->'days', '[]'::jsonb), 'answers', coalesce(o->'answers', '{}'::jsonb),
      'type', coalesce(p_reg->>'type', 'individual'), 'byRegId', lead_id, 'category', cat_id,
      'ticket', tk, 'status', st, 'checkins', '[]'::jsonb, 'sessions', '[]'::jsonb, 'checkinLog', '[]'::jsonb, 'at', now()) || mine));
    if i = 0 then lead_id := rid; end if;
    out := out || jsonb_strip_nulls(jsonb_build_object('name', trim(o->>'name'), 'ticket', tk, 'status', st, 'category', cat_id));
    i := i + 1;
  end loop;
  return jsonb_build_object('status', out->0->>'status', 'ticket', out->0->>'ticket', 'tickets', out);
end $$;
revoke execute on function register_event_do(text, text, jsonb, uuid) from public, anon, authenticated;

create or replace function register_event(p_slug text, p_event text, p_reg jsonb) returns jsonb
language sql security definer set search_path = public as $$ select register_event_do(p_slug, p_event, p_reg, null) $$;
grant execute on function register_event(text, text, jsonb) to anon, authenticated;

create or replace function register_event_member(p_slug text, p_event text, p_reg jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid; ctry text; e events; me uuid; joined boolean := false; res jsonb; mail text; reg jsonb; bd text := nullif(p_reg->>'birthday', '');
begin
  if auth.uid() is null then raise exception 'Sign in with Google first'; end if;
  select id, country into c, ctry from churches where slug = p_slug;
  select * into e from events where church_id = c and slug = p_event and status = 'published';
  if e.id is null then raise exception 'This event is not open for registration'; end if;
  select email into mail from auth.users where id = auth.uid();

  select id into me from people where church_id = c and user_id = auth.uid() limit 1;
  if me is null then
    -- New to the church: the birthday (day and month) and male or female are needed to join
    if bd is null or bd !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose your birthday (day and month)'; end if;
    if coalesce(p_reg->>'gender', '') not in ('M', 'F') then raise exception 'Choose male or female'; end if;
    me := join_church(jsonb_build_object('church', c, 'firstName', p_reg->>'firstName', 'lastName', p_reg->>'lastName',
                                         'gender', p_reg->>'gender', 'phone', p_reg->>'phone', 'birthday', bd));
    -- Like anyone joining from search, they wait for the admin to confirm them (joined_via 'search')
    insert into activity_log (church_id, actor_id, action, target_table, target_id) values (c, me, 'joined by registering for ' || (e.data->>'title'), 'people', me);
    joined := true;
  else
    -- Already in: fill in a birthday the church didn't have
    if bd is not null and bd ~ '^\d{4}-\d{2}-\d{2}$' then update people set birthday = bd::date where id = me and birthday is null; end if;
  end if;

  -- Registered already (by this account)? Give back their tickets
  if exists (select 1 from registrations where church_id = c and event_id = e.id and person_id = me) then
    select jsonb_agg(jsonb_build_object('name', data->>'name', 'ticket', data->>'ticket', 'status', 'already') order by data->>'at')
      into res from registrations where church_id = c and event_id = e.id and person_id = me;
    return jsonb_build_object('status', 'already', 'ticket', res->0->>'ticket', 'tickets', res, 'churchId', c, 'joined', joined);
  end if;

  -- The email is always the Google account's
  reg := (p_reg - 'gender' - 'birthday') || jsonb_build_object('email', mail);
  res := register_event_do(p_slug, p_event, reg, me);
  -- The new registration (and an older one with the same phone, not yet linked) belongs to this member, who can't be their own inviter
  update registrations set person_id = me,
         data = jsonb_set(case when me::text in (coalesce(data->>'invitedById', ''), coalesce(data->'inviteAsk'->>'personId', ''))
                               then data - array['invitedById', 'invitedVia', 'invitedByName', 'inviteAsk'] else data end, '{personId}', to_jsonb(me::text))
   where church_id = c and event_id = e.id and data->>'byRegId' is null and (person_id is null or person_id = me)
     and (data->>'ticket' = res->>'ticket' or phone_key(data->>'phone', ctry) = phone_key(p_reg->>'phone', ctry));
  return res || jsonb_build_object('churchId', c, 'joined', joined);
end $$;
grant execute on function register_event_member(text, text, jsonb) to authenticated;

-- ---------- The door ----------
create or replace function door_reg(r registrations, p_day text, p_session text) returns jsonb
language sql stable security definer set search_path = public as $$
  with m as (select x from jsonb_array_elements(coalesce(r.data->'checkinLog', '[]'::jsonb)) with ordinality t(x, n)
             where x->>'day' = p_day and (p_session is null or x->>'session' = p_session) order by n desc limit 1),
       inn as (select coalesce(r.data->'checkins', '[]'::jsonb) ? p_day and (p_session is null or coalesce(r.data->'sessions', '[]'::jsonb) ? p_session) as yes)
  select jsonb_build_object(
    'id', r.id, 'name', r.data->>'name', 'ticket', r.data->>'ticket', 'status', r.data->>'status', 'type', r.data->>'type',
    'phone', case when length(regexp_replace(coalesce(r.data->>'phone', ''), '\D', '', 'g')) >= 4 then '•••• ' || right(regexp_replace(r.data->>'phone', '\D', '', 'g'), 4) else '' end,
    'email', case when r.data->>'email' like '%@%' then left(r.data->>'email', 2) || '•••@' || split_part(r.data->>'email', '@', 2) end,
    'checkins', coalesce(r.data->'checkins', '[]'::jsonb), 'sessions', coalesce(r.data->'sessions', '[]'::jsonb), 'checkinLog', coalesce(r.data->'checkinLog', '[]'::jsonb),
    'invitedBy', case when r.data->>'invitedById' is not null then r.data->>'invitedByName' end,
    'inBy', case when (select yes from inn) then coalesce((select p.first_name || ' ' || p.last_name from m join people p on p.id::text = m.x->>'byId'), 'someone on the team') end,
    'inAt', case when (select yes from inn) then (select m.x->>'at' from m) end)
$$;
revoke execute on function door_reg(registrations, text, text) from public, anon, authenticated;

create or replace function checkin_find(p_church uuid, p_event text, p_q text, p_day text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q text := trim(coalesce(p_q, '')); d text := coalesce(p_day, lagos_today()); dg text := regexp_replace(q, '\D', '', 'g'); out jsonb;
        tail text := regexp_replace(right(dg, 10), '^0', '');
begin
  perform checkin_guard(p_church, p_event);
  select coalesce(jsonb_agg(door_reg(r, d, null) order by r.data->>'name'), '[]'::jsonb) into out
    from registrations r
   where r.church_id = p_church and r.id in (
     select x.id from registrations x where x.church_id = p_church and x.event_id = p_event and (
       case
         when q like '%@%' then lower(x.data->>'email') = lower(q)
         when q ~ '^[A-Za-z0-9]{2,6}-[A-Za-z0-9]{3,}$' then upper(x.data->>'ticket') = upper(q)
         when length(dg) >= 7 and q !~* '[a-z]{3,}' then
           regexp_replace(coalesce(x.data->>'phone', ''), '\D', '', 'g') like '%' || tail
           or regexp_replace(coalesce(x.data->>'altPhone', ''), '\D', '', 'g') like '%' || tail
         when length(q) >= 3 then x.data->>'name' ilike '%' || q || '%'
         else false end)
     order by x.data->>'name' limit 8);
  return out;
end $$;
grant execute on function checkin_find(uuid, text, text, text) to authenticated;

-- Walk-ins: the door may type who invited them
drop function if exists checkin_walkin(uuid, text, text, text, text, text, text, text, text, text);
create or replace function checkin_walkin(p_church uuid, p_event text, p_name text, p_phone text, p_email text, p_day text, p_session text,
                                          p_first text default null, p_last text default null, p_alt text default null, p_invited text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e events; ctry text; key text; rid text; pid uuid; self uuid[];
        fn text := nullif(trim(coalesce(p_first, '')), ''); ln text := nullif(trim(coalesce(p_last, '')), '');
        nm text := coalesce(nullif(trim(concat_ws(' ', fn, ln)), ''), trim(coalesce(p_name, '')));
begin
  perform checkin_guard(p_church, p_event);
  select country into ctry from churches where id = p_church;
  key := phone_key(p_phone, ctry);
  if length(nm) < 2 then raise exception 'Enter their first and last name'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 10 then raise exception 'Enter a valid phone number'; end if;
  select * into e from events where church_id = p_church and id = p_event;
  perform pg_advisory_xact_lock(hashtext(p_church::text || '|' || e.id));
  select id into rid from registrations where church_id = p_church and event_id = e.id and phone_key(data->>'phone', ctry) = key order by (data->>'byRegId') nulls first limit 1;
  if rid is not null then return checkin_do(p_church, e.id, rid, p_day, p_session, 'phone'); end if;
  select id into pid from people where church_id = p_church and phone_key(phone, ctry) = key limit 1;
  select array_agg(id) into self from people where church_id = p_church and (phone_key(phone, ctry) = key
     or (position('@' in coalesce(p_email, '')) > 0 and lower(email) = lower(trim(p_email))));
  rid := gen_random_uuid()::text;
  insert into registrations (id, church_id, event_id, person_id, data) values (rid, p_church, e.id, pid, jsonb_strip_nulls(jsonb_build_object(
    'id', rid, 'eventId', e.id, 'personId', pid, 'name', nm, 'firstName', fn, 'lastName', ln,
    'phone', intl_phone(p_phone, ctry), 'altPhone', nullif(intl_phone(p_alt, ctry), ''), 'email', nullif(lower(trim(coalesce(p_email, ''))), ''),
    'guests', 0, 'days', jsonb_build_array(p_day), 'answers', '{}'::jsonb, 'type', 'individual', 'walkIn', true,
    'ticket', next_event_ticket(p_church, e), 'status', 'confirmed', 'checkins', '[]'::jsonb, 'sessions', '[]'::jsonb, 'checkinLog', '[]'::jsonb, 'at', now())
    || invite_attrib(p_church, null, p_invited, coalesce(self, '{}'))));
  insert into activity_log (church_id, actor_id, action, at) values (p_church, my_person(p_church), 'added a walk-in at ' || (e.data->>'title'), now());
  return checkin_do(p_church, e.id, rid, p_day, p_session, 'walkin');
end $$;
grant execute on function checkin_walkin(uuid, text, text, text, text, text, text, text, text, text, text) to authenticated;

create or replace function venue_find_reg(c uuid, e events, p_who text) returns registrations
language sql stable security definer set search_path = public as $$
  select r.* from registrations r join churches ch on ch.id = r.church_id
   where r.church_id = c and r.event_id = e.id and (
     case when position('@' in coalesce(p_who, '')) > 0 then lower(r.data->>'email') = lower(trim(p_who))
          when length(regexp_replace(coalesce(p_who, ''), '\D', '', 'g')) >= 10 then
            phone_key(r.data->>'phone', ch.country) = phone_key(p_who, ch.country) or phone_key(r.data->>'altPhone', ch.country) = phone_key(p_who, ch.country)
          else false end)
   order by (r.data->>'byRegId') nulls first, r.data->>'at' limit 1
$$;

-- The page knows the church's country, for phone numbers
create or replace function event_page(p_slug text, p_event text, p_cat text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('church', jsonb_build_object('name', c.name, 'slug', c.slug, 'country', c.country, 'profile', coalesce(c.profile, '{}'::jsonb) - 'prayerViewers'),
         'event', event_public(e, p_cat),
         'registered', (select coalesce(sum(1 + coalesce((r.data->>'guests')::int, 0)), 0) from registrations r where r.church_id = c.id and r.event_id = e.id and r.data->>'status' = 'confirmed'),
         'recent', coalesce((select jsonb_agg(x.initials) from (
             select upper(left(split_part(r.data->>'name', ' ', 1), 1) || left(split_part(r.data->>'name', ' ', 2), 1)) initials
             from registrations r where r.church_id = c.id and r.event_id = e.id and r.data->>'status' = 'confirmed'
             order by r.updated_at desc limit 4) x), '[]'::jsonb))
  from churches c join events e on e.church_id = c.id
  where c.slug = p_slug and e.slug = p_event and e.status = 'published'
$$;
grant execute on function event_page(text, text, text) to anon, authenticated;

-- ---------- "You invited Ada Obi for Rise 2026. Yes or No?" ----------
-- What's waiting on the signed-in person, and the registrations just credited to them (the last 14 days).
create or replace function my_invite_asks(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'asks', coalesce((select jsonb_agg(x order by x->>'at') from (
        select distinct on (coalesce(r.data->>'byRegId', r.id)) jsonb_build_object('regId', r.id, 'eventId', e.id, 'event', e.data->>'title', 'name', r.data->>'name', 'typed', r.data->'inviteAsk'->>'typed', 'at', r.data->'inviteAsk'->>'at',
          'more', (select count(*) from registrations z where z.church_id = c and z.event_id = r.event_id and z.id <> r.id and coalesce(z.data->>'byRegId', z.id) = coalesce(r.data->>'byRegId', r.id)
                     and z.data->'inviteAsk'->>'personId' = my_person(c)::text and z.data->'inviteAsk'->>'status' = 'waiting')) as x
          from registrations r join events e on e.church_id = r.church_id and e.id = r.event_id
         where r.church_id = c and my_person(c) is not null and r.data->'inviteAsk'->>'personId' = my_person(c)::text and r.data->'inviteAsk'->>'status' = 'waiting'
         order by coalesce(r.data->>'byRegId', r.id), (r.data->>'byRegId') nulls first) q), '[]'::jsonb),
    'credits', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('regId', r.id, 'eventId', e.id, 'event', e.data->>'title', 'name', r.data->>'name', 'via', r.data->>'invitedVia', 'at', r.data->>'at') as x
          from registrations r join events e on e.church_id = r.church_id and e.id = r.event_id
         where r.church_id = c and my_person(c) is not null and r.data->>'invitedById' = my_person(c)::text and (r.data->>'at')::timestamptz > now() - interval '14 days'
         order by r.data->>'at' desc limit 50) q), '[]'::jsonb))
$$;
grant execute on function my_invite_asks(uuid) to authenticated;

-- Only the person asked, once. Everyone registered together gets the same answer.
create or replace function answer_invite(p_church uuid, p_reg text, p_yes boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := my_person(p_church); r registrations; nm text; n int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into r from registrations where church_id = p_church and id = p_reg for update;
  if r.id is null or coalesce(r.data->'inviteAsk'->>'personId', '') <> me::text then raise exception 'This question isn''t for you'; end if;
  if r.data->'inviteAsk'->>'status' <> 'waiting' then raise exception 'You''ve already answered'; end if;
  select first_name || ' ' || last_name into nm from people where id = me;
  update registrations x set updated_at = now(), data = x.data
      || jsonb_build_object('inviteAsk', (x.data->'inviteAsk') || jsonb_build_object('status', case when p_yes then 'yes' else 'no' end, 'answeredAt', now()))
      || case when p_yes then jsonb_build_object('invitedById', me, 'invitedVia', 'confirmed', 'invitedByName', nm) else '{}'::jsonb end
   where x.church_id = p_church and x.event_id = r.event_id and coalesce(x.data->>'byRegId', x.id) = coalesce(r.data->>'byRegId', r.id)
     and x.data->'inviteAsk'->>'personId' = me::text and x.data->'inviteAsk'->>'status' = 'waiting';
  get diagnostics n = row_count;
  insert into activity_log (church_id, actor_id, action) values (p_church, me,
    'said ' || case when p_yes then 'Yes' else 'No' end || ' to inviting ' || (r.data->>'name') || ' for ' || coalesce((select data->>'title' from events where church_id = p_church and id = r.event_id), 'an event')
    || case when n > 1 then ' and ' || (n - 1)::text || ' more' else '' end);
end $$;
grant execute on function answer_invite(uuid, text, boolean) to authenticated;

-- The committee and the event's editors can correct a wrong inviter (or set none). Logged.
create or replace function set_inviter(p_church uuid, p_reg text, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r registrations; nm text;
begin
  select * into r from registrations where church_id = p_church and id = p_reg for update;
  if r.id is null then raise exception 'That registration is no longer there'; end if;
  if not (event_editor(p_church, r.event_id) or on_committee(p_church, r.event_id)) then raise exception 'Only the committee and the event''s editors can change who invited someone'; end if;
  if p_person is not null then
    select first_name || ' ' || last_name into nm from people where id = p_person and church_id = p_church;
    if nm is null then raise exception 'Choose someone in the church'; end if;
    if r.person_id = p_person then raise exception 'Someone can''t be their own inviter'; end if;
  end if;
  update registrations set updated_at = now(), data = (data - array['invitedById', 'invitedByName', 'inviteAsk']) || jsonb_build_object('inviteAsked', true, 'invitedVia', 'manager')
      || case when p_person is null then '{}'::jsonb else jsonb_build_object('invitedById', p_person, 'invitedByName', nm) end
   where church_id = p_church and id = p_reg;
  insert into activity_log (church_id, actor_id, action) values (p_church, my_person(p_church),
    case when p_person is null then 'removed the inviter of ' || (r.data->>'name') else 'set ' || nm || ' as the inviter of ' || (r.data->>'name') end
    || ' for ' || coalesce((select data->>'title' from events where church_id = p_church and id = r.event_id), 'an event'));
end $$;
grant execute on function set_inviter(uuid, text, uuid) to authenticated;
-- For that correction only: names to choose from, never contact details
create or replace function invite_people(p_church uuid, p_event text, p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (event_editor(p_church, p_event) or on_committee(p_church, p_event)) then raise exception 'Not allowed'; end if;
  if length(trim(coalesce(p_q, ''))) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.nm, 'dept', x.dept) order by x.nm) from (
    select p.id, p.first_name || ' ' || p.last_name as nm,
           (select g.name from group_members gm join groups g on g.id = gm.group_id where gm.person_id = p.id order by g.kind, g.name limit 1) as dept
      from people p where p.church_id = p_church and p.inactive is null and p.extra->'removed' is null
       and (p.first_name || ' ' || p.last_name ilike '%' || trim(p_q) || '%' or p.last_name || ' ' || p.first_name ilike '%' || trim(p_q) || '%')
     order by 2 limit 12) x), '[]'::jsonb);
end $$;
grant execute on function invite_people(uuid, text, text) to authenticated;

-- ---------- Merging a new joiner: their invite name and the people they invited move across ----------
create or replace function merge_joiner(p_church uuid, p_new uuid, p_keep uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid; v_code text;
begin
  if not has_perm(p_church, 'people.edit') then raise exception 'Not allowed'; end if;
  select user_id, invite_code into uid, v_code from people where id = p_new and church_id = p_church;
  if uid is null then raise exception 'Nothing to merge'; end if;
  if exists (select 1 from people where id = p_keep and church_id = p_church and user_id is not null) then raise exception 'That record already has an account'; end if;
  update people set user_id = null, invite_code = null where id = p_new;
  update invite_codes set person_id = p_keep where church_id = p_church and person_id = p_new;
  update people set user_id = uid, invite_code = coalesce(invite_code, v_code), confirmed_at = coalesce(confirmed_at, now()), extra = extra - 'possibleMatchId' where id = p_keep;
  update attendance_records set person_id = p_keep where person_id = p_new and church_id = p_church;
  update registrations set person_id = p_keep, data = jsonb_set(data, '{personId}', to_jsonb(p_keep::text)) where church_id = p_church and person_id = p_new;
  update registrations set data = jsonb_set(data, '{invitedById}', to_jsonb(p_keep::text)) where church_id = p_church and data->>'invitedById' = p_new::text;
  update registrations set data = jsonb_set(data, '{inviteAsk,personId}', to_jsonb(p_keep::text)) where church_id = p_church and data->'inviteAsk'->>'personId' = p_new::text;
  update registrations set data = data - array['invitedById', 'invitedVia', 'invitedByName', 'inviteAsk']
   where church_id = p_church and person_id = p_keep and p_keep::text in (coalesce(data->>'invitedById', ''), coalesce(data->'inviteAsk'->>'personId', ''));
  delete from role_assignments where person_id = p_new and church_id = p_church;
  delete from people where id = p_new;
  insert into activity_log (church_id, actor_id, action) values (p_church, my_person(p_church), 'merged a new joiner with their existing record');
end $$;
grant execute on function merge_joiner(uuid, uuid, uuid) to authenticated;
