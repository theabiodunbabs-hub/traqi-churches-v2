-- Round 13: Resources (budgets and equipment), borrowing, stock-taking, testimonies, children and family,
-- the drifting-away warning and the weekly pastor's brief. Also closes the branch privacy gap.
-- Safe to run more than once. Run after round 12.

-- =====================================================================================================
-- 1. Security fix-up
-- =====================================================================================================

-- Permissions held church-wide or for departments (not limited to branches or regions)
create or replace function has_perm_wide(c uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from role_assignments ra join roles r on r.id = ra.role_id
     where ra.church_id = c and ra.person_id = my_person(c) and coalesce(ra.scope_type, 'church') not in ('branch', 'region')
       and (perm = any (r.permissions) or r.key = 'lead')
       and (ra.pending is null or ra.pending->>'action' = 'remove') and (ra.until is null or ra.until > now())
  ) or assistant_has(c, perm)
$$;
-- The branches a branch pastor or regional overseer looks after
create or replace function my_branches(c uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct b), '{}') from (
    select ra.scope_ref as b from role_assignments ra
     where ra.church_id = c and ra.person_id = my_person(c) and ra.scope_type = 'branch'
       and (ra.pending is null or ra.pending->>'action' = 'remove') and (ra.until is null or ra.until > now())
    union
    select x->>'id' from role_assignments ra join churches ch on ch.id = ra.church_id, jsonb_array_elements(coalesce(ch.profile->'branches', '[]'::jsonb)) x
     where ra.church_id = c and ra.person_id = my_person(c) and ra.scope_type = 'region' and x->>'regionId' = ra.scope_ref
       and (ra.pending is null or ra.pending->>'action' = 'remove') and (ra.until is null or ra.until > now())
  ) t where b is not null
$$;
create or replace function is_church_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(my_person(c) in (select church_role_people(c, array['admin'])), false) $$;

-- Family links (used by the people rule below)
create table if not exists relationships (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  a_id uuid not null,
  b_id uuid not null,
  kind text not null,
  status text not null default 'pending',
  by_id uuid,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table relationships enable row level security;
create index if not exists relationships_a on relationships (church_id, a_id);
create index if not exists relationships_b on relationships (church_id, b_id);
alter table relationships drop constraint if exists relationships_kind_check;
alter table relationships add constraint relationships_kind_check check (kind in ('spouse', 'parent', 'guardian', 'sibling'));
alter table relationships drop constraint if exists relationships_status_check;
alter table relationships add constraint relationships_status_check check (status in ('pending', 'confirmed'));

-- Is this person my child (or a child I'm guardian of, or a child in my home where I'm a parent)?
create or replace function parent_of(c uuid, child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_person(c) is not null and (
    exists (select 1 from relationships r where r.church_id = c and r.status = 'confirmed' and r.kind in ('parent', 'guardian') and r.a_id = my_person(c) and r.b_id = child)
    or exists (select 1 from people me join people k on k.church_id = me.church_id and k.household_id = me.household_id
                where me.church_id = c and me.id = my_person(c) and me.household_id is not null and k.id = child and k.is_child and coalesce(me.household_role, 'head') in ('head', 'spouse') and not me.is_child)), false)
$$;
-- My family: anyone I'm linked to, or who shares my home
create or replace function sees_family(c uuid, who uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_person(c) is not null and (
    exists (select 1 from relationships r where r.church_id = c and ((r.a_id = my_person(c) and r.b_id = who) or (r.b_id = my_person(c) and r.a_id = who)))
    or exists (select 1 from people me, people x where me.church_id = c and me.id = my_person(c) and x.church_id = c and x.id = who and me.household_id is not null and x.household_id = me.household_id)), false)
$$;
-- Children's Church: its heads and assistants, its members (teachers and the check-in team), and whoever oversees it
create or replace function children_team(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select heads_tag(c, array['children'], true)
      or exists (select 1 from group_members gm join groups g on g.id = gm.group_id
                  where gm.church_id = c and gm.person_id = my_person(c) and ('children' = any (g.tags) or exists (select 1 from groups p where p.id = g.parent_id and 'children' = any (p.tags))))
$$;
-- Oversees Children's Church: the overseeing pastor, or the heads of the department that supervises it (often Family Life)
create or replace function oversees_children(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from groups g where g.church_id = c and 'children' = any (g.tags)
                  and (g.overseer_id = my_person(c) or (g.supervisor_id is not null and my_person(c) in (select group_heads(c, g.supervisor_id)))))
$$;

-- People: branch pastors and regional overseers see their own branches only. Children are seen by their family,
-- Children's Church, Family Life, the pastorate and the admin; not by every worker.
drop policy if exists "see people" on people;
create policy "see people" on people for select using (is_church_member(church_id) and (
  user_id = auth.uid()
  or (not is_child and (has_perm_wide(church_id, 'people.view') or has_perm_wide(church_id, 'followup.log')))
  or (is_child and (has_perm_wide(church_id, 'people.view') or children_team(church_id) or heads_tag(church_id, array['family'], true)))
  or (branch_id is not null and branch_id = any (my_branches(church_id)))
  or sees_family(church_id, id)));

-- Households: staff and the family itself. Changed by people.edit staff and Family Life (members use add_family_member).
drop policy if exists "see households" on households;
drop policy if exists "read households" on households;
create policy "read households" on households for select using (is_church_member(church_id) and (
  has_perm_wide(church_id, 'people.view') or has_perm_wide(church_id, 'followup.log') or heads_tag(church_id, array['family', 'children'], true)
  or id = (select household_id from people where church_id = households.church_id and user_id = auth.uid() limit 1)));
drop policy if exists "manage households" on households;
create policy "manage households" on households for all using (has_perm(church_id, 'people.edit') or heads_tag(church_id, array['family'], true))
  with check (has_perm(church_id, 'people.edit') or heads_tag(church_id, array['family'], true));

alter table people drop constraint if exists people_household_role_check;
alter table people add constraint people_household_role_check check (household_role is null or household_role in ('head', 'spouse', 'child', 'dependant', 'other'));

-- =====================================================================================================
-- 2. Budgets
-- =====================================================================================================

-- Totals go all the way down: event → departments → workers
create or replace function fund_total(c uuid, d jsonb) returns numeric
language sql stable security definer set search_path = public as $$
  with recursive kids(id, data, depth) as (
    select k.id, k.data, 1 from fund_requests k where k.church_id = c and coalesce(d->'childIds', '[]'::jsonb) ? k.id
    union all
    select k.id, k.data, kids.depth + 1 from kids join fund_requests k on k.church_id = c and coalesce(kids.data->'childIds', '[]'::jsonb) ? k.id where kids.depth < 5
  )
  select coalesce((select sum(coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unit')::numeric, 0)) from jsonb_array_elements(coalesce(d->'lines', '[]'::jsonb)) l), 0)
       + coalesce((select sum(coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unit')::numeric, 0)) from kids, jsonb_array_elements(coalesce(kids.data->'lines', '[]'::jsonb)) l), 0)
$$;

-- The pastor's stage: the pastor in charge of finance (with the Lead Pastor) on everything but event budgets
create or replace function fund_pastors(c uuid, ev text, by_person uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  with pid as (select as_uuid(profile->'finance'->>'pastorId') p from churches where id = c)
  select coalesce(
    (select array_agg(x) from (select p as x from pid where ev is null and p in (select church_role_people(c, array['lead', 'pastor'])) union select church_role_people(c, array['lead']) from pid where ev is null and p is not null) t where x is distinct from by_person),
    (select array_agg(x) from church_role_people(c, case when ev is null then array['lead', 'pastor'] else array['lead'] end) x where x is distinct from by_person),
    (select array_agg(x) from church_role_people(c, array['lead', 'pastor']) x where x is distinct from by_person),
    (select array_agg(x) from church_role_people(c, array['admin']) x where x is distinct from by_person), array[by_person])
$$;
create or replace function fund_lead_limit(c uuid) returns numeric
language sql stable security definer set search_path = public as $$ select nullif(profile->'finance'->>'leadLimit', '')::numeric from churches where id = c $$;
-- A worker's budget (raised by someone who isn't its head): sent back to the head, not the worker
create or replace function fund_from_worker(c uuid, g uuid, by_person uuid, d jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select g is not null and not is_head_of(c, g, by_person) and coalesce(d->>'combinedBy', '') <> 'committee'
$$;

create or replace function fund_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); o text; n text := new.stage; g uuid := new.group_id; ev text := nullif(new.data->>'eventId', '');
        first text := fund_first_stage(c); want text; by_p uuid; deleg uuid; k text; oldh jsonb; newh jsonb; small boolean; head_edit boolean; lim numeric;
        content text[] := array['title', 'purpose', 'category', 'groupId', 'lines', 'neededBy', 'timeline', 'refund', 'childIds', 'equipmentIds', 'equipment', 'equipmentPurpose', 'byId', 'at', 'quotes', 'vendor', 'purposeKind'];
begin
  if auth.uid() is null then return new; end if;
  if me is null then raise exception 'Sign in to your church first'; end if;
  -- The columns the privacy rules read always match the request itself
  if n is distinct from new.data->>'stage' or g is distinct from as_uuid(new.data->>'groupId') or new.by_id is distinct from as_uuid(new.data->>'byId') then raise exception 'That request doesn''t match its record'; end if;

  if tg_op = 'INSERT' then
    if new.by_id is distinct from me then raise exception 'Raise requests in your own name'; end if;
    if jsonb_array_length(coalesce(new.data->'payments', '[]'::jsonb)) > 0 or coalesce(new.data->'report', 'null'::jsonb) <> 'null'::jsonb or coalesce(new.data->>'parentId', '') <> '' then raise exception 'A new request has no payments or report yet'; end if;
    new.data := new.data - 'delegatedToId' - 'committeeOk' - 'pastorOk' - 'flagsOk';
    -- Only a head (or the committee) labels a budget urgent
    if not is_head_of(c, g, me) and coalesce(new.data->>'combinedBy', '') <> 'committee' then new.data := new.data - 'priority' - 'urgentWhy'; end if;
    if jsonb_array_length(coalesce(new.data->'childIds', '[]'::jsonb)) > 0 then
      if new.data->>'combinedBy' = 'head' then
        -- A head combining workers' budgets into one department budget
        if g is null then raise exception 'Choose the department'; end if;
        if exists (select 1 from jsonb_array_elements_text(new.data->'childIds') x where not exists (select 1 from fund_requests f where f.church_id = c and f.id = x and f.stage = 'department'
                     and f.by_id is distinct from me and acts_as_head(c, f.group_id, f.by_id, as_uuid(f.data->>'delegatedToId'))
                     and (f.group_id = g or parent_group(c, f.group_id) = g or f.group_id = parent_group(c, g))
                     and nullif(f.data->>'eventId', '') is not distinct from ev and coalesce(f.data->>'parentId', new.id) = new.id)) then
          raise exception 'Combine budgets that are waiting with you, going the same way';
        end if;
        want := fund_start(c, me, g, ev);
      else
        -- The committee compiling the budgets it approved into one event budget
        if ev is null or me not in (select committee_reviewers(c, ev)) then raise exception 'Only the event committee''s reviewers can combine budgets'; end if;
        if exists (select 1 from jsonb_array_elements_text(new.data->'childIds') x where not exists (select 1 from fund_requests f where f.church_id = c and f.id = x and f.stage = 'committee' and f.by_id is distinct from me
                     and f.data->>'eventId' = ev and coalesce(f.data->>'parentId', new.id) = new.id)) then raise exception 'Combine budgets that are with the committee'; end if;
        if jsonb_array_length(coalesce(new.data->'lines', '[]'::jsonb)) > 0 then raise exception 'A combined budget has no lines of its own'; end if;
        new.data := new.data || jsonb_build_object('combinedBy', 'committee');
        want := first;
      end if;
    else
      new.data := new.data - 'combinedBy';
      want := fund_start(c, me, g, ev);
    end if;
    if n <> want then raise exception 'This request goes to % first', case want when 'department' then 'the head of department' when 'committee' then 'the event committee' when 'pastor' then 'the pastor' else 'church finance' end; end if;
    perform fund_check_equipment(c, g, new.data);
    return new;
  end if;

  o := old.stage; by_p := old.by_id; deleg := as_uuid(old.data->>'delegatedToId');
  new.by_id := old.by_id; new.id := old.id;
  if new.data->>'combinedBy' is distinct from old.data->>'combinedBy' then raise exception 'How a budget was combined can''t change'; end if;
  -- What was said stays said
  oldh := coalesce(old.data->'history', '[]'::jsonb); newh := coalesce(new.data->'history', '[]'::jsonb);
  if jsonb_array_length(newh) < jsonb_array_length(oldh)
     or coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(newh) with ordinality t(x, i) where i <= jsonb_array_length(oldh)), '[]'::jsonb) <> oldh then raise exception 'The history of a request can''t be changed'; end if;
  -- What was asked for changes after it's sent back (by whoever raised it), or while it's with the head (by the head)
  head_edit := o = 'department' and coalesce(old.data->>'parentId', '') = '' and acts_as_head(c, old.group_id, by_p, deleg);
  foreach k in array content loop
    if new.data->k is distinct from old.data->k
       and not coalesce((me = by_p and o = 'returned' and k not in ('byId', 'at', 'childIds')) or (head_edit and k not in ('byId', 'at', 'childIds', 'groupId')), false) then
      raise exception 'A request can only be changed after it''s sent back, by the person who raised it, or by the head while it''s with them';
    end if;
  end loop;
  if nullif(new.data->>'eventId', '') is distinct from nullif(old.data->>'eventId', '')
     and not coalesce((o = 'department' and n in ('committee', 'department') and head_edit) or (me = by_p and o = 'returned'), false) then raise exception 'The event is chosen by the head of department'; end if;
  -- Labels and checks belong to the people reviewing it
  if (new.data->'priority' is distinct from old.data->'priority' or new.data->'urgentWhy' is distinct from old.data->'urgentWhy')
     and not coalesce(head_edit or (o = 'committee' and (acts_for_committee(c, ev, by_p, deleg) or is_pastor(c))) or me = any (fund_finance(c, by_p)) or is_pastor(c), false) then
    raise exception 'Only the head, the committee, finance or a pastor labels a budget';
  end if;
  if new.data->'committeeOk' is distinct from old.data->'committeeOk' and not coalesce(o = 'committee' and (acts_for_committee(c, ev, by_p, deleg) or (is_pastor(c) and me is distinct from by_p)), false) then
    raise exception 'Only the event committee approves a department''s budget into the event budget';
  end if;
  if new.data->'flagsOk' is distinct from old.data->'flagsOk' and not (finance_staff(c) and me is distinct from by_p) then raise exception 'Only finance or a pastor clears a flag'; end if;
  if new.data->'pastorOk' is distinct from old.data->'pastorOk' and not coalesce(o = 'pastor' and n = 'pastor' and me = any (fund_pastors(c, ev, by_p)), false) then raise exception 'Only the pastor in charge says yes here'; end if;
  if new.data->'reportById' is distinct from old.data->'reportById' and not coalesce(is_head_of(c, g, me) or me = by_p or has_perm(c, 'finance.review'), false) then raise exception 'The head decides who sends the spending report'; end if;
  if new.data->'payments' is distinct from old.data->'payments' then
    if not (n in ('paid', 'closed') and (o in ('approved', 'paid') or o = 'finance') and (has_perm(c, 'finance.review') or is_lead(c))) then raise exception 'Only finance records payments'; end if;
    if coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(coalesce(new.data->'payments', '[]'::jsonb)) with ordinality t(x, i) where i <= jsonb_array_length(coalesce(old.data->'payments', '[]'::jsonb))), '[]'::jsonb)
       <> coalesce(old.data->'payments', '[]'::jsonb) then raise exception 'Payments already recorded can''t be changed'; end if;
  end if;
  if new.data->'report' is distinct from old.data->'report'
     and not coalesce(((me = by_p or is_head_of(c, g, me) or me = as_uuid(old.data->>'reportById')) and o = 'paid' and n = 'paid' and coalesce(new.data->'report'->>'reviewedAt', '') = '' and coalesce(old.data->'report'->>'reviewedAt', '') = '')
              or (n in ('paid', 'closed') and has_perm(c, 'finance.review')) or (n = 'closed' and is_lead(c)), false) then raise exception 'The report comes from whoever raised it (or their head), and finance checks it'; end if;
  if coalesce(new.data->>'parentId', '') <> coalesce(old.data->>'parentId', '')
     and not coalesce((o = 'committee' and n = 'committee' and coalesce(old.data->>'parentId', '') = '' and me in (select committee_reviewers(c, ev)))
                   or (o = 'department' and n = 'department' and coalesce(old.data->>'parentId', '') = '' and acts_as_head(c, old.group_id, by_p, deleg)), false) then raise exception 'Only the head or the event committee combines budgets'; end if;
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
    if n = 'committee' and ev is not null and exists (select 1 from events where church_id = c and id = ev) then perform fund_check_equipment(c, g, new.data); return new; end if;
    if n = first and ev is null then perform fund_check_equipment(c, g, new.data); return new; end if;
    raise exception 'Send it to church finance, the event committee, or back';
  elsif o = 'committee' then
    if not (acts_for_committee(c, ev, by_p, deleg) or (is_pastor(c) and me is distinct from by_p)) then raise exception 'Only the event committee''s head, assistant or Finance Lead can move this request on'; end if;
    if n in (first, 'returned', 'declined') then return new; end if;
    -- A worker's budget goes back to their head
    if n = 'department' and fund_from_worker(c, g, by_p, old.data) then return new; end if;
    raise exception 'The committee sends it to church finance, back, or declines it';
  elsif o = 'finance' then
    if not coalesce(me = any (fund_finance(c, by_p)), false) then raise exception 'Only finance can move this request on'; end if;
    small := coalesce((select (profile->'finance'->>'route')::int from churches where id = c), 2) = 3
             and fund_total(c, old.data) <= coalesce((select (profile->'finance'->>'limit')::numeric from churches where id = c), 0);
    if n in ('pastor', 'returned') or (n = 'committee' and ev is not null) then return new; end if;
    if n = 'department' and ev is null and fund_from_worker(c, g, by_p, old.data) then return new; end if;
    if small and (n = 'approved' or (n in ('paid', 'closed') and coalesce((old.data->>'refund')::boolean, false))) then return new; end if;
    raise exception 'The pastor approves this request';
  elsif o = 'pastor' then
    if not coalesce(me = any (fund_pastors(c, ev, by_p)), false) then
      raise exception '%', case when ev is not null then 'Only the Lead Pastor can give the final approval on an event budget' else 'Only a pastor can approve this request' end;
    end if;
    lim := fund_lead_limit(c);
    if n = 'approved' and ev is null and lim is not null and fund_total(c, old.data) > lim and not is_lead(c) then raise exception 'Above % the Lead Pastor approves too', lim; end if;
    if n in ('approved', 'returned', 'declined') or (n = 'committee' and ev is not null) then return new; end if;
    if n = 'department' and ev is null and fund_from_worker(c, g, by_p, old.data) then return new; end if;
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
drop trigger if exists fund_guard on fund_requests;
create trigger fund_guard before insert or update on fund_requests for each row execute function fund_guard();

-- The head asks a worker to prepare a budget
create table if not exists budget_tasks (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  group_id uuid not null,
  by_id uuid,
  to_id uuid,
  status text not null default 'open',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table budget_tasks enable row level security;
drop policy if exists "read budget tasks" on budget_tasks;
create policy "read budget tasks" on budget_tasks for select using (is_church_member(church_id) and (to_id = my_person(church_id) or by_id = my_person(church_id)
  or is_head_of(church_id, group_id, my_person(church_id)) or is_pastor(church_id)));
drop policy if exists "add budget tasks" on budget_tasks;
create policy "add budget tasks" on budget_tasks for insert with check (by_id = my_person(church_id) and (is_head_of(church_id, group_id, my_person(church_id)) or acts_as_head(church_id, group_id, null))
  and exists (select 1 from group_members gm join groups x on x.id = gm.group_id where gm.church_id = budget_tasks.church_id and gm.person_id = budget_tasks.to_id
               and (x.id = budget_tasks.group_id or x.parent_id = budget_tasks.group_id)));
drop policy if exists "change budget tasks" on budget_tasks;
create policy "change budget tasks" on budget_tasks for update using (to_id = my_person(church_id) or by_id = my_person(church_id) or is_head_of(church_id, group_id, my_person(church_id)));

create or replace function budget_task_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.status is distinct from new.data->>'status' or new.to_id is distinct from as_uuid(new.data->>'toId') or new.group_id is distinct from as_uuid(new.data->>'groupId') then raise exception 'That task doesn''t match its record'; end if;
  if tg_op = 'UPDATE' then
    new.by_id := old.by_id; new.group_id := old.group_id; new.to_id := old.to_id;
    -- The worker only marks it done (with the budget they raised)
    if my_person(new.church_id) = old.to_id and not is_head_of(new.church_id, old.group_id, my_person(new.church_id))
       and ((new.data - 'status' - 'fundId') is distinct from (old.data - 'status' - 'fundId') or new.status not in ('open', 'done')) then raise exception 'Only the head changes the task'; end if;
  end if;
  return new;
end $$;
drop trigger if exists budget_task_guard on budget_tasks;
create trigger budget_task_guard before insert or update on budget_tasks for each row execute function budget_task_guard();

-- =====================================================================================================
-- 3. Equipment: condition labels, issues, stock-taking, borrowing and gate passes
-- =====================================================================================================

-- New items need a name, a condition label and a quantity
create or replace function equipment_condition_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if coalesce(new.data->>'condition', '') not in ('New', 'Good', 'Fair', 'Needs repair', 'Under repair', 'Not working', 'Missing') then raise exception 'Choose the item''s condition'; end if;
    if coalesce((new.data->>'quantity')::numeric, 0) < 1 then raise exception 'Enter how many'; end if;
  elsif new.data->>'condition' is distinct from old.data->>'condition'
        and coalesce(new.data->>'condition', '') not in ('New', 'Good', 'Fair', 'Needs repair', 'Under repair', 'Not working', 'Missing') then
    raise exception 'Choose one of the condition labels';
  end if;
  return new;
end $$;
drop trigger if exists equipment_condition_check on equipment;
create trigger equipment_condition_check before insert or update on equipment for each row execute function equipment_condition_check();

-- Issues: a worker reports a problem; the head accepts (the item's label changes), sends back or rejects
create table if not exists equipment_issues (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  item_id text not null,
  group_id uuid not null,
  by_id uuid,
  status text not null default 'pending',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table equipment_issues enable row level security;
create index if not exists equipment_issues_item on equipment_issues (church_id, item_id);
drop policy if exists "read issues" on equipment_issues;
create policy "read issues" on equipment_issues for select using (is_church_member(church_id) and (by_id = my_person(church_id) or in_group(church_id, group_id)
  or acts_as_head(church_id, group_id, null) or is_pastor(church_id) or is_church_admin(church_id)));
drop policy if exists "log issues" on equipment_issues;
create policy "log issues" on equipment_issues for insert with check (by_id = my_person(church_id)
  and (in_group(church_id, group_id) or is_head_of(church_id, group_id, my_person(church_id)) or is_pastor(church_id) or is_church_admin(church_id)));
drop policy if exists "move issues" on equipment_issues;
create policy "move issues" on equipment_issues for update using (by_id = my_person(church_id) or acts_as_head(church_id, group_id, by_id) or is_pastor(church_id));

create or replace function equipment_issue_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); decider boolean;
begin
  if auth.uid() is null then return new; end if;
  if new.status is distinct from new.data->>'status' or new.group_id is distinct from as_uuid(new.data->>'groupId') or new.item_id is distinct from new.data->>'itemId' then raise exception 'That issue doesn''t match its record'; end if;
  if length(trim(coalesce(new.data->>'description', ''))) < 3 then raise exception 'Describe the issue'; end if;
  if tg_op = 'INSERT' then
    if not exists (select 1 from equipment e where e.church_id = c and e.id = new.item_id and e.group_id = new.group_id) then raise exception 'Pick an item from the department''s list'; end if;
    if new.status = 'accepted' and not is_head_of(c, new.group_id, me) then raise exception 'The head of department accepts issues'; end if;
    if new.status not in ('pending', 'accepted') then raise exception 'A new issue waits for the head'; end if;
    new.data := new.data || jsonb_build_object('byId', me); new.by_id := me;
    return new;
  end if;
  new.by_id := old.by_id; new.item_id := old.item_id; new.group_id := old.group_id;
  if jsonb_array_length(coalesce(new.data->'history', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'history', '[]'::jsonb)) then raise exception 'The history can''t be shortened'; end if;
  decider := (is_head_of(c, old.group_id, me) or acts_as_head(c, old.group_id, old.by_id)) and (me is distinct from old.by_id or is_head_of(c, old.group_id, me));
  if decider then
    if new.status <> old.status and not ((old.status = 'pending' and new.status in ('accepted', 'returned', 'rejected')) or (old.status = 'accepted' and new.status = 'fixed')
       or (old.status = 'returned' and new.status in ('accepted', 'rejected'))) then raise exception 'That isn''t the next step for this issue'; end if;
    return new;
  end if;
  if me = old.by_id and old.status in ('returned', 'pending') and new.status in ('pending') then return new; end if;
  raise exception 'Only the head of department decides this issue';
end $$;
drop trigger if exists equipment_issue_guard on equipment_issues;
create trigger equipment_issue_guard before insert or update on equipment_issues for each row execute function equipment_issue_guard();

-- Stock-taking
create table if not exists stock_takes (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  group_id uuid not null,
  status text not null default 'open',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table stock_takes enable row level security;
drop policy if exists "read stock takes" on stock_takes;
create policy "read stock takes" on stock_takes for select using (is_church_member(church_id) and (in_group(church_id, group_id) or acts_as_head(church_id, group_id, null)
  or is_pastor(church_id) or is_church_admin(church_id)));
drop policy if exists "start stock takes" on stock_takes;
create policy "start stock takes" on stock_takes for insert with check (is_head_of(church_id, group_id, my_person(church_id)) or acts_as_head(church_id, group_id, null) or is_church_admin(church_id));
drop policy if exists "do stock takes" on stock_takes;
create policy "do stock takes" on stock_takes for update using (is_head_of(church_id, group_id, my_person(church_id)) or acts_as_head(church_id, group_id, null) or is_church_admin(church_id)
  or coalesce(data->'assigneeIds', '[]'::jsonb) ? my_person(church_id)::text);

create or replace function stock_take_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); decider boolean;
begin
  if auth.uid() is null then return new; end if;
  if new.status is distinct from new.data->>'status' or new.group_id is distinct from as_uuid(new.data->>'groupId') then raise exception 'That stock-take doesn''t match its record'; end if;
  if tg_op = 'UPDATE' then
    new.group_id := old.group_id;
    decider := is_head_of(c, old.group_id, me) or acts_as_head(c, old.group_id, null) or is_church_admin(c);
    if not decider then
      if old.status <> 'open' or new.status not in ('open', 'submitted') or (new.data - 'entries' - 'status') is distinct from (old.data - 'entries' - 'status') then raise exception 'The head confirms the stock-take'; end if;
    elsif new.status <> old.status and not ((old.status in ('open', 'submitted') and new.status in ('submitted', 'confirmed', 'cancelled', 'open'))) then raise exception 'That stock-take is finished';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists stock_take_guard on stock_takes;
create trigger stock_take_guard before insert or update on stock_takes for each row execute function stock_take_guard();

-- Borrowing
create table if not exists equipment_loans (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  group_id uuid not null,
  to_group_id uuid,
  by_id uuid,
  status text not null default 'asked',
  kind text not null default 'internal',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table equipment_loans enable row level security;
alter table equipment_loans drop constraint if exists equipment_loans_status_check;
alter table equipment_loans add constraint equipment_loans_status_check check (status in ('asked', 'requested', 'endorsed', 'approved', 'out', 'returned', 'declined', 'cancelled'));
alter table equipment_loans drop constraint if exists equipment_loans_kind_check;
alter table equipment_loans add constraint equipment_loans_kind_check check (kind in ('internal', 'external'));
drop policy if exists "read loans" on equipment_loans;
create policy "read loans" on equipment_loans for select using (is_church_member(church_id) and (by_id = my_person(church_id) or in_group(church_id, group_id)
  or (to_group_id is not null and in_group(church_id, to_group_id)) or acts_as_head(church_id, group_id, null) or (to_group_id is not null and is_head_of(church_id, to_group_id, my_person(church_id)))
  or is_church_admin(church_id) or is_pastor(church_id)));
drop policy if exists "ask to borrow" on equipment_loans;
create policy "ask to borrow" on equipment_loans for insert with check (by_id = my_person(church_id) and is_church_member(church_id));
drop policy if exists "move loans" on equipment_loans;
create policy "move loans" on equipment_loans for update using (by_id = my_person(church_id) or in_group(church_id, group_id) or acts_as_head(church_id, group_id, null)
  or (to_group_id is not null and is_head_of(church_id, to_group_id, my_person(church_id))) or is_church_admin(church_id) or is_lead(church_id));

-- The value of what's borrowed (from the listed cost), for the Lead Pastor's limit on external loans
create or replace function loan_value(c uuid, d jsonb) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(coalesce((e.data->>'cost')::numeric, 0) * greatest(1, coalesce((i->>'quantity')::numeric, 1))), 0)
    from jsonb_array_elements(coalesce(d->'items', '[]'::jsonb)) i join equipment e on e.church_id = c and e.id = i->>'itemId'
$$;
create or replace function loan_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); o text; n text := new.status; lender boolean; lim numeric; want text;
begin
  if auth.uid() is null then return new; end if;
  if n is distinct from new.data->>'status' or new.group_id is distinct from as_uuid(new.data->>'groupId') or new.to_group_id is distinct from as_uuid(new.data->>'toGroupId')
     or new.kind is distinct from new.data->>'kind' then raise exception 'That loan doesn''t match its record'; end if;
  if tg_op = 'INSERT' then
    if new.by_id is distinct from me then raise exception 'Ask in your own name'; end if;
    if jsonb_array_length(coalesce(new.data->'items', '[]'::jsonb)) = 0 then raise exception 'Choose what to borrow'; end if;
    if exists (select 1 from jsonb_array_elements(new.data->'items') i where not exists (select 1 from equipment e where e.church_id = c and e.id = i->>'itemId' and e.group_id = new.group_id and e.status = 'approved'
                 and coalesce(e.data->>'condition', '') not in ('Not working', 'Under repair', 'Missing'))) then raise exception 'Only listed, usable items can be borrowed'; end if;
    if new.kind = 'internal' then
      if new.to_group_id is null or not (in_group(c, new.to_group_id) or is_head_of(c, new.to_group_id, me)) then raise exception 'Borrow for a department you serve in'; end if;
      if is_head_of(c, new.to_group_id, me) then want := 'requested'; else want := 'asked'; end if;
      if n <> want then raise exception 'Your own head approves first'; end if;
    else
      if coalesce(new.data->'borrower'->>'name', '') = '' or coalesce(new.data->'borrower'->>'phone', '') = '' then raise exception 'Enter the borrower''s name and phone'; end if;
      if is_head_of(c, new.group_id, me) then want := 'endorsed'; else want := 'asked'; end if;
      if n <> want then raise exception 'The head of the department that owns it endorses it first'; end if;
    end if;
    new.data := new.data - 'gateToken' - 'scans' - 'leadOk';
    return new;
  end if;
  o := old.status; new.by_id := old.by_id; new.group_id := old.group_id; new.to_group_id := old.to_group_id; new.kind := old.kind;
  if jsonb_array_length(coalesce(new.data->'history', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'history', '[]'::jsonb)) then raise exception 'The history can''t be shortened'; end if;
  if new.data->'scans' is distinct from old.data->'scans' and current_setting('traqi.rpc', true) is distinct from 'on' then raise exception 'Gate passes are scanned at the gate'; end if;
  if new.data->'items' is distinct from old.data->'items' or new.data->'borrower'->>'name' is distinct from old.data->'borrower'->>'name' then raise exception 'What was asked for can''t change; ask again'; end if;
  if new.data->'leadOk' is distinct from old.data->'leadOk' and not is_lead(c) then raise exception 'Only the Lead Pastor says yes here'; end if;
  lender := is_head_of(c, old.group_id, me) or in_group(c, old.group_id) or acts_as_head(c, old.group_id, old.by_id);
  if n = o then
    -- ID seen and the signature are recorded by the lender before handing over
    if new.data->'borrower' is distinct from old.data->'borrower' and not lender then raise exception 'The lending department records this'; end if;
    return new;
  end if;
  if n = 'cancelled' then
    if me = old.by_id and o in ('asked', 'requested', 'endorsed', 'approved') then return new; end if;
    raise exception 'Only whoever asked can cancel it';
  end if;
  if old.kind = 'internal' then
    if o = 'asked' and n in ('requested', 'declined') and (is_head_of(c, old.to_group_id, me) or acts_as_head(c, old.to_group_id, old.by_id)) and me is distinct from old.by_id then return new; end if;
    if o = 'requested' and n in ('approved', 'declined') and (is_head_of(c, old.group_id, me) or acts_as_head(c, old.group_id, old.by_id)) and me is distinct from old.by_id then return new; end if;
  else
    if o = 'asked' and n in ('endorsed', 'declined') and (is_head_of(c, old.group_id, me) or acts_as_head(c, old.group_id, old.by_id)) and me is distinct from old.by_id then return new; end if;
    if o = 'endorsed' and n in ('approved', 'declined') and me is distinct from old.by_id and (is_church_admin(c) or is_lead(c)) then
      lim := nullif((select profile->'equipment'->>'leadAbove' from churches where id = c), '')::numeric;
      if n = 'approved' and lim is not null and loan_value(c, old.data) > lim and not is_lead(c) and coalesce(new.data->'leadOk', 'null'::jsonb) = 'null'::jsonb then raise exception 'Above % the Lead Pastor approves too', lim; end if;
      if n = 'approved' and length(coalesce(new.data->>'gateToken', '')) < 12 then new.data := new.data || jsonb_build_object('gateToken', replace(gen_random_uuid()::text, '-', '')); end if;
      return new;
    end if;
  end if;
  if o = 'approved' and n = 'out' and lender then
    if old.kind = 'external' and (coalesce(new.data->'borrower'->'idSeen', 'null'::jsonb) = 'null'::jsonb or coalesce(new.data->'handover'->>'signature', '') = '') then raise exception 'Record that you saw an ID, and the borrower''s signature'; end if;
    return new;
  end if;
  if o = 'out' and n = 'returned' and lender then return new; end if;
  raise exception 'That isn''t the next step for this loan';
end $$;
drop trigger if exists loan_guard on equipment_loans;
create trigger loan_guard before insert or update on equipment_loans for each row execute function loan_guard();

-- The gate team (Security, or a team the admin chose) scans gate passes. Every scan is logged.
create or replace function gate_team(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_church_admin(c) or is_lead(c)
      or coalesce((select profile->'equipment'->'gateTeam' from churches where id = c), '[]'::jsonb) ? my_person(c)::text
      or exists (select 1 from churches ch where ch.id = c and as_uuid(ch.profile->'equipment'->>'gateGroupId') is not null
                  and exists (select 1 from group_members gm where gm.church_id = c and gm.person_id = my_person(c) and gm.group_id = as_uuid(ch.profile->'equipment'->>'gateGroupId')))
$$;
create or replace function gate_pass(p_church uuid, p_token text, p_dir text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l equipment_loans; me uuid := my_person(p_church);
begin
  if not gate_team(p_church) then raise exception 'Only the gate team scans gate passes'; end if;
  if length(coalesce(p_token, '')) < 8 then return jsonb_build_object('status', 'unknown'); end if;
  select * into l from equipment_loans where church_id = p_church and data->>'gateToken' like p_token || '%' order by updated_at desc limit 1;
  if l.id is null then return jsonb_build_object('status', 'unknown'); end if;
  if p_dir in ('out', 'in') then
    perform set_config('traqi.rpc', 'on', true);
    update equipment_loans set data = data || jsonb_build_object('scans', coalesce(data->'scans', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'byId', me, 'dir', p_dir)))
     where church_id = p_church and id = l.id;
    perform set_config('traqi.rpc', 'off', true);
    insert into activity_log (church_id, actor_id, action) values (p_church, me, 'scanned a gate pass (' || p_dir || '): ' || coalesce(l.data->'borrower'->>'name', 'loan'));
  end if;
  return jsonb_build_object('status', l.status, 'items', l.data->'items', 'borrower', l.data->'borrower'->>'name', 'to', l.data->>'to', 'from', l.data->>'from',
    'approvedBy', (select first_name || ' ' || last_name from people where id = as_uuid((select h->>'byId' from jsonb_array_elements(l.data->'history') h where h->>'action' ilike 'approved%' order by 1 desc limit 1))),
    'department', (select name from groups where id = l.group_id));
end $$;
revoke all on function gate_pass(uuid, text, text) from public, anon;
grant execute on function gate_pass(uuid, text, text) to authenticated;

-- =====================================================================================================
-- 4. Testimonies
-- =====================================================================================================
create table if not exists testimonies (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  person_id uuid,
  by_id uuid,
  status text not null default 'new',
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table testimonies enable row level security;
alter table testimonies drop constraint if exists testimonies_status_check;
alter table testimonies add constraint testimonies_status_check check (status in ('new', 'scheduled', 'shared', 'celebrated'));
-- The admin and the pastorate see every testimony; members see their own (and ones they logged for someone)
drop policy if exists "read testimonies" on testimonies;
create policy "read testimonies" on testimonies for select using (is_church_member(church_id) and (by_id = my_person(church_id) or person_id = my_person(church_id)
  or is_pastor(church_id) or is_church_admin(church_id)));
drop policy if exists "share testimonies" on testimonies;
create policy "share testimonies" on testimonies for insert with check (by_id = my_person(church_id));
drop policy if exists "move testimonies" on testimonies;
create policy "move testimonies" on testimonies for update using (by_id = my_person(church_id) or person_id = my_person(church_id) or is_pastor(church_id) or is_church_admin(church_id));

create or replace function testimony_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); staff boolean := is_pastor(new.church_id) or is_church_admin(new.church_id);
        story text[] := array['summary', 'labels', 'details', 'voice', 'voiceSeconds', 'triggers', 'happenedOn', 'share', 'publicOk'];
        staffOnly text[] := array['slot', 'status', 'sharedAt', 'celebrated', 'script']; k text;
begin
  if auth.uid() is null then return new; end if;
  if new.status is distinct from new.data->>'status' or new.person_id is distinct from as_uuid(new.data->>'personId') or new.by_id is distinct from as_uuid(new.data->>'byId') then raise exception 'That testimony doesn''t match its record'; end if;
  if length(trim(coalesce(new.data->>'summary', ''))) < 3 then raise exception 'Add a one-sentence summary'; end if;
  if length(trim(coalesce(new.data->>'details', ''))) < 3 and coalesce(new.data->>'voice', '') = '' then raise exception 'Tell the story in words, or record a voice note'; end if;
  if coalesce((new.data->>'voiceSeconds')::numeric, 0) > 185 then raise exception 'Voice notes are up to 3 minutes'; end if;
  if tg_op = 'INSERT' then
    if new.by_id is distinct from me then raise exception 'Share in your own name'; end if;
    if not exists (select 1 from people where church_id = c and id = new.person_id) then raise exception 'Choose who it''s about'; end if;
    if new.status <> 'new' then raise exception 'A new testimony starts as new'; end if;
    new.data := new.data - 'slot' - 'reply' - 'sharedAt' - 'celebrated';
    return new;
  end if;
  new.by_id := old.by_id; new.person_id := old.person_id;
  if jsonb_array_length(coalesce(new.data->'history', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'history', '[]'::jsonb)) then raise exception 'The history can''t be shortened'; end if;
  if not staff then
    foreach k in array staffOnly loop
      if new.data->k is distinct from old.data->k then raise exception 'The admin or a pastor schedules testimonies'; end if;
    end loop;
    foreach k in array story loop
      if new.data->k is distinct from old.data->k and old.status <> 'new' then raise exception 'Once it''s scheduled, add an update instead'; end if;
    end loop;
    if new.data->'reply' is distinct from old.data->'reply' and coalesce(old.data->'slot', 'null'::jsonb) = 'null'::jsonb then raise exception 'There''s nothing to answer yet'; end if;
  end if;
  return new;
end $$;
drop trigger if exists testimony_guard on testimonies;
create trigger testimony_guard before insert or update on testimonies for each row execute function testimony_guard();

-- Voice notes: private, small (up to 2 MB), audio only. The person who recorded it, the pastorate and the admin can play it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice', 'voice', false, 2097152, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/wav', 'audio/opus'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/wav', 'audio/opus'];
drop policy if exists "record voice notes" on storage.objects;
create policy "record voice notes" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and is_church_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "play voice notes" on storage.objects;
create policy "play voice notes" on storage.objects for select to authenticated
  using (bucket_id = 'voice' and (owner = auth.uid() or is_pastor(((storage.foldername(name))[1])::uuid) or is_church_admin(((storage.foldername(name))[1])::uuid)));

-- Visitors share a testimony on a public page. They're added as first-timers (and followed up); the story waits for the pastorate.
create or replace function testimony_public(p_slug text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid; pid uuid; key text := right(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), 10); tid text := 'tv' || replace(gen_random_uuid()::text, '-', '');
        st jsonb; fresh boolean := false;
begin
  select id into c from churches where slug = p_slug;
  if c is null then raise exception 'Church not found'; end if;
  if length(key) < 10 then raise exception 'Enter a valid phone number'; end if;
  if length(trim(coalesce(p->>'summary', ''))) < 3 then raise exception 'Add a one-sentence summary'; end if;
  if length(trim(coalesce(p->>'details', ''))) < 10 then raise exception 'Tell the story in a few words'; end if;
  if (select count(*) from testimonies t join people x on x.id = t.person_id where t.church_id = c and right(regexp_replace(x.phone, '\D', '', 'g'), 10) = key and t.updated_at > now() - interval '1 day') >= 3 then
    raise exception 'Thank you. You''ve shared several today already.';
  end if;
  select id into pid from people where church_id = c and right(regexp_replace(phone, '\D', '', 'g'), 10) = key limit 1;
  if pid is null then
    fresh := true;
    st := welcome_v2(p_slug, coalesce(p->>'firstName', ''), coalesce(p->>'lastName', ''), coalesce(p->>'gender', ''), p->>'phone', '', 'Testimony', true, null);
    select id into pid from people where church_id = c and right(regexp_replace(phone, '\D', '', 'g'), 10) = key limit 1;
  end if;
  if pid is null then raise exception 'We couldn''t add you. Please try again.'; end if;
  insert into testimonies (id, church_id, person_id, by_id, status, data) values (tid, c, pid, pid, 'new', jsonb_build_object(
    'id', tid, 'personId', pid, 'byId', pid, 'at', now(), 'status', 'new', 'visitor', true,
    'summary', left(trim(p->>'summary'), 160), 'details', left(trim(p->>'details'), 4000),
    'labels', coalesce(p->'labels', '[]'::jsonb), 'triggers', coalesce(p->'triggers', '[]'::jsonb),
    'share', case when p->>'share' in ('myself', 'read_named', 'read_anon', 'private') then p->>'share' else 'private' end,
    'publicOk', coalesce((p->>'publicOk')::boolean, false), 'history', jsonb_build_array(jsonb_build_object('at', now(), 'byId', pid, 'action', 'Shared on the public form'))));
  insert into activity_log (church_id, actor_id, action) values (c, pid, 'shared a testimony on the public form');
  return jsonb_build_object('ok', true, 'new', fresh);
end $$;
grant execute on function testimony_public(text, jsonb) to anon, authenticated;

-- =====================================================================================================
-- 5. Children and family
-- =====================================================================================================
drop policy if exists "read relationships" on relationships;
create policy "read relationships" on relationships for select using (is_church_member(church_id) and (a_id = my_person(church_id) or b_id = my_person(church_id)
  or has_perm_wide(church_id, 'people.view') or heads_tag(church_id, array['family', 'children'], true) or sees_family(church_id, a_id) or sees_family(church_id, b_id)));
drop policy if exists "add relationships" on relationships;
create policy "add relationships" on relationships for insert with check (by_id = my_person(church_id)
  and (has_perm(church_id, 'people.edit') or heads_tag(church_id, array['family'], true) or a_id = my_person(church_id) or b_id = my_person(church_id)));
drop policy if exists "confirm relationships" on relationships;
create policy "confirm relationships" on relationships for update using (has_perm(church_id, 'people.edit') or heads_tag(church_id, array['family'], true) or a_id = my_person(church_id) or b_id = my_person(church_id));
drop policy if exists "remove relationships" on relationships;
create policy "remove relationships" on relationships for delete using (has_perm(church_id, 'people.edit') or heads_tag(church_id, array['family'], true) or a_id = my_person(church_id) or b_id = my_person(church_id));

create or replace function relationship_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := new.church_id; me uuid := my_person(c); staff boolean := has_perm(new.church_id, 'people.edit') or heads_tag(new.church_id, array['family'], true);
        other uuid;
begin
  if auth.uid() is null then return new; end if;
  if new.a_id is distinct from as_uuid(new.data->>'a') or new.b_id is distinct from as_uuid(new.data->>'b') or new.kind is distinct from new.data->>'kind' or new.status is distinct from new.data->>'status' then
    raise exception 'That link doesn''t match its record';
  end if;
  if new.a_id = new.b_id then raise exception 'Choose two different people'; end if;
  if tg_op = 'INSERT' then
    -- A link to an adult with their own account waits for them to confirm it, unless staff made it
    other := case when new.a_id = me then new.b_id else new.a_id end;
    if new.status = 'confirmed' and not staff and exists (select 1 from people where id = other and user_id is not null and not is_child) then
      raise exception 'They confirm the link from their own account';
    end if;
    return new;
  end if;
  new.a_id := old.a_id; new.b_id := old.b_id; new.kind := old.kind; new.by_id := old.by_id;
  if new.status = 'confirmed' and old.status = 'pending' and not staff and me = old.by_id then raise exception 'The other person confirms it'; end if;
  return new;
end $$;
drop trigger if exists relationship_guard on relationships;
create trigger relationship_guard before insert or update on relationships for each row execute function relationship_guard();

-- A child's age in years (null when the year isn't known)
create or replace function child_age(c uuid, child uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when birthday is null or extract(year from birthday) <= 1904 then null else extract(year from age(current_date, birthday))::int end from people where church_id = c and id = child
$$;
-- Teachers of the child's age group: members of the unit set for that age group (or of Children's Church when none is set)
create or replace function teaches_child(c uuid, child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with g as (select x from churches ch, jsonb_array_elements(coalesce(ch.profile->'children'->'ageGroups', '[]'::jsonb)) x
              where ch.id = c and child_age(c, child) between coalesce((x->>'from')::int, 0) and coalesce((x->>'to')::int, 17) limit 1)
  select case when exists (select 1 from g where as_uuid(x->>'unitId') is not null)
              then exists (select 1 from g, group_members gm where gm.church_id = c and gm.person_id = my_person(c) and gm.group_id = as_uuid(g.x->>'unitId'))
              else children_team(c) end
$$;
create or replace function child_head(c uuid) returns boolean
language sql stable security definer set search_path = public as $$ select is_lead(c) or heads_tag(c, array['children'], true) or oversees_children(c) $$;

-- Allergies, medical notes and who may collect the child
create table if not exists child_safety (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table child_safety enable row level security;
drop policy if exists "read child safety" on child_safety;
create policy "read child safety" on child_safety for select using (parent_of(church_id, as_uuid(id)) or child_head(church_id) or teaches_child(church_id, as_uuid(id)));
drop policy if exists "write child safety" on child_safety;
create policy "write child safety" on child_safety for insert with check (parent_of(church_id, as_uuid(id)) or child_head(church_id));
drop policy if exists "change child safety" on child_safety;
create policy "change child safety" on child_safety for update using (parent_of(church_id, as_uuid(id)) or child_head(church_id));
create or replace function child_safety_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.data->>'id' is distinct from new.id then raise exception 'That record doesn''t match'; end if;
  if (tg_op = 'INSERT' and coalesce(new.data->'views', '[]'::jsonb) <> '[]'::jsonb) or (tg_op = 'UPDATE' and new.data->'views' is distinct from old.data->'views') then
    if current_setting('traqi.rpc', true) is distinct from 'on' then raise exception 'Emergency views are recorded by Traqi'; end if;
  end if;
  return new;
end $$;
drop trigger if exists child_safety_guard on child_safety;
create trigger child_safety_guard before insert or update on child_safety for each row execute function child_safety_guard();

-- Custody notes: the lead pastor, the Children's Church head, whoever wrote it, and anyone the lead pastor shares it with
create table if not exists child_custody (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  by_id uuid,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table child_custody enable row level security;
drop policy if exists "read custody" on child_custody;
create policy "read custody" on child_custody for select using (is_church_member(church_id) and (is_lead(church_id) or heads_tag(church_id, array['children'], false)
  or by_id = my_person(church_id) or coalesce(data->'sharedWith', '[]'::jsonb) ? my_person(church_id)::text));
drop policy if exists "write custody" on child_custody;
create policy "write custody" on child_custody for insert with check (by_id = my_person(church_id) and (parent_of(church_id, as_uuid(id)) or is_lead(church_id) or heads_tag(church_id, array['children'], false)));
drop policy if exists "change custody" on child_custody;
create policy "change custody" on child_custody for update using (is_lead(church_id) or by_id = my_person(church_id));
create or replace function custody_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and new.data->'sharedWith' is distinct from old.data->'sharedWith' and not is_lead(new.church_id) then raise exception 'Only the lead pastor shares custody notes'; end if;
  return new;
end $$;
drop trigger if exists custody_guard on child_custody;
create trigger custody_guard before insert or update on child_custody for each row execute function custody_guard();

-- Children's check-in with pickup codes
create table if not exists child_checkins (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  child_id uuid not null,
  date date,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table child_checkins enable row level security;
create index if not exists child_checkins_date on child_checkins (church_id, date);
drop policy if exists "read child checkins" on child_checkins;
create policy "read child checkins" on child_checkins for select using (is_church_member(church_id) and (children_team(church_id) or child_head(church_id) or parent_of(church_id, child_id)
  or has_perm(church_id, 'attendance.record')));
drop policy if exists "check in children" on child_checkins;
create policy "check in children" on child_checkins for insert with check (children_team(church_id) or child_head(church_id) or parent_of(church_id, child_id) or has_perm(church_id, 'attendance.record'));
drop policy if exists "pick up children" on child_checkins;
create policy "pick up children" on child_checkins for update using (children_team(church_id) or child_head(church_id) or has_perm(church_id, 'attendance.record'));
create or replace function child_checkin_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.child_id is distinct from as_uuid(new.data->>'childId') then raise exception 'That check-in doesn''t match its record'; end if;
  if length(coalesce(new.data->>'code', '')) < 3 then raise exception 'Every child gets a pickup code'; end if;
  if tg_op = 'UPDATE' and (new.data->>'code' is distinct from old.data->>'code' or new.child_id is distinct from old.child_id) then raise exception 'The pickup code can''t change'; end if;
  return new;
end $$;
drop trigger if exists child_checkin_guard on child_checkins;
create trigger child_checkin_guard before insert or update on child_checkins for each row execute function child_checkin_guard();

-- Members add their own family: children (in their home) and a spouse (matched by phone; an adult with an account confirms)
create or replace function add_family_member(p_church uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := p_church; me uuid := my_person(p_church); mine people; hh uuid; pid uuid; kind text := p->>'kind'; key text := right(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), 10);
        spouse uuid; rid text; st text := 'confirmed';
begin
  if me is null then raise exception 'Sign in to your church first'; end if;
  select * into mine from people where id = me;
  if mine.is_child then raise exception 'Ask a parent to add family'; end if;
  if length(trim(coalesce(p->>'firstName', ''))) < 1 or length(trim(coalesce(p->>'lastName', ''))) < 1 then raise exception 'Enter their first and last name'; end if;
  hh := mine.household_id;
  if hh is null then
    insert into households (church_id, name) values (c, mine.last_name || ' family') returning id into hh;
    update people set household_id = hh, household_role = coalesce(household_role, 'head') where id = me;
  end if;
  if kind = 'child' then
    if coalesce(p->>'birthday', '') = '' then raise exception 'Enter the child''s birthday'; end if;
    insert into people (church_id, first_name, last_name, gender, phone, birthday, stage, household_id, household_role, is_child, first_visit, consent_at, consent_via, joined_via, extra)
    values (c, trim(p->>'firstName'), trim(p->>'lastName'), case when p->>'gender' in ('M', 'F') then p->>'gender' else 'M' end, coalesce(mine.phone, ''), (p->>'birthday')::date,
            coalesce((select stage from people where id = me), 'member'), hh, 'child', true, current_date, now(), 'staff', 'staff',
            jsonb_strip_nulls(jsonb_build_object('school', nullif(p->>'school', ''))))
    returning id into pid;
    rid := 'rl' || replace(gen_random_uuid()::text, '-', '');
    insert into relationships (id, church_id, a_id, b_id, kind, status, by_id, data) values (rid, c, me, pid, 'parent', 'confirmed', me,
      jsonb_build_object('id', rid, 'a', me, 'b', pid, 'kind', 'parent', 'status', 'confirmed', 'byId', me, 'at', now()));
    -- The other parent in the home too
    select case when r.a_id = me then r.b_id else r.a_id end into spouse from relationships r where r.church_id = c and r.kind = 'spouse' and r.status = 'confirmed' and (r.a_id = me or r.b_id = me) limit 1;
    if spouse is not null then
      rid := 'rl' || replace(gen_random_uuid()::text, '-', '');
      insert into relationships (id, church_id, a_id, b_id, kind, status, by_id, data) values (rid, c, spouse, pid, 'parent', 'confirmed', me,
        jsonb_build_object('id', rid, 'a', spouse, 'b', pid, 'kind', 'parent', 'status', 'confirmed', 'byId', me, 'at', now()));
    end if;
  elsif kind = 'spouse' then
    if length(key) = 10 then select id into pid from people where church_id = c and right(regexp_replace(phone, '\D', '', 'g'), 10) = key and id <> me and not is_child limit 1; end if;
    if pid is null then
      -- Not in the church (yet): a light record so Family Life sees the whole family
      insert into people (church_id, first_name, last_name, gender, phone, stage, household_id, household_role, first_visit, consent_at, consent_via, joined_via, extra)
      values (c, trim(p->>'firstName'), trim(p->>'lastName'), case when p->>'gender' in ('M', 'F') then p->>'gender' else 'F' end, coalesce(nullif(p->>'phone', ''), ''), 'first_timer', hh, 'spouse',
              current_date, now(), 'staff', 'staff', jsonb_build_object('outsider', true))
      returning id into pid;
    elsif exists (select 1 from people where id = pid and user_id is not null) then
      st := 'pending';
    else
      update people set household_id = coalesce(household_id, hh), household_role = coalesce(household_role, 'spouse') where id = pid;
    end if;
    rid := 'rl' || replace(gen_random_uuid()::text, '-', '');
    insert into relationships (id, church_id, a_id, b_id, kind, status, by_id, data) values (rid, c, me, pid, 'spouse', st, me,
      jsonb_build_object('id', rid, 'a', me, 'b', pid, 'kind', 'spouse', 'status', st, 'byId', me, 'at', now()));
  else
    raise exception 'Add a child or a spouse';
  end if;
  insert into activity_log (church_id, actor_id, action) values (c, me, 'added ' || kind || ' to their family: ' || trim(p->>'firstName'));
  return jsonb_build_object('personId', pid, 'status', st, 'householdId', hh);
end $$;
revoke all on function add_family_member(uuid, jsonb) from public, anon;
grant execute on function add_family_member(uuid, jsonb) to authenticated;

-- Emergency: during a service a pastor (or the Family Life head) opens a child's medical notes. It's logged and the parents are told.
create or replace function child_emergency(p_church uuid, p_child uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := my_person(p_church); d jsonb;
begin
  if not (is_pastor(p_church) or heads_tag(p_church, array['family'], true) or child_head(p_church)) then raise exception 'Only a pastor or the Family Life head can open this in an emergency'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say what the emergency is'; end if;
  select data into d from child_safety where church_id = p_church and id = p_child::text;
  perform set_config('traqi.rpc', 'on', true);
  if d is null then
    insert into child_safety (id, church_id, data) values (p_child::text, p_church, jsonb_build_object('id', p_child::text, 'pickup', '[]'::jsonb, 'views', jsonb_build_array(jsonb_build_object('at', now(), 'byId', me, 'reason', trim(p_reason)))));
  else
    update child_safety set data = data || jsonb_build_object('views', coalesce(data->'views', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'byId', me, 'reason', trim(p_reason))))
     where church_id = p_church and id = p_child::text;
  end if;
  perform set_config('traqi.rpc', 'off', true);
  insert into activity_log (church_id, actor_id, action) values (p_church, me, 'opened a child''s medical notes in an emergency: ' || trim(p_reason));
  return coalesce(d, jsonb_build_object('pickup', '[]'::jsonb));
end $$;
revoke all on function child_emergency(uuid, uuid, text) from public, anon;
grant execute on function child_emergency(uuid, uuid, text) to authenticated;

-- A parent gives their teen (13 or older) their own login, linked to the family
create or replace function invite_my_child(p_church uuid, p_child uuid) returns text
language plpgsql security definer set search_path = public as $$
declare tok text := replace(gen_random_uuid()::text, '-', ''); me uuid := my_person(p_church);
begin
  if not parent_of(p_church, p_child) then raise exception 'Only a parent can do this'; end if;
  if coalesce(child_age(p_church, p_child), 0) < 13 then raise exception 'Teens get their own login from 13 (add the year to their birthday)'; end if;
  if exists (select 1 from people where id = p_child and user_id is not null) then raise exception 'They already have a login'; end if;
  insert into invites (id, church_id, person_id, data) values (tok, p_church, p_child, jsonb_build_object('token', tok, 'personId', p_child, 'byId', me, 'at', now()));
  return tok;
end $$;
revoke all on function invite_my_child(uuid, uuid) from public, anon;
grant execute on function invite_my_child(uuid, uuid) to authenticated;

-- =====================================================================================================
-- 6. The weekly pastor's brief by email (Mondays, to every pastor)
-- =====================================================================================================
create or replace function email_recipients(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select p.id, p.email, p.first_name, array_agg(r.key) keys, bool_or(coalesce((p.prefs->>'noNudgeEmail')::boolean, false)) no_daily, bool_or(coalesce((p.prefs->>'noReportEmails')::boolean, false)) no_reports,
           bool_or('followup.assign' = any (r.permissions) or 'people.edit' = any (r.permissions)) staff
    from people p join role_assignments ra on ra.person_id = p.id and ra.church_id = c and ra.pending is null and (ra.until is null or ra.until > now())
    join roles r on r.id = ra.role_id
    where p.church_id = c and p.email ~ '^\S+@\S+\.\S+$' and p.inactive is null and not coalesce((p.prefs->>'noEmails')::boolean, false)
    group by p.id, p.email, p.first_name)
  select coalesce(jsonb_agg(jsonb_build_object('email', email, 'firstName', first_name, 'personId', id,
           'kinds', to_jsonb(array_remove(array[
              case when 'lead' = any (keys) and not no_reports then 'monday' end,
              case when keys && array['lead', 'pastor'] and not no_reports then 'brief' end,
              case when keys && array['lead', 'admin'] and not no_reports then 'monthly' end,
              case when (keys && array['lead', 'pastor', 'admin'] or staff) and not no_daily then 'daily' end], null)))), '[]'::jsonb)
  from mine
$$;
revoke all on function email_recipients(uuid) from public, anon, authenticated;

-- One pastor's week: people drifting in the departments they oversee (the whole church for the Lead Pastor), new testimonies, and what's waiting on them
create or replace function email_brief(c uuid, pastor uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with lead as (select exists (select 1 from role_assignments ra join roles r on r.id = ra.role_id where ra.church_id = c and ra.person_id = pastor and r.key = 'lead') l),
  mine as (select g.id from groups g where g.church_id = c and (g.overseer_id = pastor or g.parent_id in (select id from groups where church_id = c and overseer_id = pastor))),
  drifting as (
    select p.first_name || ' ' || p.last_name as name, p.missed_in_a_row as missed, p.phone
      from people p, lead
     where p.church_id = c and p.tracked and not p.is_child and p.inactive is null and p.extra->'removed' is null and p.missed_in_a_row >= 2 and p.stage <> 'first_timer'
       and (lead.l or exists (select 1 from group_members gm where gm.person_id = p.id and gm.group_id in (select id from mine)))
     order by p.is_leader desc, p.missed_in_a_row desc limit 3)
  select jsonb_build_object(
    'call', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'missed', missed)) from drifting), '[]'::jsonb),
    'testimonies', (select count(*) from testimonies where church_id = c and updated_at > now() - interval '7 days' and status = 'new'),
    'budgets', (select count(*) from fund_requests where church_id = c and stage = 'pastor' and coalesce(data->>'parentId', '') = '' and by_id is distinct from pastor),
    'welfare', (select count(*) from welfare_requests where church_id = c and stage not in ('closed', 'declined', 'given')))
$$;
revoke all on function email_brief(uuid, uuid) from public, anon, authenticated;
