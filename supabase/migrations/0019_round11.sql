-- Round 11: invite challenges. As many as wanted on one event, each with its own name, dates, target and prize.
-- The whole church sees the boards (names and departments, never phone numbers or emails). Anyone who can create or
-- edit the event runs them. Safe to run more than once. Run after round 10.

create table if not exists event_challenges (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  event_id text not null,
  status text not null default 'open',
  by_id uuid,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table event_challenges enable row level security;
create index if not exists event_challenges_event on event_challenges (church_id, event_id);
alter table event_challenges drop constraint if exists event_challenges_event_fk;
alter table event_challenges add constraint event_challenges_event_fk foreign key (church_id, event_id) references events (church_id, id) on delete cascade;

drop policy if exists "read event challenges" on event_challenges;
create policy "read event challenges" on event_challenges for select using (is_church_member(church_id)
  and (event_editor(church_id, event_id) or on_committee(church_id, event_id)
       or exists (select 1 from events e where e.church_id = event_challenges.church_id and e.id = event_challenges.event_id and e.status = 'published')));
drop policy if exists "add event challenges" on event_challenges;
create policy "add event challenges" on event_challenges for insert with check (event_editor(church_id, event_id) and by_id = my_person(church_id));
drop policy if exists "edit event challenges" on event_challenges;
create policy "edit event challenges" on event_challenges for update using (event_editor(church_id, event_id)) with check (event_editor(church_id, event_id));
drop policy if exists "remove event challenges" on event_challenges;
create policy "remove event challenges" on event_challenges for delete using (event_editor(church_id, event_id));

-- What's stored always matches its columns, and a challenge stays on its event with whoever started it
create or replace function event_challenge_guard() returns trigger
language plpgsql as $$
begin
  if length(trim(coalesce(new.data->>'name', ''))) < 2 then raise exception 'Give the challenge a name'; end if;
  if coalesce(new.data->>'start', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(new.data->>'end', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose the challenge''s dates'; end if;
  if new.data->>'end' < new.data->>'start' then raise exception 'The challenge ends before it starts'; end if;
  if tg_op = 'UPDATE' then new.event_id := old.event_id; new.by_id := old.by_id; new.id := old.id; end if;
  if new.status not in ('open', 'closed') then new.status := 'open'; end if;
  new.data := new.data || jsonb_build_object('id', new.id, 'eventId', new.event_id, 'status', new.status, 'createdById', new.by_id);
  return new;
end $$;
drop trigger if exists event_challenge_guard on event_challenges;
create trigger event_challenge_guard before insert or update on event_challenges for each row execute function event_challenge_guard();

-- ---------- The boards ----------
-- Why a registration is direct (no inviter): the same words the app uses
create or replace function invite_direct_kind(d jsonb) returns text language sql immutable as $$
  select case when d->>'invitedById' is not null then null
    when d->'inviteAsk'->>'status' = 'waiting' then 'waiting'
    when d->'inviteAsk'->>'status' = 'no' then 'no'
    when not coalesce((d->>'inviteAsked')::boolean, false) then 'before'
    when d->>'invitedByName' is not null or d->>'invitedVia' = 'manager' then 'unmatched'
    when coalesce((d->>'walkIn')::boolean, false) then 'walkin'
    else 'blank' end
$$;
-- Confirmed registrations inside the challenge's dates (and earlier ones, when it was set that way)
create or replace function challenge_regs(c uuid, ch text) returns setof registrations
language sql stable security definer set search_path = public as $$
  select r.* from event_challenges k join churches cc on cc.id = k.church_id
    join registrations r on r.church_id = k.church_id and r.event_id = k.event_id and r.data->>'status' = 'confirmed'
   where k.church_id = c and k.id = ch
     and ((r.data->>'at')::timestamptz at time zone coalesce(cc.time_zone, 'Africa/Lagos'))::date <= (k.data->>'end')::date
     and (coalesce((k.data->>'includeEarlier')::boolean, false) or ((r.data->>'at')::timestamptz at time zone coalesce(cc.time_zone, 'Africa/Lagos'))::date >= (k.data->>'start')::date)
$$;
-- Everyone on the board. Ties share a rank; whoever got there first is listed first. "Direct invite" joins when the challenge includes it.
create or replace function challenge_rows(c uuid, ch text) returns table (person_id uuid, name text, dept text, direct boolean, registered int, checked_in int, rank int, in_rank int, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  with k as (select * from event_challenges where church_id = c and id = ch),
  ev as (select (e.data->>'start')::timestamptz <= now() as started from events e, k where e.church_id = c and e.id = k.event_id),
  g as (
    select (r.data->>'invitedById')::uuid as pid, max(r.data->>'invitedByName') as nm, count(*)::int as reg,
           (count(*) filter (where jsonb_array_length(coalesce(r.data->'checkins', '[]'::jsonb)) > 0 and (select started from ev)))::int as inn, max((r.data->>'at')::timestamptz) as last_at
      from challenge_regs(c, ch) r
     where r.data->>'invitedById' is not null or (select coalesce((data->>'includeDirect')::boolean, false) from k)
     group by 1)
  select g.pid, case when g.pid is null then 'Direct invite' else coalesce(p.first_name || ' ' || p.last_name, g.nm, 'Someone') end,
         case when g.pid is null then null else (select coalesce(pg.name, gr.name) from group_members gm join groups gr on gr.id = gm.group_id left join groups pg on pg.id = gr.parent_id
            where gm.person_id = g.pid and gm.church_id = c order by gm.joined_at, gr.kind, gr.name limit 1) end,
         g.pid is null, g.reg, g.inn, (rank() over (order by g.reg desc))::int,
         case when g.inn > 0 then (rank() over (order by g.inn desc))::int end, g.last_at
    from g left join people p on p.id = g.pid
$$;
revoke execute on function challenge_regs(uuid, text) from public, anon, authenticated;
revoke execute on function challenge_rows(uuid, text) from public, anon, authenticated;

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
    'rows', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', x.name, 'dept', x.dept, 'direct', x.direct, 'me', coalesce(x.person_id = me, false), 'registered', x.registered, 'checkedIn', x.checked_in, 'rank', x.rank, 'inRank', x.in_rank))
                              order by x.rank, x.last_at, x.name) from challenge_rows(p_church, p_challenge) x), '[]'::jsonb),
    'direct', (select jsonb_build_object('total', count(*), 'checkedIn', count(*) filter (where jsonb_array_length(coalesce(r.data->'checkins', '[]'::jsonb)) > 0),
                 'kinds', jsonb_build_object('before', count(*) filter (where invite_direct_kind(r.data) = 'before'), 'blank', count(*) filter (where invite_direct_kind(r.data) = 'blank'),
                   'unmatched', count(*) filter (where invite_direct_kind(r.data) = 'unmatched'), 'no', count(*) filter (where invite_direct_kind(r.data) = 'no'),
                   'waiting', count(*) filter (where invite_direct_kind(r.data) = 'waiting'), 'walkin', count(*) filter (where invite_direct_kind(r.data) = 'walkin')))
                 from challenge_regs(p_church, p_challenge) r where r.data->>'invitedById' is null),
    'total', (select count(*) from challenge_regs(p_church, p_challenge)),
    'trend', coalesce((select jsonb_agg(jsonb_build_object('d', t.d, 'n', t.n, 'invited', t.i) order by t.d) from (
        select to_char((r.data->>'at')::timestamptz at time zone tz, 'YYYY-MM-DD') as d, count(*) as n, count(*) filter (where r.data->>'invitedById' is not null) as i
          from challenge_regs(p_church, p_challenge) r group by 1) t), '[]'::jsonb));
end $$;
grant execute on function event_leaderboard(uuid, text) to authenticated;

-- Home: one card for each open challenge, with my rank and count
create or replace function my_challenges(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', k.id, 'eventId', e.id, 'event', e.data->>'title', 'slug', e.slug, 'name', k.data->>'name', 'end', k.data->>'end', 'prize', k.data->>'prize', 'target', (k.data->>'target')::int,
           'registered', coalesce(m.registered, 0), 'rank', m.rank)) order by k.data->>'end'), '[]'::jsonb)
    from event_challenges k join events e on e.church_id = k.church_id and e.id = k.event_id and e.status = 'published'
    join churches ch on ch.id = k.church_id
    left join lateral (select x.registered, x.rank from challenge_rows(c, k.id) x where x.person_id = my_person(c)) m on true
   where k.church_id = c and my_person(c) is not null and k.status = 'open' and (e.data->>'end')::timestamptz > now()
     and (now() at time zone coalesce(ch.time_zone, 'Africa/Lagos'))::date between (k.data->>'start')::date and (k.data->>'end')::date
$$;
grant execute on function my_challenges(uuid) to authenticated;
