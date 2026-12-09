-- Round 16: Messages. Each church sends email as  Name <handle@traqi.church>, and everyone has an Inbox in Traqi.
-- The pastorate, the admin and heads send messages (Email, In Traqi, WhatsApp); any member can message any other member in Traqi.
-- Safe to run more than once. Run after round 15.

-- ---------- The church's own email address ----------
alter table churches add column if not exists email_handle text;
alter table churches add column if not exists email_name text;
alter table churches add column if not exists email_reply_to text;

alter table churches drop constraint if exists email_handle_shape;
alter table churches add constraint email_handle_shape check (
  email_handle is null or (
    email_handle ~ '^[a-z0-9][a-z0-9.-]{0,38}[a-z0-9]$'
    and email_handle not in ('admin', 'support', 'help', 'hello', 'info', 'noreply', 'no-reply', 'postmaster', 'abuse',
      'billing', 'security', 'traqi', 'team', 'mail', 'dmarc', 'send', 'root')));
create unique index if not exists churches_email_handle on churches (email_handle);

-- New churches get their slug, or slug + 4 letters if it's taken or kept back
create or replace function set_email_handle() returns trigger language plpgsql as $$
begin
  if new.email_handle is null then
    new.email_handle := case
      when new.slug !~ '^[a-z0-9][a-z0-9.-]{0,38}[a-z0-9]$'
        or new.slug in ('admin', 'support', 'help', 'hello', 'info', 'noreply', 'no-reply', 'postmaster', 'abuse', 'billing', 'security', 'traqi', 'team', 'mail', 'dmarc', 'send', 'root')
        or exists (select 1 from churches where email_handle = new.slug)
      then left(new.slug, 33) || '-' || substr(md5(random()::text), 1, 4)
      else new.slug end;
  end if;
  return new;
end $$;
drop trigger if exists churches_email_handle on churches;
create trigger churches_email_handle before insert on churches for each row execute function set_email_handle();

-- Existing churches: the same rule
do $$ declare r record; begin
  for r in select id, slug from churches where email_handle is null order by created_at loop
    update churches set email_handle = case
      when r.slug !~ '^[a-z0-9][a-z0-9.-]{0,38}[a-z0-9]$'
        or r.slug in ('admin', 'support', 'help', 'hello', 'info', 'noreply', 'no-reply', 'postmaster', 'abuse', 'billing', 'security', 'traqi', 'team', 'mail', 'dmarc', 'send', 'root')
        or exists (select 1 from churches where email_handle = r.slug)
      then left(r.slug, 33) || '-' || substr(md5(random()::text), 1, 4) else r.slug end
    where id = r.id;
  end loop;
end $$;

-- email_log: which message an email belongs to (so a message is never emailed twice)
alter table email_log add column if not exists ref text;
create index if not exists email_log_ref on email_log (ref);

-- ---------- Messages (stored in announcements) ----------
-- Who may send: the pastorate, the admin, anyone with messages.bulk, and a head to their own department or unit.
create or replace function sends_messages(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select my_person(c) is not null and (is_pastor(c) or has_perm(c, 'messages.bulk') or my_person(c) in (select church_role_people(c, array['admin'])))
$$;
create or replace function heads_group(c uuid, g text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members gm where gm.church_id = c and gm.group_id::text = g and gm.person_id = my_person(c) and gm.is_leader)
$$;
-- A message can name people and email addresses, so only those who send messages read them (members get theirs in the Inbox)
drop policy if exists "read announcements" on announcements;
create policy "read announcements" on announcements for select using (sends_messages(church_id) or by_id = my_person(church_id));
drop policy if exists "send announcements" on announcements;
create policy "send announcements" on announcements for all
  using (sends_messages(church_id) or by_id = my_person(church_id))
  with check (sends_messages(church_id) or (by_id = my_person(church_id) and data->'audience'->>'type' = 'group' and heads_group(church_id, data->'audience'->>'id')));

-- ---------- The Inbox ----------
-- One row for each message each person receives. person_id: who it's for; from_id: who sent it.
-- message_id: set when it came from a message sent to many (the sender keeps one record of that, in announcements).
create table if not exists inbox (
  id text not null,
  church_id uuid not null references churches on delete cascade,
  data jsonb not null,
  person_id uuid not null references people on delete cascade,
  from_id uuid references people on delete set null,
  message_id text,
  read_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (church_id, id)
);
alter table inbox enable row level security;
create index if not exists inbox_person on inbox (church_id, person_id);
create index if not exists inbox_from on inbox (church_id, from_id);
create index if not exists inbox_message on inbox (church_id, message_id);

-- Anyone in the church who can be messaged: an adult on the church's list
create or replace function can_message(c uuid, p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from people x where x.id = p and x.church_id = c and not x.is_child and x.inactive is null and x.extra->'removed' is null)
$$;

drop policy if exists "read inbox" on inbox;
create policy "read inbox" on inbox for select using (person_id = my_person(church_id) or (from_id = my_person(church_id) and message_id is null));
drop policy if exists "send inbox" on inbox;
create policy "send inbox" on inbox for insert with check (from_id = my_person(church_id) and message_id is null and person_id <> from_id and can_message(church_id, person_id));
drop policy if exists "read my inbox" on inbox;
create policy "read my inbox" on inbox for update using (person_id = my_person(church_id)) with check (person_id = my_person(church_id));
drop policy if exists "clear my inbox" on inbox;
create policy "clear my inbox" on inbox for delete using (person_id = my_person(church_id));

-- Names and times come from the database, so nobody can pretend to be someone else.
-- Once sent, only "read" changes. At most 30 messages an hour from one person.
create or replace function inbox_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare f people; t people; body text;
begin
  if tg_op = 'UPDATE' then
    new.person_id := old.person_id; new.from_id := old.from_id; new.message_id := old.message_id; new.id := old.id;
    new.data := old.data || jsonb_build_object('readAt', new.read_at);
    if new.read_at is null then new.data := new.data - 'readAt'; end if;
    return new;
  end if;
  body := trim(coalesce(new.data->>'body', ''));
  if length(body) < 1 then raise exception 'Write a message first'; end if;
  if length(body) > 5000 then raise exception 'That message is too long'; end if;
  if auth.uid() is not null then
    if (select count(*) from inbox i where i.church_id = new.church_id and i.from_id = new.from_id and i.message_id is null and i.updated_at > now() - interval '1 hour') >= 30 then
      raise exception 'You''ve sent a lot of messages in the last hour. Try again a little later.';
    end if;
    new.read_at := null;
  end if;
  select * into f from people where id = new.from_id;
  select * into t from people where id = new.person_id;
  new.data := new.data || jsonb_build_object('id', new.id, 'personId', new.person_id, 'fromId', new.from_id, 'messageId', new.message_id,
    'fromName', coalesce(nullif(trim(coalesce(f.first_name, '') || ' ' || coalesce(f.last_name, '')), ''), new.data->>'fromName', 'Your church'),
    'toName', trim(coalesce(t.first_name, '') || ' ' || coalesce(t.last_name, '')),
    'at', case when auth.uid() is null and new.data ? 'at' then new.data->>'at' else to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end, 'body', body);
  new.data := new.data - 'readAt';
  return new;
end $$;
drop trigger if exists inbox_guard on inbox;
create trigger inbox_guard before insert or update on inbox for each row execute function inbox_guard();

-- ---------- Delivery: was each email sent, delivered, bounced? ----------
-- Resend's id for each email, and what Resend later reports (through /api/email/webhook): delivered, delayed, bounced, complained
alter table email_log add column if not exists resend_id text;
alter table email_log add column if not exists delivered_at timestamptz;
alter table email_log add column if not exists event_at timestamptz;
create index if not exists email_log_resend on email_log (resend_id);

-- One message's delivery, for whoever sent it, the pastorate and the admin: each email's latest state, and who has it in their Inbox and read it
create or replace function message_delivery(c uuid, m text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if my_person(c) is null or not (sends_messages(c) or exists (select 1 from announcements a where a.church_id = c and a.id = m and a.by_id = my_person(c))) then
    raise exception 'Only the sender, the pastorate and the admin can see this';
  end if;
  return jsonb_build_object(
    'emails', coalesce((select jsonb_agg(jsonb_build_object('to', l.to_email, 'name', (select trim(p.first_name || ' ' || p.last_name) from people p where p.church_id = c and lower(p.email) = lower(l.to_email) limit 1),
        'status', l.status, 'detail', l.detail, 'at', l.at, 'deliveredAt', l.delivered_at, 'eventAt', l.event_at) order by l.to_email)
      from (select distinct on (lower(to_email)) * from email_log where church_id = c and ref = m order by lower(to_email), at desc) l), '[]'::jsonb),
    'inbox', coalesce((select jsonb_agg(jsonb_build_object('name', trim(p.first_name || ' ' || p.last_name), 'at', i.data->>'at', 'readAt', i.read_at) order by p.first_name, p.last_name)
      from inbox i join people p on p.id = i.person_id where i.church_id = c and i.message_id = m), '[]'::jsonb));
end $$;
revoke execute on function message_delivery(uuid, text) from public, anon;
grant execute on function message_delivery(uuid, text) to authenticated;

-- Tell the API about the new table and functions straight away
notify pgrst, 'reload schema';
