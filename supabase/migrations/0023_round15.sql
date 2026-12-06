-- Round 15: altar calls (templates, responses, routing, follow-up, disciplers, pledges) and celebration cards
-- (photos, photo requests by link, card states and each person's card choices). Safe to run more than once. Run after round 14.

-- =====================================================================================================
-- Helpers
-- =====================================================================================================
-- In a department or unit with this tag (media, ushering, followup…), as a member or a leader.
create or replace function in_tagged_group(c uuid, tag text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members gm join groups g on g.id = gm.group_id
                  where g.church_id = c and gm.church_id = c and tag = any (g.tags) and gm.person_id = my_person(c))
$$;
-- Sets up altar calls, assigns and reassigns: pastors, the admin, and the follow-up heads.
create or replace function altar_staff(c uuid) returns boolean
language sql stable security definer set search_path = public as $$ select is_pastor(c) or is_church_admin(c) or has_perm_wide(c, 'followup.assign') $$;
-- Starts an altar call: the above and the Media team.
create or replace function altar_taker(c uuid) returns boolean
language sql stable security definer set search_path = public as $$ select altar_staff(c) or in_tagged_group(c, 'media') $$;
-- Captures responses: the above, ushers, the follow-up team, and any department leader.
create or replace function altar_capturer(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select altar_taker(c) or in_tagged_group(c, 'ushering') or in_tagged_group(c, 'followup')
      or exists (select 1 from group_members where church_id = c and person_id = my_person(c) and is_leader)
$$;
-- Pledges: pastors and Finance.
create or replace function pledge_staff(c uuid) returns boolean
language sql stable security definer set search_path = public as $$ select is_pastor(c) or has_perm_wide(c, 'finance.review') or has_perm_wide(c, 'finance.view') $$;
-- Celebration cards: pastors, the admin, people.edit and the Media team.
create or replace function cards_team(c uuid) returns boolean
language sql stable security definer set search_path = public as $$ select is_pastor(c) or is_church_admin(c) or has_perm_wide(c, 'people.edit') or in_tagged_group(c, 'media') $$;
-- A card's key is one person's id, or two ids "a|b" for a couple. Mine, or my child's.
create or replace function card_key_mine(c uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select my_person(c) is not null and (position(my_person(c)::text in coalesce(k, '')) > 0 or coalesce(parent_of(c, as_uuid(split_part(k, '|', 1))), false))
$$;

-- =====================================================================================================
-- 1. Altar calls
-- =====================================================================================================
create table if not exists altar_calls (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  by_id uuid,
  status text not null default 'open',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table altar_calls enable row level security;
alter table altar_calls drop constraint if exists altar_calls_status_check;
alter table altar_calls add constraint altar_calls_status_check check (status in ('open', 'closed'));
drop policy if exists "read altar calls" on altar_calls;
create policy "read altar calls" on altar_calls for select using (is_church_member(church_id));
drop policy if exists "start altar calls" on altar_calls;
create policy "start altar calls" on altar_calls for insert with check (altar_taker(church_id) and by_id = my_person(church_id));
drop policy if exists "run altar calls" on altar_calls;
create policy "run altar calls" on altar_calls for update using (altar_taker(church_id));

create or replace function altar_call_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.status is distinct from new.data->>'status' or new.by_id is distinct from as_uuid(new.data->>'byId') then raise exception 'That altar call doesn''t match its record'; end if;
  if coalesce(new.data->>'family', '') not in ('decision', 'ministry', 'giving', 'custom') then raise exception 'Choose the kind of altar call'; end if;
  if length(trim(coalesce(new.data->>'title', ''))) < 2 then raise exception 'Give the altar call a name'; end if;
  if tg_op = 'UPDATE' then new.by_id := old.by_id; new.data := jsonb_set(new.data, '{byId}', to_jsonb(old.by_id)); end if;
  return new;
end $$;
drop trigger if exists altar_call_guard on altar_calls;
create trigger altar_call_guard before insert or update on altar_calls for each row execute function altar_call_guard();

create table if not exists altar_responses (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  call_id text not null,
  person_id uuid not null references people on delete cascade,
  family text not null,
  by_id uuid,
  assignee_id uuid,
  discipler_id uuid,
  stage text not null default 'new',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table altar_responses enable row level security;
create index if not exists altar_responses_call on altar_responses (church_id, call_id);
create index if not exists altar_responses_assignee on altar_responses (church_id, assignee_id);
alter table altar_responses drop constraint if exists altar_responses_family_check;
alter table altar_responses add constraint altar_responses_family_check check (family in ('decision', 'ministry', 'giving', 'custom'));
alter table altar_responses drop constraint if exists altar_responses_stage_check;
alter table altar_responses add constraint altar_responses_stage_check check (stage in ('new', 'contacted', 'in_class', 'completed', 'baptised', 'member', 'serving', 'unreachable'));
-- Pastors see everything. Decision (and custom) responses: the admin and follow-up heads. Giving: Finance.
-- Ministry: only pastors and whoever it's assigned to. Anyone sees what they captured or were given to follow up.
drop policy if exists "read altar responses" on altar_responses;
create policy "read altar responses" on altar_responses for select using (is_church_member(church_id) and (
  is_pastor(church_id) or person_id = my_person(church_id) or by_id = my_person(church_id) or assignee_id = my_person(church_id) or discipler_id = my_person(church_id)
  or (family in ('decision', 'custom') and (is_church_admin(church_id) or has_perm_wide(church_id, 'followup.assign')))
  or (family = 'giving' and pledge_staff(church_id))));
drop policy if exists "capture altar responses" on altar_responses;
create policy "capture altar responses" on altar_responses for insert with check (by_id = my_person(church_id) and altar_capturer(church_id));
drop policy if exists "follow up altar responses" on altar_responses;
create policy "follow up altar responses" on altar_responses for update using (is_church_member(church_id) and (
  is_pastor(church_id) or by_id = my_person(church_id) or assignee_id = my_person(church_id) or discipler_id = my_person(church_id)
  or (family in ('decision', 'custom') and (is_church_admin(church_id) or has_perm_wide(church_id, 'followup.assign')))
  or (family = 'giving' and pledge_staff(church_id))));

create or replace function altar_response_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare staff boolean := altar_staff(new.church_id);
begin
  if auth.uid() is null then return new; end if;
  if new.person_id is distinct from as_uuid(new.data->>'personId') or new.call_id is distinct from new.data->>'callId' or new.family is distinct from new.data->>'family'
     or new.by_id is distinct from as_uuid(new.data->>'byId') or new.assignee_id is distinct from as_uuid(new.data->>'assigneeId')
     or new.discipler_id is distinct from as_uuid(new.data->>'disciplerId') or new.stage is distinct from new.data->>'stage' then
    raise exception 'That response doesn''t match its record';
  end if;
  if tg_op = 'INSERT' then
    if coalesce((new.data->>'consent')::boolean, false) is not true then raise exception 'They need to agree to be contacted'; end if;
    if new.stage <> 'new' or jsonb_array_length(coalesce(new.data->'outcomes', '[]'::jsonb)) > 0 then raise exception 'A new response starts as new'; end if;
    if not exists (select 1 from people where church_id = new.church_id and id = new.person_id) then raise exception 'Choose who responded'; end if;
    return new;
  end if;
  if new.person_id <> old.person_id or new.call_id <> old.call_id or new.family <> old.family or new.by_id is distinct from old.by_id then raise exception 'Who responded, and to what, can''t change'; end if;
  if jsonb_array_length(coalesce(new.data->'outcomes', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'outcomes', '[]'::jsonb))
     or jsonb_array_length(coalesce(new.data->'reassigned', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'reassigned', '[]'::jsonb)) then
    raise exception 'The follow-up history can''t be shortened';
  end if;
  if not staff and not is_pastor(new.church_id) then
    if new.assignee_id is distinct from old.assignee_id or new.discipler_id is distinct from old.discipler_id
       or new.data->'reassigned' is distinct from old.data->'reassigned' then raise exception 'The follow-up head assigns people'; end if;
    -- A follower can pass someone to a pastor, nothing else
    if new.data->'route' is distinct from old.data->'route' and coalesce(new.data->>'route', '') <> 'pastor' then raise exception 'The follow-up head assigns people'; end if;
  end if;
  return new;
end $$;
drop trigger if exists altar_response_guard on altar_responses;
create trigger altar_response_guard before insert or update on altar_responses for each row execute function altar_response_guard();

-- Pledges: Finance and pastors record and track them; the person sees their own.
create table if not exists pledges (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  person_id uuid not null references people on delete cascade,
  status text not null default 'open',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table pledges enable row level security;
alter table pledges drop constraint if exists pledges_status_check;
alter table pledges add constraint pledges_status_check check (status in ('open', 'part', 'fulfilled', 'released'));
drop policy if exists "read pledges" on pledges;
create policy "read pledges" on pledges for select using (is_church_member(church_id) and (person_id = my_person(church_id) or pledge_staff(church_id)));
drop policy if exists "record pledges" on pledges;
create policy "record pledges" on pledges for insert with check (pledge_staff(church_id));
drop policy if exists "track pledges" on pledges;
create policy "track pledges" on pledges for update using (pledge_staff(church_id));
create or replace function pledge_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.person_id is distinct from as_uuid(new.data->>'personId') or new.status is distinct from new.data->>'status' then raise exception 'That pledge doesn''t match its record'; end if;
  if coalesce(new.data->>'kind', '') not in ('money', 'materials', 'service') then raise exception 'Choose what was pledged'; end if;
  if tg_op = 'UPDATE' then
    if new.person_id <> old.person_id then raise exception 'Whose pledge it is can''t change'; end if;
    if jsonb_array_length(coalesce(new.data->'payments', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'payments', '[]'::jsonb)) then raise exception 'Payments can''t be removed'; end if;
    if new.status = 'released' and old.status <> 'released' and not is_pastor(new.church_id) then raise exception 'Only a pastor releases a pledge'; end if;
  end if;
  return new;
end $$;
drop trigger if exists pledge_guard on pledges;
create trigger pledge_guard before insert or update on pledges for each row execute function pledge_guard();

-- The public form: what the call is, and whether it's still open. 'always' is the church page's standing link.
create or replace function altar_call_public(p_slug text, p_call text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ch churches; d jsonb;
begin
  select * into ch from churches where slug = p_slug;
  if ch.id is null then raise exception 'Church not found'; end if;
  if p_call is distinct from 'always' then
    select data into d from altar_calls where church_id = ch.id and id = p_call;
    if d is null then return jsonb_build_object('found', false, 'church', ch.name); end if;
  end if;
  return jsonb_build_object('found', true, 'church', ch.name, 'logo', ch.profile->>'logo', 'color', ch.profile->>'color',
    'open', p_call = 'always' or d->>'status' = 'open' or (d->>'until' is not null and (d->>'until')::timestamptz > now()),
    'count', (select count(*) from altar_responses where church_id = ch.id and call_id = p_call),
    'call', case when d is null then null else jsonb_build_object('title', d->>'title', 'theme', d->>'theme', 'family', d->>'family', 'calls', d->'calls', 'questions', d->'questions') end,
    'templates', case when p_call = 'always' then ch.profile->'altar'->'templates' else null end);
end $$;
grant execute on function altar_call_public(text, text) to anon, authenticated;

-- Someone responds on the screen, by the share link or the standing link. New numbers become first-timers;
-- the response waits for the follow-up head or a pastor to route (Traqi does it the next time they open it).
create or replace function altar_respond_public(p_slug text, p_call text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid; d jsonb; pid uuid; key text := right(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), 10); fresh boolean := false; st jsonb;
        rid text := 'ar' || replace(gen_random_uuid()::text, '-', ''); fam text; via text := coalesce(p->>'via', 'link'); ans jsonb := '{}'::jsonb; k text; v jsonb;
begin
  select id into c from churches where slug = p_slug;
  if c is null then raise exception 'Church not found'; end if;
  if p_call = 'always' then fam := 'decision'; via := 'always';
  else
    select data into d from altar_calls where church_id = c and id = p_call;
    if d is null then raise exception 'This altar call isn''t open'; end if;
    if not (d->>'status' = 'open' or (d->>'until' is not null and (d->>'until')::timestamptz > now())) then raise exception 'This altar call has closed. Please speak to an usher or a pastor.'; end if;
    fam := d->>'family';
    if via not in ('screen', 'link') then via := 'link'; end if;
  end if;
  if length(key) < 10 then raise exception 'Enter a valid phone number'; end if;
  if coalesce((p->>'consent')::boolean, false) is not true then raise exception 'Please agree that the church may contact you'; end if;
  if jsonb_typeof(p->'choices') <> 'array' or jsonb_array_length(p->'choices') = 0 then raise exception 'Choose what you''re responding to'; end if;
  if (select count(*) from altar_responses r join people x on x.id = r.person_id where r.church_id = c and right(regexp_replace(x.phone, '\D', '', 'g'), 10) = key and r.updated_at > now() - interval '1 day') >= 3 then
    raise exception 'Thank you. We already have your response.';
  end if;
  -- Answers: short text only
  if jsonb_typeof(p->'answers') = 'object' then
    for k, v in select * from jsonb_each(p->'answers') limit 20 loop
      ans := ans || jsonb_build_object(left(k, 40), case when jsonb_typeof(v) = 'array' then v else to_jsonb(left(v #>> '{}', 1000)) end);
    end loop;
  end if;
  select id into pid from people where church_id = c and right(regexp_replace(phone, '\D', '', 'g'), 10) = key limit 1;
  if pid is null then
    fresh := true;
    st := welcome_v2(p_slug, coalesce(p->>'firstName', ''), coalesce(p->>'lastName', ''), coalesce(p->>'gender', ''), p->>'phone', coalesce(p->>'area', ''), 'Altar call', true, null);
    select id into pid from people where church_id = c and right(regexp_replace(phone, '\D', '', 'g'), 10) = key limit 1;
  end if;
  if pid is null then raise exception 'We couldn''t add you. Please try again.'; end if;
  insert into altar_responses (id, church_id, call_id, person_id, family, stage, data) values (rid, c, p_call, pid, fam, 'new', jsonb_build_object(
    'id', rid, 'callId', p_call, 'family', fam, 'personId', pid, 'at', now(), 'via', via, 'online', coalesce((p->>'online')::boolean, false),
    'choices', (select coalesce(jsonb_agg(left(x, 40)), '[]'::jsonb) from (select jsonb_array_elements_text(p->'choices') x limit 10) y),
    'answers', ans, 'talk', coalesce((p->>'talk')::boolean, false), 'details', left(coalesce(p->>'details', ''), 1000),
    'ageGroup', left(coalesce(p->>'ageGroup', ''), 20), 'stage', 'new', 'outcomes', '[]'::jsonb, 'done', '[]'::jsonb, 'consent', true));
  insert into activity_log (church_id, actor_id, action) values (c, pid, 'responded to an altar call');
  return jsonb_build_object('ok', true, 'new', fresh);
end $$;
grant execute on function altar_respond_public(text, text, jsonb) to anon, authenticated;

-- =====================================================================================================
-- 2. Celebration cards
-- =====================================================================================================
create table if not exists card_photos (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  person_key text not null,
  by_id uuid,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table card_photos enable row level security;
drop policy if exists "read card photos" on card_photos;
create policy "read card photos" on card_photos for select using (is_church_member(church_id) and (cards_team(church_id) or card_key_mine(church_id, person_key)));
drop policy if exists "add card photos" on card_photos;
create policy "add card photos" on card_photos for insert with check (by_id = my_person(church_id) and (cards_team(church_id) or card_key_mine(church_id, person_key)));
drop policy if exists "change card photos" on card_photos;
create policy "change card photos" on card_photos for update using (cards_team(church_id) or by_id = my_person(church_id));

create table if not exists card_requests (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  person_key text not null,
  token text not null,
  status text not null default 'open',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table card_requests enable row level security;
create unique index if not exists card_requests_token on card_requests (token);
alter table card_requests drop constraint if exists card_requests_status_check;
alter table card_requests add constraint card_requests_status_check check (status in ('open', 'done'));
drop policy if exists "read card requests" on card_requests;
create policy "read card requests" on card_requests for select using (is_church_member(church_id) and (cards_team(church_id) or card_key_mine(church_id, person_key)));
drop policy if exists "ask for card photos" on card_requests;
create policy "ask for card photos" on card_requests for insert with check (cards_team(church_id) or card_key_mine(church_id, person_key));
drop policy if exists "close card requests" on card_requests;
create policy "close card requests" on card_requests for update using (cards_team(church_id) or card_key_mine(church_id, person_key));
create or replace function card_request_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.token is distinct from new.data->>'token' or new.person_key is distinct from new.data->>'key' or new.status is distinct from new.data->>'status' then raise exception 'That request doesn''t match its record'; end if;
  if length(new.token) < 20 then raise exception 'That link is too easy to guess'; end if;
  if tg_op = 'UPDATE' and new.token <> old.token then raise exception 'A request''s link can''t change'; end if;
  return new;
end $$;
drop trigger if exists card_request_guard on card_requests;
create trigger card_request_guard before insert or update on card_requests for each row execute function card_request_guard();

create table if not exists celebration_cards (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  person_key text not null,
  status text not null,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table celebration_cards enable row level security;
alter table celebration_cards drop constraint if exists celebration_cards_status_check;
alter table celebration_cards add constraint celebration_cards_status_check check (status in ('held', 'approved', 'shared'));
drop policy if exists "read celebration cards" on celebration_cards;
create policy "read celebration cards" on celebration_cards for select using (is_church_member(church_id) and (cards_team(church_id) or card_key_mine(church_id, person_key)));
drop policy if exists "review celebration cards" on celebration_cards;
create policy "review celebration cards" on celebration_cards for insert with check (cards_team(church_id));
drop policy if exists "change celebration cards" on celebration_cards;
create policy "change celebration cards" on celebration_cards for update using (cards_team(church_id));

-- Each person's choices (or a parent's, for a child): no cards, OK to post publicly, show my age.
create table if not exists card_prefs (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table card_prefs enable row level security;
drop policy if exists "read card choices" on card_prefs;
create policy "read card choices" on card_prefs for select using (is_church_member(church_id) and (cards_team(church_id) or card_key_mine(church_id, id)));
drop policy if exists "make card choices" on card_prefs;
create policy "make card choices" on card_prefs for insert with check (card_key_mine(church_id, id) or cards_team(church_id));
drop policy if exists "change card choices" on card_prefs;
create policy "change card choices" on card_prefs for update using (card_key_mine(church_id, id) or cards_team(church_id));
create or replace function card_prefs_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := my_person(new.church_id);
begin
  if auth.uid() is null then return new; end if;
  if new.id is distinct from new.data->>'id' or as_uuid(new.data->>'byId') is distinct from me then raise exception 'Make the choice in your own name'; end if;
  -- Only the person, or a parent for a child, says yes to public posting
  if coalesce((new.data->>'publicOk')::boolean, false) and (tg_op = 'INSERT' or coalesce((old.data->>'publicOk')::boolean, false) is not true)
     and not card_key_mine(new.church_id, new.id) then raise exception 'Only they (or a parent) can agree to public posting'; end if;
  return new;
end $$;
drop trigger if exists card_prefs_guard on card_prefs;
create trigger card_prefs_guard before insert or update on card_prefs for each row execute function card_prefs_guard();

-- Photo requests by link: no login. The link opens a page that uploads straight into the church's media folder.
create or replace function card_request_open(c uuid, t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from card_requests where church_id = c and token = t and status = 'open' and (data->>'date')::date >= current_date - 1)
$$;
grant execute on function card_request_open(uuid, text) to anon, authenticated;
drop policy if exists "card photos by link" on storage.objects;
create policy "card photos by link" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[2] = 'cardreq'
              and card_request_open(as_uuid((storage.foldername(name))[1]), (storage.foldername(name))[3]));

create or replace function card_request_public(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r card_requests; ch churches; names text;
begin
  select * into r from card_requests where token = p_token;
  if r.id is null then return jsonb_build_object('found', false); end if;
  select * into ch from churches where id = r.church_id;
  select string_agg(first_name, ' & ' order by first_name) into names from people
   where church_id = r.church_id and id::text = any (string_to_array(r.person_key, '|'));
  return jsonb_build_object('found', true, 'church', ch.name, 'churchId', ch.id, 'logo', ch.profile->>'logo', 'color', ch.profile->>'color',
    'names', names, 'occasion', r.data->>'occasion', 'date', r.data->>'date', 'open', card_request_open(r.church_id, p_token));
end $$;
grant execute on function card_request_public(text) to anon, authenticated;

create or replace function card_photo_public(p_token text, p_url text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r card_requests; pid text := 'cp' || replace(gen_random_uuid()::text, '-', '');
begin
  select * into r from card_requests where token = p_token;
  if r.id is null or not card_request_open(r.church_id, p_token) then raise exception 'This link has expired. Please ask the church for a new one.'; end if;
  if position(('/' || r.church_id::text || '/cardreq/' || p_token || '/') in coalesce(p_url, '')) = 0 then raise exception 'Upload the photo first'; end if;
  insert into card_photos (id, church_id, person_key, by_id, data) values (pid, r.church_id, r.person_key, null, jsonb_build_object(
    'id', pid, 'key', r.person_key, 'occasion', r.data->>'occasion', 'year', (r.data->>'year')::int, 'url', left(p_url, 500), 'byId', null, 'at', now(), 'via', 'link'));
  update card_requests set status = 'done', data = data || jsonb_build_object('status', 'done', 'photoId', pid) where church_id = r.church_id and id = r.id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function card_photo_public(text, text) to anon, authenticated;
