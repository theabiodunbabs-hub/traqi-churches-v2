-- Round 14: the People page for everyone, Connect groups (cells, clusters) and Professional Niches, and search by
-- title, department, group, niche role and skill. Members and workers still can't read other people's records:
-- what they may see comes from people_directory, worked out here. Safe to run more than once. Run after round 13.

-- ---------- Connect groups and niches ----------
-- Kept apart from departments, so joining one never makes anyone a Worker or gives department rights.
create table if not exists circles (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  kind text not null check (kind in ('connect', 'niche')),
  by_id uuid,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table circles enable row level security;
create table if not exists circle_members (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  circle_id text not null,
  person_id uuid not null references people on delete cascade,
  role text not null default 'member' check (role in ('lead', 'assistant', 'member')),
  status text not null default 'active' check (status in ('pending', 'active')),
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table circle_members enable row level security;
create index if not exists circle_members_circle on circle_members (church_id, circle_id);
create index if not exists circle_members_person on circle_members (church_id, person_id);
alter table circle_members drop constraint if exists circle_members_circle_fk;
alter table circle_members add constraint circle_members_circle_fk foreign key (church_id, circle_id) references circles (church_id, id) on delete cascade;
-- A group's WhatsApp link, readable only by the people in it and those who run it
create table if not exists circle_links (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  circle_id text not null,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table circle_links enable row level security;
alter table circle_links drop constraint if exists circle_links_circle_fk;
alter table circle_links add constraint circle_links_circle_fk foreign key (church_id, circle_id) references circles (church_id, id) on delete cascade;

create or replace function in_circle(c uuid, k text, who uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from circle_members m where m.church_id = c and m.circle_id = k and m.person_id = coalesce(who, my_person(c)) and m.status = 'active')
$$;
create or replace function leads_circle(c uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from circle_members m where m.church_id = c and m.circle_id = k and m.person_id = my_person(c) and m.status = 'active' and m.role in ('lead', 'assistant'))
$$;
-- Whoever may set up Connect groups: the pastorate, the admin and whoever may create departments
create or replace function runs_connect(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select my_person(c) is not null and (is_pastor(c) or has_perm(c, 'groups.manage') or my_person(c) in (select church_role_people(c, array['admin'])))
$$;
-- Whoever may set up niches: the pastorate, the admin, and the Niche Leads the church chose
create or replace function runs_niches(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select my_person(c) is not null and (is_pastor(c) or my_person(c) in (select church_role_people(c, array['admin']))
    or exists (select 1 from churches ch where ch.id = c and coalesce(ch.profile->'niche'->'leadIds', '[]'::jsonb) ? my_person(c)::text))
$$;
create or replace function manages_circle(c uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select leads_circle(c, k) or exists (select 1 from circles x where x.church_id = c and x.id = k
    and (x.by_id = my_person(c) or (x.kind = 'connect' and runs_connect(c)) or (x.kind = 'niche' and runs_niches(c))))
$$;

drop policy if exists "read circles" on circles;
create policy "read circles" on circles for select using (is_church_member(church_id));
drop policy if exists "add circles" on circles;
create policy "add circles" on circles for insert with check (by_id = my_person(church_id) and ((kind = 'connect' and runs_connect(church_id)) or (kind = 'niche' and runs_niches(church_id))));
drop policy if exists "edit circles" on circles;
create policy "edit circles" on circles for update using (manages_circle(church_id, id)) with check (manages_circle(church_id, id));
drop policy if exists "remove circles" on circles;
create policy "remove circles" on circles for delete using ((kind = 'connect' and runs_connect(church_id)) or (kind = 'niche' and runs_niches(church_id)) or by_id = my_person(church_id));

drop policy if exists "read circle members" on circle_members;
create policy "read circle members" on circle_members for select using (is_church_member(church_id));
drop policy if exists "join circles" on circle_members;
create policy "join circles" on circle_members for insert with check (person_id = my_person(church_id) or manages_circle(church_id, circle_id));
drop policy if exists "change circle members" on circle_members;
create policy "change circle members" on circle_members for update using (person_id = my_person(church_id) or manages_circle(church_id, circle_id)) with check (is_church_member(church_id));
drop policy if exists "leave circles" on circle_members;
create policy "leave circles" on circle_members for delete using (person_id = my_person(church_id) or manages_circle(church_id, circle_id));

drop policy if exists "read circle links" on circle_links;
create policy "read circle links" on circle_links for select using (in_circle(church_id, circle_id) or manages_circle(church_id, circle_id));
drop policy if exists "write circle links" on circle_links;
create policy "write circle links" on circle_links for all using (manages_circle(church_id, circle_id)) with check (manages_circle(church_id, circle_id));

-- The record always matches its columns
create or replace function circle_guard() returns trigger
language plpgsql as $$
begin
  if length(trim(coalesce(new.data->>'name', ''))) < 2 then raise exception 'Give it a name'; end if;
  if tg_op = 'UPDATE' then new.kind := old.kind; new.by_id := old.by_id; end if;
  new.data := new.data || jsonb_build_object('id', new.id, 'kind', new.kind, 'createdById', new.by_id);
  return new;
end $$;
drop trigger if exists circle_guard on circles;
create trigger circle_guard before insert or update on circles for each row execute function circle_guard();

-- Joining: a niche at once; a Connect group waits for its lead (with the reason, when it isn't the one recommended).
-- One Connect group at a time: approving a move takes them out of the old one. Nobody makes themselves a lead.
create or replace function circle_member_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := my_person(new.church_id); k circles; boss boolean;
begin
  select * into k from circles where church_id = new.church_id and id = new.circle_id;
  if k.id is null then raise exception 'That group is no longer there'; end if;
  new.id := new.circle_id || '|' || new.person_id;
  if auth.uid() is not null then
    boss := manages_circle(new.church_id, new.circle_id);
    if tg_op = 'UPDATE' then
      if new.person_id <> old.person_id or new.circle_id <> old.circle_id then raise exception 'That can''t change'; end if;
      if not boss and (new.role <> old.role or new.status <> old.status) then raise exception 'The group''s lead decides that'; end if;
    elsif not boss then
      if new.person_id <> me then raise exception 'Join in your own name'; end if;
      new.role := 'member';
      new.status := case when k.kind = 'connect' then 'pending' else 'active' end;
    end if;
  end if;
  if new.status = 'active' and k.kind = 'connect' then
    -- Leaving the old group; a request to another group stays, unless this is the request being approved
    delete from circle_members m using circles x where m.church_id = new.church_id and m.person_id = new.person_id and m.circle_id <> new.circle_id
      and x.church_id = m.church_id and x.id = m.circle_id and x.kind = 'connect' and (m.status = 'active' or tg_op = 'UPDATE');
  end if;
  new.data := new.data || jsonb_build_object('id', new.id, 'circleId', new.circle_id, 'personId', new.person_id, 'role', new.role, 'status', new.status);
  return new;
end $$;
drop trigger if exists circle_member_guard on circle_members;
create trigger circle_member_guard before insert or update on circle_members for each row execute function circle_member_guard();

create or replace function circle_link_guard() returns trigger
language plpgsql as $$
begin
  new.id := new.circle_id;
  new.data := new.data || jsonb_build_object('id', new.id, 'circleId', new.circle_id);
  return new;
end $$;
drop trigger if exists circle_link_guard on circle_links;
create trigger circle_link_guard before insert or update on circle_links for each row execute function circle_link_guard();

-- What the church calls them, whether niches are on, and who leads them. Changed by whoever runs them (not only the admin).
-- 'official': the church's official group links (WhatsApp, Telegram, others), set by the pastorate or the admin.
create or replace function set_circle_settings(c uuid, p_kind text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'connect' and not runs_connect(c) then raise exception 'Only the pastorate, the admin or whoever sets up groups can change this'; end if;
  if p_kind = 'niche' and not runs_niches(c) then raise exception 'Only the pastorate, the admin or a Niche Lead can change this'; end if;
  if p_kind = 'niche' and p_patch ? 'leadIds' and not (is_pastor(c) or my_person(c) in (select church_role_people(c, array['admin']))) then raise exception 'The pastor or the admin chooses the Niche Leads'; end if;
  if p_kind = 'official' and not (is_pastor(c) or my_person(c) in (select church_role_people(c, array['admin']))) then raise exception 'Only the pastorate or the admin can change the church''s group links'; end if;
  if p_kind not in ('connect', 'niche', 'official') then raise exception 'Unknown setting'; end if;
  update churches set profile = jsonb_set(coalesce(profile, '{}'::jsonb), array[p_kind], coalesce(profile->p_kind, '{}'::jsonb) || (p_patch - 'unused')) where id = c;
  insert into activity_log (church_id, actor_id, action) values (c, my_person(c), case p_kind when 'official' then 'changed the church''s group links' else 'changed the ' || case p_kind when 'connect' then 'Connect' else 'Professional Niche' end || ' settings' end);
end $$;
grant execute on function set_circle_settings(uuid, text, jsonb) to authenticated;

-- ---------- The directory ----------
-- Always in this order: the pastorate (Lead Pastor, then pastors), the admin, heads of department,
-- then Connect and niche leads and assistants, workers, members
create or replace function dir_rank(c uuid, p uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when p in (select church_role_people(c, array['lead'])) then 0
    when p in (select church_role_people(c, array['pastor'])) then 1
    when p in (select church_role_people(c, array['admin'])) then 2
    when exists (select 1 from group_members gm join groups g on g.id = gm.group_id where gm.church_id = c and gm.person_id = p and gm.is_leader and not ('family' = any (g.tags))) then 3
    when exists (select 1 from groups g, jsonb_array_elements(coalesce(g.extra->'assistants', '[]'::jsonb)) a where g.church_id = c and a->>'personId' = p::text)
      or exists (select 1 from circle_members m where m.church_id = c and m.person_id = p and m.status = 'active' and m.role in ('lead', 'assistant')) then 4
    when exists (select 1 from group_members gm join groups g on g.id = gm.group_id where gm.church_id = c and gm.person_id = p and not ('family' = any (g.tags))) then 5
    else 6 end
$$;
-- The people every member may find: the pastors, the admin, and the Membership and Follow-up heads
create or replace function is_key_person(c uuid, p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p in (select church_role_people(c, array['lead', 'pastor', 'admin']))
    or exists (select 1 from group_members gm join groups g on g.id = gm.group_id where gm.church_id = c and gm.person_id = p and gm.is_leader and g.tags && array['membership', 'followup'])
$$;
-- In the same department (a unit counts as its department). Family Life couples don't count.
create or replace function shares_dept(c uuid, a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members x join groups gx on gx.id = x.group_id, group_members y join groups gy on gy.id = y.group_id
                  where x.church_id = c and y.church_id = c and x.person_id = a and y.person_id = b and gx.kind in ('department', 'unit') and gy.kind in ('department', 'unit')
                    and not ('family' = any (gx.tags)) and not ('family' = any (gy.tags)) and coalesce(gx.parent_id, gx.id) = coalesce(gy.parent_id, gy.id))
$$;
create or replace function shares_connect(c uuid, a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from circle_members x join circles k on k.church_id = x.church_id and k.id = x.circle_id and k.kind = 'connect'
                   join circle_members y on y.church_id = x.church_id and y.circle_id = x.circle_id
                  where x.church_id = c and x.person_id = a and y.person_id = b and x.status = 'active' and y.status = 'active')
$$;
-- Heads of a department or unit, and leads of a Connect group or niche: they see everyone's number (the church chose this)
create or replace function heads_anything(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members gm join groups g on g.id = gm.group_id where gm.church_id = c and gm.person_id = my_person(c) and gm.is_leader and not ('family' = any (g.tags)))
      or exists (select 1 from circle_members m where m.church_id = c and m.person_id = my_person(c) and m.status = 'active' and m.role = 'lead')
$$;
-- Sees every adult already (as before this round)
create or replace function sees_all_people(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_pastor(c) or has_perm_wide(c, 'people.view') or my_person(c) in (select church_role_people(c, array['admin']))
      or heads_tag(c, array['followup', 'membership'], true) or heads_tag(c, array['training', 'media', 'welfare', 'family'], false)
$$;

-- One person as the directory shows them. The phone only when this viewer may have it.
create or replace function dir_entry(c uuid, p people, me uuid, heads boolean, contacts boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with names as (select coalesce((select profile->'connect'->>'name' from churches where id = c), 'Connect') as cn)
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'firstName', p.first_name, 'lastName', p.last_name, 'photo', p.photo_url, 'rank', dir_rank(c, p.id), 'key', is_key_person(c, p.id),
    'titles', coalesce((select jsonb_agg(t order by o, t) from (
        select distinct r.name as t, 0 as o from role_assignments ra join roles r on r.id = ra.role_id
         where ra.church_id = c and ra.person_id = p.id and r.key not in ('member', 'worker') and (ra.pending is null or ra.pending->>'action' = 'remove') and (ra.until is null or ra.until > now())
        union select coalesce(nullif(g.extra->>'headTitle', ''), 'Head, ' || g.name), 1 from group_members gm join groups g on g.id = gm.group_id where gm.church_id = c and gm.person_id = p.id and gm.is_leader and not ('family' = any (g.tags))
        union select coalesce(nullif(a->>'title', ''), 'Assistant, ' || g.name), 2 from groups g, jsonb_array_elements(coalesce(g.extra->'assistants', '[]'::jsonb)) a where g.church_id = c and a->>'personId' = p.id::text
        union select case when k.kind = 'connect' then (select cn from names) else 'Niche' end || ' Lead, ' || (k.data->>'name'), 3 from circle_members m join circles k on k.church_id = m.church_id and k.id = m.circle_id
         where m.church_id = c and m.person_id = p.id and m.status = 'active' and m.role = 'lead') x), '[]'::jsonb),
    'depts', coalesce((select jsonb_agg(distinct n) from (
        select g.name as n from group_members gm join groups g on g.id = gm.group_id where gm.church_id = c and gm.person_id = p.id and g.kind in ('department', 'unit') and not ('family' = any (g.tags))
        union select d.name from group_members gm join groups g on g.id = gm.group_id join groups d on d.id = g.parent_id where gm.church_id = c and gm.person_id = p.id and not ('family' = any (d.tags))) z), '[]'::jsonb),
    'connect', (select k.data->>'name' from circle_members m join circles k on k.church_id = m.church_id and k.id = m.circle_id where m.church_id = c and m.person_id = p.id and m.status = 'active' and k.kind = 'connect' limit 1),
    'niches', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', k.data->>'name', 'role', m.data->>'nicheRole')) order by k.data->>'name') from circle_members m join circles k on k.church_id = m.church_id and k.id = m.circle_id
                         where m.church_id = c and m.person_id = p.id and m.status = 'active' and k.kind = 'niche'), '[]'::jsonb),
    'skills', case when coalesce(p.prefs->>'inSkillSearch', 'true') <> 'false' or p.id = me then coalesce(p.extra->'skills', '[]'::jsonb) end,
    'phone', case when p.id = me or contacts or heads or shares_dept(c, me, p.id) or shares_connect(c, me, p.id)
                    or (coalesce((p.prefs->>'showNumber')::boolean, false) and is_key_person(c, p.id)) then p.phone end))
$$;
-- What someone can be found by. Skills only when they let people search them.
create or replace function dir_search_text(c uuid, p people) returns text
language sql stable security definer set search_path = public as $$
  select lower(concat_ws(' ', p.first_name, p.last_name, e->>'connect', (select string_agg(x, ' ') from jsonb_array_elements_text(e->'titles') x), (select string_agg(x, ' ') from jsonb_array_elements_text(e->'depts') x),
    (select string_agg(concat_ws(' ', x->>'name', x->>'role'), ' ') from jsonb_array_elements(e->'niches') x),
    case when coalesce(p.prefs->>'inSkillSearch', 'true') <> 'false' then (select string_agg(x, ' ') from jsonb_array_elements_text(coalesce(p.extra->'skills', '[]'::jsonb)) x) end))
  from (select dir_entry(c, p, null, false, false) as e) d
$$;

-- scope: key (everyone), dept (their department), connect (their group), niche (one niche, or theirs),
-- leaders and church (heads and leads, and whoever sees everyone already), search (everyone; q of 2 letters or more).
create or replace function people_directory(c uuid, p_scope text, p_q text default null, p_circle text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := my_person(c); everyone boolean; heads boolean; contacts boolean; words text[];
begin
  if me is null then raise exception 'Sign in to your church first'; end if;
  everyone := sees_all_people(c);
  heads := everyone or heads_anything(c);
  contacts := has_perm_wide(c, 'people.contacts');
  if p_scope in ('leaders', 'church') and not heads then raise exception 'Only heads and leaders can see this list'; end if;
  words := array(select w from regexp_split_to_table(lower(trim(coalesce(p_q, ''))), '\s+') w where w <> '');
  if p_scope = 'search' and length(array_to_string(words, '')) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x.j order by (x.j->>'rank')::int, x.j->>'firstName', x.j->>'lastName') from (
    select dir_entry(c, p, me, heads, contacts) as j from people p
     where p.church_id = c and not p.is_child and p.inactive is null and p.extra->'removed' is null
       and case p_scope
         when 'key' then is_key_person(c, p.id)
         when 'dept' then p.id = me or shares_dept(c, me, p.id)
         when 'connect' then p.id = me or shares_connect(c, me, p.id)
         when 'niche' then exists (select 1 from circle_members m join circles k on k.church_id = m.church_id and k.id = m.circle_id and k.kind = 'niche'
                                    where m.church_id = c and m.person_id = p.id and m.status = 'active'
                                      and (m.circle_id = p_circle or (p_circle is null and in_circle(c, m.circle_id))))
         when 'leaders' then dir_rank(c, p.id) <= 4
         when 'church' then true
         when 'search' then (select bool_and(dir_search_text(c, p) like '%' || w || '%') from unnest(words) w)
         else false end
     limit 600) x), '[]'::jsonb);
end $$;
grant execute on function people_directory(uuid, text, text, text) to authenticated;
revoke execute on function dir_entry(uuid, people, uuid, boolean, boolean) from public, anon, authenticated;
revoke execute on function dir_search_text(uuid, people) from public, anon, authenticated;

-- ---------- "Based on your address, join Obantoko Connect" ----------
-- For the admin (everyone with an area and no Connect group) and each Connect lead (those it suits): names and areas only.
create or replace function connect_suggestions(c uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare admin boolean := runs_connect(c);
begin
  if my_person(c) is null then raise exception 'Sign in to your church first'; end if;
  return coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('personId', p.id, 'name', p.first_name || ' ' || p.last_name, 'area', p.location, 'at', coalesce(p.confirmed_at::text, p.first_visit::text))) order by p.first_name)
    from people p
   where p.church_id = c and not p.is_child and p.inactive is null and p.extra->'removed' is null and nullif(trim(coalesce(p.location, '')), '') is not null
     and p.stage not in ('first_timer', 'returning')
     and not exists (select 1 from circle_members m join circles k on k.church_id = m.church_id and k.id = m.circle_id and k.kind = 'connect' where m.church_id = c and m.person_id = p.id)
     and (admin or exists (select 1 from circles k, jsonb_array_elements_text(coalesce(k.data->'areas', '[]'::jsonb)) a
                            where k.church_id = c and k.kind = 'connect' and leads_circle(c, k.id) and (lower(p.location) like '%' || lower(a) || '%' or lower(a) like '%' || lower(trim(p.location)) || '%')))), '[]'::jsonb);
end $$;
grant execute on function connect_suggestions(uuid) to authenticated;

-- Tell the API about the new functions straight away (otherwise: "Could not find the function public.people_directory")
notify pgrst, 'reload schema';
