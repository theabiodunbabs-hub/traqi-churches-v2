-- Round 12: equipment each department owns, budgets that refer to it, the head of department first on every member's
-- request, and the admin standing in wherever a head is missing. Fund request stages are now checked for every request.
-- Safe to run more than once. Run after round 11.

-- ---------- Who stands in when there is no head ----------
-- People holding a role now (approved, not ended, still in the church)
create or replace function church_role_people(c uuid, keys text[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct ra.person_id from role_assignments ra join roles r on r.id = ra.role_id join people p on p.id = ra.person_id
   where ra.church_id = c and r.key = any (keys) and (ra.pending is null or ra.pending->>'action' = 'remove') and (ra.until is null or ra.until > now())
     and p.inactive is null and p.extra->'removed' is null
$$;
create or replace function group_heads(c uuid, g uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select gm.person_id from group_members gm join people p on p.id = gm.person_id
   where gm.church_id = c and gm.group_id = g and gm.is_leader and p.inactive is null and p.extra->'removed' is null
$$;
create or replace function parent_group(c uuid, g uuid) returns uuid
language sql stable security definer set search_path = public as $$ select parent_id from groups where church_id = c and id = g $$;
-- Heads their unit or department, or the department their unit belongs to
create or replace function is_head_of(c uuid, g uuid, who uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(who is not null and g is not null and (who in (select group_heads(c, g)) or who in (select group_heads(c, parent_group(c, g)))), false)
$$;
create or replace function group_has_head(c uuid, g uuid, besides uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_heads(c, g) x where x is distinct from besides) or exists (select 1 from group_heads(c, parent_group(c, g)) x where x is distinct from besides)
$$;
-- Who a request goes to: the unit's head, else the parent department's head, else the admins, else the Lead Pastor, else a pastor.
-- Never the person who raised it.
create or replace function head_for(c uuid, g uuid, by_person uuid) returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare out uuid[];
begin
  if g is not null then
    select array_agg(x) into out from group_heads(c, g) x where x is distinct from by_person; if out is not null then return out; end if;
    select array_agg(x) into out from group_heads(c, parent_group(c, g)) x where x is distinct from by_person; if out is not null then return out; end if;
  end if;
  select array_agg(x) into out from church_role_people(c, array['admin']) x where x is distinct from by_person; if out is not null then return out; end if;
  select array_agg(x) into out from church_role_people(c, array['lead']) x where x is distinct from by_person; if out is not null then return out; end if;
  select array_agg(x) into out from church_role_people(c, array['pastor']) x where x is distinct from by_person;
  return coalesce(out, '{}');
end $$;
-- May the signed-in person act as the head here? Heads of the unit or its department; when there is none, whoever it falls to
-- or whoever they delegated it to.
create or replace function acts_as_head(c uuid, g uuid, by_person uuid, delegated uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_person(c) is not null and my_person(c) is distinct from by_person
    and (is_head_of(c, g, my_person(c)) or my_person(c) = any (head_for(c, g, by_person)) or (my_person(c) is not distinct from delegated and not group_has_head(c, g, by_person))), false)
$$;
create or replace function in_group(c uuid, g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members gm join groups x on x.id = gm.group_id
                  where gm.church_id = c and gm.person_id = my_person(c) and (x.id = g or x.parent_id = g or x.id = parent_group(c, g)))
$$;
-- A stored id as a uuid (null when it isn't one)
create or replace function as_uuid(t text) returns uuid language sql immutable as $$
  select case when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

-- ---------- Equipment ----------
create table if not exists equipment (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  group_id uuid not null,
  status text not null default 'pending',
  by_id uuid,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table equipment enable row level security;
create index if not exists equipment_group on equipment (church_id, group_id);
alter table equipment drop constraint if exists equipment_status_check;
alter table equipment add constraint equipment_status_check check (status in ('pending', 'returned', 'rejected', 'approved', 'retired'));

drop policy if exists "read equipment" on equipment;
create policy "read equipment" on equipment for select using (is_church_member(church_id) and (by_id = my_person(church_id) or in_group(church_id, group_id)
  or finance_staff(church_id) or acts_as_head(church_id, group_id, null, as_uuid(data->>'delegatedToId')) or as_uuid(data->>'delegatedToId') = my_person(church_id)));
drop policy if exists "add equipment" on equipment;
create policy "add equipment" on equipment for insert with check (by_id = my_person(church_id)
  and (in_group(church_id, group_id) or is_head_of(church_id, group_id, my_person(church_id)) or is_pastor(church_id) or my_person(church_id) in (select church_role_people(church_id, array['admin']))));
drop policy if exists "change equipment" on equipment;
create policy "change equipment" on equipment for update using (by_id = my_person(church_id) or in_group(church_id, group_id)
  or acts_as_head(church_id, group_id, null, as_uuid(data->>'delegatedToId')) or as_uuid(data->>'delegatedToId') = my_person(church_id) or is_pastor(church_id));
-- (No delete policy: equipment is retired, not deleted.)

create or replace function equipment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); head boolean; decider boolean; same jsonb;
        loose text[] := array['pending', 'history', 'updatedAt'];
begin
  if auth.uid() is null then return new; end if;
  if me is null then raise exception 'Sign in to your church first'; end if;
  if length(trim(coalesce(new.data->>'name', ''))) < 2 then raise exception 'Give the item a name'; end if;
  if new.status is distinct from new.data->>'status' or new.group_id is distinct from as_uuid(new.data->>'groupId') then raise exception 'That item doesn''t match its record'; end if;

  if tg_op = 'INSERT' then
    if not exists (select 1 from groups where church_id = c and id = new.group_id) then raise exception 'Choose the department'; end if;
    head := is_head_of(c, new.group_id, me);
    if head and new.status = 'approved' then
      new.data := new.data || jsonb_build_object('approvedById', me, 'approvedAt', now());
    elsif new.status <> 'pending' then
      raise exception 'The head of department approves new equipment';
    end if;
    if new.data ? 'pending' and new.data->'pending' <> 'null'::jsonb then raise exception 'A new item has nothing waiting to change'; end if;
    new.data := (new.data - 'delegatedToId') || jsonb_build_object('byId', me);
    return new;
  end if;

  if new.group_id <> old.group_id then raise exception 'Equipment stays with its department'; end if;
  new.by_id := old.by_id; new.id := old.id;
  if new.data->>'byId' is distinct from old.data->>'byId' then raise exception 'Who added an item can''t change'; end if;
  if jsonb_array_length(coalesce(new.data->'history', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'history', '[]'::jsonb)) then raise exception 'The history can''t be shortened'; end if;

  -- Heads of the unit or department act on anything; whoever stands in for a missing head acts on other people's items and changes
  head := is_head_of(c, old.group_id, me);
  decider := head or acts_as_head(c, old.group_id, coalesce(as_uuid(old.data->'pending'->>'byId'), old.by_id), as_uuid(old.data->>'delegatedToId'));
  if not head and me = old.by_id and old.status in ('pending', 'returned', 'rejected') then decider := false; end if;
  if not head and me = as_uuid(old.data->'pending'->>'byId') then decider := false; end if;

  if new.data->>'delegatedToId' is distinct from old.data->>'delegatedToId'
     and not coalesce(not group_has_head(c, old.group_id) and me = any (head_for(c, old.group_id, old.by_id)), false) then
    raise exception 'Only whoever is standing in for the head can pass it on';
  end if;

  if decider then
    if new.status <> old.status and not (
         (old.status = 'pending' and new.status in ('approved', 'returned', 'rejected'))
      or (old.status in ('returned', 'rejected') and new.status in ('approved', 'pending'))
      or (old.status = 'approved' and new.status = 'retired') or (old.status = 'retired' and new.status = 'approved')) then
      raise exception 'That isn''t the next step for this item';
    end if;
    if new.status = 'approved' and old.status <> 'approved' then new.data := new.data || jsonb_build_object('approvedById', me, 'approvedAt', now()); end if;
    return new;
  end if;

  if me = old.by_id and old.status in ('pending', 'returned') then
    if new.status <> 'pending' then raise exception 'The head of department approves new equipment'; end if;
    return new;
  end if;
  -- Anyone in the department may suggest a change to a listed item; the old version stays until the head confirms
  if old.status = 'approved' and new.status = 'approved' and (in_group(c, old.group_id) or me = old.by_id) then
    same := (new.data - loose) - 'delegatedToId';
    if same is distinct from ((old.data - loose) - 'delegatedToId') then raise exception 'Changes wait for the head of department to confirm'; end if;
    if new.data->'pending' is distinct from old.data->'pending' then
      if old.data->'pending'->>'byId' is not null and old.data->'pending'->>'byId' <> me::text then raise exception 'Someone else''s change is already waiting'; end if;
      if new.data->'pending' is not null and new.data->'pending' <> 'null'::jsonb and new.data->'pending'->>'byId' is distinct from me::text then raise exception 'Suggest changes in your own name'; end if;
    end if;
    return new;
  end if;
  raise exception 'Only the head of department can change this';
end $$;
drop trigger if exists equipment_guard on equipment;
create trigger equipment_guard before insert or update on equipment for each row execute function equipment_guard();

-- Everything that happens to equipment is in the activity log, whatever saved it
create or replace function equipment_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare what text; nm text := new.data->>'name';
begin
  what := case when tg_op = 'INSERT' then 'added the item ' || nm
    when new.status <> old.status then case new.status when 'approved' then 'approved the item ' when 'returned' then 'sent back the item ' when 'rejected' then 'rejected the item ' when 'retired' then 'retired the item ' else 'sent again the item ' end || nm
    when new.data->'pending' is distinct from old.data->'pending' then case when coalesce(new.data->'pending', 'null'::jsonb) = 'null'::jsonb then 'settled a change to the item ' else 'suggested a change to the item ' end || nm
    when new.data is distinct from old.data then 'changed the item ' || nm end;
  if what is not null then insert into activity_log (church_id, actor_id, action) values (new.church_id, my_person(new.church_id), what || ' (' || coalesce((select name from groups where id = new.group_id), 'department') || ')'); end if;
  return null;
end $$;
drop trigger if exists equipment_log on equipment;
create trigger equipment_log after insert or update on equipment for each row execute function equipment_log();

-- ---------- Fund requests: every stage is checked ----------
create or replace function fund_first_stage(c uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when coalesce((select (profile->'finance'->>'route')::int from churches where id = c), 2) = 1 then 'pastor' else 'finance' end
$$;
-- Where a request starts: a member's request for a department goes to its head; an event's to its committee; else the church's route
create or replace function fund_start(c uuid, by_person uuid, g uuid, ev text) returns text
language sql stable security definer set search_path = public as $$
  select case when g is not null and not is_head_of(c, g, by_person) then 'department' when ev is not null then 'committee' else fund_first_stage(c) end
$$;
create or replace function fund_total(c uuid, d jsonb) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unit')::numeric, 0)) from jsonb_array_elements(coalesce(d->'lines', '[]'::jsonb)) l), 0)
       + coalesce((select sum(coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unit')::numeric, 0)) from fund_requests k, jsonb_array_elements(coalesce(k.data->'lines', '[]'::jsonb)) l
                    where k.church_id = c and coalesce(d->'childIds', '[]'::jsonb) ? k.id), 0)
$$;
-- The committee's reviewers for an event; when it has none (besides whoever raised the request), the admins, then the Lead Pastor
create or replace function committee_reviewers(c uuid, ev text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from events e join people p on p.church_id = e.church_id and p.inactive is null and p.extra->'removed' is null
   where e.church_id = c and e.id = ev and (p.id::text in (e.data->'committee'->>'headId', e.data->'committee'->>'assistantId', e.data->'committee'->>'financeLeadId')
     or exists (select 1 from jsonb_array_elements(coalesce(e.data->'committee'->'members', '[]'::jsonb)) m where m->>'personId' = p.id::text and coalesce(m->'perms', '[]'::jsonb) ? 'budget'))
$$;
create or replace function committee_for(c uuid, ev text, by_person uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce((select array_agg(x) from committee_reviewers(c, ev) x where x is distinct from by_person), head_for(c, null, by_person))
$$;
create or replace function acts_for_committee(c uuid, ev text, by_person uuid, delegated uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_person(c) is not null and my_person(c) is distinct from by_person and (my_person(c) = any (committee_for(c, ev, by_person))
    or (my_person(c) is not distinct from delegated and not exists (select 1 from committee_reviewers(c, ev) x where x is distinct from by_person))), false)
$$;
-- Finance reviewers (the Lead Pastor counts). If nobody but the requester is left: the admins and pastors.
create or replace function fund_finance(c uuid, by_person uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  with r as (
    select distinct ra.person_id as id, bool_or('finance.approve' = any (ro.permissions) or ro.key = 'lead') as lead
      from role_assignments ra join roles ro on ro.id = ra.role_id join people p on p.id = ra.person_id and p.inactive is null and p.extra->'removed' is null
     where ra.church_id = c and ('finance.review' = any (ro.permissions) or ro.key = 'lead') and (ra.pending is null or ra.pending->>'action' = 'remove') and (ra.until is null or ra.until > now())
     group by 1),
  ids as (select coalesce(nullif(profile->'finance'->'reviewerIds', 'null'::jsonb), '[]'::jsonb) as l from churches where id = c)
  select coalesce((select array_agg(r.id) from r, ids where r.id is distinct from by_person and (r.lead or jsonb_array_length(ids.l) = 0 or ids.l ? r.id::text)),
                  (select array_agg(x) from church_role_people(c, array['admin', 'pastor']) x where x is distinct from by_person), array[by_person])
$$;
-- Who approves at the pastor's stage: the Lead Pastor on event budgets, the pastorate on the rest. If nobody but the requester is left:
-- the other pastors, then the admins, then the requester.
create or replace function fund_pastors(c uuid, ev text, by_person uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce((select array_agg(x) from church_role_people(c, case when ev is null then array['lead', 'pastor'] else array['lead'] end) x where x is distinct from by_person),
                  (select array_agg(x) from church_role_people(c, array['lead', 'pastor']) x where x is distinct from by_person),
                  (select array_agg(x) from church_role_people(c, array['admin']) x where x is distinct from by_person), array[by_person])
$$;

create or replace function fund_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); o text; n text := new.stage; g uuid := new.group_id; ev text := nullif(new.data->>'eventId', '');
        first text := fund_first_stage(c); want text; by_p uuid; deleg uuid; k text; oldh jsonb; newh jsonb; small boolean;
        content text[] := array['title', 'purpose', 'category', 'groupId', 'lines', 'neededBy', 'timeline', 'refund', 'childIds', 'equipmentIds', 'equipment', 'equipmentPurpose', 'byId', 'at'];
begin
  if auth.uid() is null then return new; end if;
  if me is null then raise exception 'Sign in to your church first'; end if;
  -- The columns the privacy rules read always match the request itself
  if n is distinct from new.data->>'stage' or g is distinct from as_uuid(new.data->>'groupId') or new.by_id is distinct from as_uuid(new.data->>'byId') then raise exception 'That request doesn''t match its record'; end if;

  if tg_op = 'INSERT' then
    if new.by_id is distinct from me then raise exception 'Raise requests in your own name'; end if;
    if jsonb_array_length(coalesce(new.data->'payments', '[]'::jsonb)) > 0 or coalesce(new.data->'report', 'null'::jsonb) <> 'null'::jsonb or coalesce(new.data->>'parentId', '') <> '' then raise exception 'A new request has no payments or report yet'; end if;
    new.data := new.data - 'delegatedToId';
    if jsonb_array_length(coalesce(new.data->'childIds', '[]'::jsonb)) > 0 then
      -- The committee combining budgets it has reviewed into one request
      if ev is null or me not in (select committee_reviewers(c, ev)) then raise exception 'Only the event committee''s reviewers can combine budgets'; end if;
      if exists (select 1 from jsonb_array_elements_text(new.data->'childIds') x where not exists (select 1 from fund_requests f where f.church_id = c and f.id = x and f.stage = 'committee' and f.by_id is distinct from me
                   and f.data->>'eventId' = ev and coalesce(f.data->>'parentId', new.id) = new.id)) then raise exception 'Combine budgets that are with the committee'; end if;
      if jsonb_array_length(coalesce(new.data->'lines', '[]'::jsonb)) > 0 then raise exception 'A combined budget has no lines of its own'; end if;
      want := first;
    else
      want := fund_start(c, me, g, ev);
    end if;
    if n <> want then raise exception 'This request goes to % first', case want when 'department' then 'the head of department' when 'committee' then 'the event committee' when 'pastor' then 'the pastor' else 'church finance' end; end if;
    perform fund_check_equipment(c, g, new.data);
    return new;
  end if;

  o := old.stage; by_p := old.by_id; deleg := as_uuid(old.data->>'delegatedToId');
  new.by_id := old.by_id; new.id := old.id;
  -- What was said stays said
  oldh := coalesce(old.data->'history', '[]'::jsonb); newh := coalesce(new.data->'history', '[]'::jsonb);
  if jsonb_array_length(newh) < jsonb_array_length(oldh)
     or coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(newh) with ordinality t(x, i) where i <= jsonb_array_length(oldh)), '[]'::jsonb) <> oldh then raise exception 'The history of a request can''t be changed'; end if;
  -- What was asked for changes only when it has been sent back, by whoever raised it
  foreach k in array content loop
    if new.data->k is distinct from old.data->k and not coalesce(me = by_p and o = 'returned' and k not in ('byId', 'at', 'childIds'), false) then raise exception 'A request can only be changed after it''s sent back, by the person who raised it'; end if;
  end loop;
  if nullif(new.data->>'eventId', '') is distinct from nullif(old.data->>'eventId', '')
     and not coalesce((o = 'department' and n = 'committee' and nullif(old.data->>'eventId', '') is null) or (me = by_p and o = 'returned'), false) then raise exception 'The event is chosen by the head of department'; end if;
  if new.data->'payments' is distinct from old.data->'payments' then
    if not (n in ('paid', 'closed') and (o in ('approved', 'paid') or o = 'finance') and (has_perm(c, 'finance.review') or is_lead(c))) then raise exception 'Only finance records payments'; end if;
    if coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(coalesce(new.data->'payments', '[]'::jsonb)) with ordinality t(x, i) where i <= jsonb_array_length(coalesce(old.data->'payments', '[]'::jsonb))), '[]'::jsonb)
       <> coalesce(old.data->'payments', '[]'::jsonb) then raise exception 'Payments already recorded can''t be changed'; end if;
  end if;
  if new.data->'report' is distinct from old.data->'report'
     and not coalesce((me = by_p and o = 'paid' and n = 'paid' and coalesce(new.data->'report'->>'reviewedAt', '') = '' and coalesce(old.data->'report'->>'reviewedAt', '') = '')
              or (n in ('paid', 'closed') and has_perm(c, 'finance.review')) or (n = 'closed' and is_lead(c)), false) then raise exception 'The report comes from whoever raised it, and finance checks it'; end if;
  if coalesce(new.data->>'parentId', '') <> coalesce(old.data->>'parentId', '')
     and not coalesce(o = 'committee' and n = 'committee' and coalesce(old.data->>'parentId', '') = '' and me in (select committee_reviewers(c, ev)), false) then raise exception 'Only the event committee combines budgets'; end if;
  if new.data->>'delegatedToId' is distinct from old.data->>'delegatedToId' and n = o
     and not coalesce((o = 'department' and not group_has_head(c, old.group_id, by_p) and me = any (head_for(c, old.group_id, by_p)))
           or (o = 'committee' and not exists (select 1 from committee_reviewers(c, ev) x where x is distinct from by_p) and me = any (committee_for(c, ev, by_p))), false) then
    raise exception 'Only whoever is standing in for the head can pass it on';
  end if;
  if o = n then return new; end if;

  -- Moving on
  new.data := new.data - 'delegatedToId';
  if coalesce(old.data->>'parentId', '') <> '' then raise exception 'This is part of a combined budget'; end if;
  if o = 'returned' then
    if me is distinct from by_p then raise exception 'Only the person who raised it can send it again'; end if;
    want := case when old.data->>'returnedFrom' = 'department' or new.group_id is distinct from old.group_id then fund_start(c, by_p, g, ev)
                 when ev is not null then 'committee' else first end;
    if n <> want then raise exception 'This request goes back to % first', case want when 'department' then 'the head of department' when 'committee' then 'the event committee' when 'pastor' then 'the pastor' else 'church finance' end; end if;
    perform fund_check_equipment(c, g, new.data);
    return new;
  end if;
  if o = 'department' then
    if not acts_as_head(c, old.group_id, by_p, deleg) then raise exception 'Only the head of department can move this request on'; end if;
    if n in ('returned', 'declined') then return new; end if;
    if n = 'committee' and ev is not null and exists (select 1 from events where church_id = c and id = ev) then return new; end if;
    if n = first and ev is null then return new; end if;
    raise exception 'Send it to church finance, the event committee, or back';
  elsif o = 'committee' then
    if not (acts_for_committee(c, ev, by_p, deleg) or (is_pastor(c) and me is distinct from by_p)) then raise exception 'Only the event committee''s head, assistant or Finance Lead can move this request on'; end if;
    if n in (first, 'returned') then return new; end if;
    raise exception 'The committee sends it to church finance, or back';
  elsif o = 'finance' then
    if not coalesce(me = any (fund_finance(c, by_p)), false) then raise exception 'Only finance can move this request on'; end if;
    small := coalesce((select (profile->'finance'->>'route')::int from churches where id = c), 2) = 3
             and fund_total(c, old.data) <= coalesce((select (profile->'finance'->>'limit')::numeric from churches where id = c), 0);
    if n in ('pastor', 'returned') or (n = 'committee' and ev is not null) then return new; end if;
    if small and (n = 'approved' or (n in ('paid', 'closed') and coalesce((old.data->>'refund')::boolean, false))) then return new; end if;
    raise exception 'The pastor approves this request';
  elsif o = 'pastor' then
    if not coalesce(me = any (fund_pastors(c, ev, by_p)), false) then
      raise exception '%', case when ev is not null then 'Only the Lead Pastor can give the final approval on an event budget' else 'Only a pastor can approve this request' end;
    end if;
    if n in ('approved', 'returned', 'declined') or (n = 'committee' and ev is not null) then return new; end if;
    raise exception 'Approve it, send it back or decline it';
  elsif o = 'approved' then
    if n in ('paid', 'closed') and (has_perm(c, 'finance.review') or is_lead(c)) and jsonb_array_length(coalesce(new.data->'payments', '[]'::jsonb)) > jsonb_array_length(coalesce(old.data->'payments', '[]'::jsonb)) then return new; end if;
    raise exception 'Finance records the payment next';
  elsif o = 'paid' then
    if n = 'closed' and (has_perm(c, 'finance.review') or is_lead(c)) then return new; end if;
    raise exception 'Finance closes it once the report is checked';
  end if;
  raise exception 'This request is finished';
end $$;

-- Only listed equipment of that department can be on a budget, and what's copied is what the record says
create or replace function fund_check_equipment(c uuid, g uuid, d jsonb) returns void
language plpgsql stable security definer set search_path = public as $$
declare x text; e equipment;
begin
  if jsonb_array_length(coalesce(d->'equipmentIds', '[]'::jsonb)) = 0 then return; end if;
  if g is null then raise exception 'Choose the department the equipment belongs to'; end if;
  for x in select jsonb_array_elements_text(d->'equipmentIds') loop
    select * into e from equipment q where q.church_id = c and q.id = x and (q.group_id = g or parent_group(c, q.group_id) = g or q.group_id = parent_group(c, g));
    if e.id is null or e.status <> 'approved' then raise exception 'Only equipment the head has approved can be on a budget'; end if;
    if not exists (select 1 from jsonb_array_elements(coalesce(d->'equipment', '[]'::jsonb)) s where s->>'id' = x and s->>'name' = e.data->>'name') then raise exception 'The equipment on this budget is out of date. Choose it again.'; end if;
  end loop;
end $$;
revoke execute on function fund_check_equipment(uuid, uuid, jsonb) from public, anon, authenticated;

drop trigger if exists fund_event_guard on fund_requests;
drop function if exists fund_event_guard();
drop trigger if exists fund_guard on fund_requests;
create trigger fund_guard before insert or update on fund_requests for each row execute function fund_guard();

drop policy if exists "ask for funds" on fund_requests;
create policy "ask for funds" on fund_requests for insert with check (is_church_member(church_id) and by_id = my_person(church_id));
drop policy if exists "read funds" on fund_requests;
create policy "read funds" on fund_requests for select using (
  by_id = my_person(church_id) or finance_staff(church_id)
  -- Whoever has handled it can still follow it (the history can't be forged)
  or data->'history' @> jsonb_build_array(jsonb_build_object('byId', my_person(church_id)::text))
  or (group_id is not null and (is_head_of(church_id, group_id, my_person(church_id)) or acts_as_head(church_id, group_id, by_id, as_uuid(data->>'delegatedToId'))))
  or (data->>'eventId' is not null and (committee_can(church_id, data->>'eventId', 'budget') or acts_for_committee(church_id, data->>'eventId', by_id, as_uuid(data->>'delegatedToId')))));
drop policy if exists "move funds" on fund_requests;
create policy "move funds" on fund_requests for update using (
  by_id = my_person(church_id) or finance_staff(church_id)
  or (group_id is not null and stage = 'department' and acts_as_head(church_id, group_id, by_id, as_uuid(data->>'delegatedToId')))
  or (data->>'eventId' is not null and (committee_can(church_id, data->>'eventId', 'budget') or acts_for_committee(church_id, data->>'eventId', by_id, as_uuid(data->>'delegatedToId')))))
  with check (is_church_member(church_id));

-- ---------- Other flows a missing head left waiting ----------
-- Joining a department: with no head, the admin too (pastors already could)
create or replace function decides_placement(c uuid, g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_pastor(c) or is_head_of(c, g, my_person(c))
    or (not group_has_head(c, g) and my_person(c) in (select church_role_people(c, array['admin'])))
$$;
-- Welfare: a department or the Welfare team with no head. The admin minutes it, never their own.
create or replace function welfare_has_head(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from groups g, lateral group_heads(c, g.id) h where g.church_id = c and 'welfare' = any (g.tags))
$$;
create or replace function welfare_staff(c uuid, w welfare_requests) returns boolean
language sql stable security definer set search_path = public as $$
  select is_lead(c)
      or (is_pastor(c) and not ('lead' = any (w.route)))
      or (is_welfare_head(c) and 'welfare' = any (w.route))
      or (not w.private and 'dept' = any (w.route) and leads_group(c, w.dept_group_id))
      or (w.assignee_id is not null and w.assignee_id = my_person(c))
      or (my_person(c) in (select church_role_people(c, array['admin'])) and my_person(c) is distinct from w.person_id and my_person(c) is distinct from w.raised_by
          and ((not w.private and 'dept' = any (w.route) and w.dept_group_id is not null and not group_has_head(c, as_uuid(w.dept_group_id)))
            or ('welfare' = any (w.route) and w.stage <> 'dept' and not welfare_has_head(c))))
$$;
-- Follow-up with no head and no follow-up lead: the admin assigns
create or replace function followup_has_head(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from groups g, lateral group_heads(c, g.id) h where g.church_id = c and 'followup' = any (g.tags)) or exists (select 1 from church_role_people(c, array['followup']))
$$;
create or replace function sees_cases(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_pastor(c) or has_perm(c, 'followup.assign')
      or heads_tag(c, array['followup', 'membership', 'outreach'], true)
      or my_person(c) in (select follow_team(c))
      or (not followup_has_head(c) and my_person(c) in (select church_role_people(c, array['admin'])))
$$;
drop policy if exists "manage cases" on followup_cases;
create policy "manage cases" on followup_cases for all using (
  has_perm(church_id, 'followup.assign') or heads_tag(church_id, array['followup'], true)
  or assignee_id = my_person(church_id) or my_person(church_id) = any (coalesce(helper_ids, '{}'))
  or (is_pastor(church_id) and created_at < now() - interval '48 hours')
  or (not followup_has_head(church_id) and my_person(church_id) in (select church_role_people(church_id, array['admin']))));

-- Roles and heads looked up here are only for these rules, not for browsing
revoke execute on function church_role_people(uuid, text[]) from public, anon;
revoke execute on function head_for(uuid, uuid, uuid) from public, anon;
grant execute on function church_role_people(uuid, text[]) to authenticated;
grant execute on function head_for(uuid, uuid, uuid) to authenticated;
