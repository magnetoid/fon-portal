-- Pages with their comments, calendar dates and staff chat. Staff share what belongs to their events.
-- What belongs to the company is for the staff of every event. Local Heroes see none of it.
create table public.pages (
  id text primary key check (id ~ '^[A-Za-z0-9-]{1,200}$'),
  scope_id text not null references public.scopes (id),
  title text not null check (btrim(title) <> '' and length(title) <= 500),
  module text not null check (length(module) <= 80),
  blocks jsonb not null check (jsonb_typeof(blocks) = 'array' and length(blocks::text) < 400000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null
);
create index pages_by_scope on public.pages (scope_id);

-- The words never change. Only whether a thread is resolved does.
create table public.page_comments (
  id uuid primary key,
  page_id text not null references public.pages (id) on delete cascade,
  block_id text check (length(block_id) <= 200),
  quote text not null check (length(quote) <= 200),
  author_id uuid references public.people (id) on delete set null,
  text text not null check (btrim(text) <> '' and length(text) <= 10000),
  at timestamptz not null default now(),
  parent_id uuid references public.page_comments (id) on delete cascade,
  resolved_by uuid references public.people (id) on delete set null,
  resolved_at timestamptz,
  version integer not null default 1
);
create index page_comments_by_page on public.page_comments (page_id, at);
create index page_comments_by_parent on public.page_comments (parent_id);

create table public.calendar_dates (
  id text primary key check (id ~ '^[A-Za-z0-9-]{1,200}$'),
  scope_id text not null references public.scopes (id),
  kind text not null check (kind in ('hold', 'milestone')),
  title text not null check (btrim(title) <> '' and length(title) <= 500),
  day date not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null
);
create index calendar_dates_by_scope on public.calendar_dates (scope_id);

-- Somebody writes a page for an hour and it is saved every second. The history keeps how it was before each person's turn,
-- and once every fifteen minutes of a long one.
create function public.save_page(page_id text, page_scope text, page_title text, page_module text, new_blocks jsonb, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.pages;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon page ' || page_id));
  if not exists (select 1 from public.scopes s where s.id = page_scope) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  select * into old from public.pages p where p.id = page_id for update;
  if not (private.is_staff_in(page_scope) and (old.id is null or private.is_staff_in(old.scope_id))) then
    raise exception 'You do not belong to this event.' using errcode = 'PT403';
  end if;
  if old.id is null and seen_version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  insert into public.pages as p (id, scope_id, title, module, blocks, version, created_by, updated_by)
    values (page_id, page_scope, page_title, page_module, new_blocks, seen_version + 1, who, who)
    on conflict (id) do update set scope_id = excluded.scope_id, title = excluded.title, module = excluded.module, blocks = excluded.blocks,
      version = excluded.version, updated_at = now(), updated_by = excluded.updated_by;
  if old.id is null or old.scope_id <> page_scope or old.updated_by is distinct from who or not exists (select 1 from public.record_changes c
    where c.kind = 'page' and c.record_id = page_id and c.person_id = who and c.at > now() - interval '15 minutes') then
    insert into public.record_changes (person_id, scope_id, kind, record_id, before) values (who, page_scope, 'page', page_id, case when old.id is not null then to_jsonb(old) end);
  end if;
  return seen_version + 1;
end $$;

create function public.save_page_comment(comment_id uuid, on_page text, on_block text, quoted text, reply_to uuid, comment_text text, is_resolved boolean, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  place text;
  old public.page_comments;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  -- The page first, always, so that deleting it and answering on it cannot block each other.
  select p.scope_id into place from public.pages p where p.id = on_page for key share;
  if place is null and seen_version > 0 then raise exception 'Somebody deleted the page.' using errcode = 'PT410'; end if;
  if place is null then raise exception 'Its page is not saved yet.' using errcode = 'PT424'; end if;
  if not private.is_staff_in(place) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtext('fon page comment ' || coalesce(reply_to, comment_id)));
  select * into old from public.page_comments c where c.id = comment_id for update;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if old.id is null then
    if reply_to is not null and not exists (select 1 from public.page_comments c where c.id = reply_to and c.page_id = on_page and c.parent_id is null) then
      raise exception 'The comment it answers is not saved yet.' using errcode = 'PT424';
    end if;
    insert into public.page_comments (id, page_id, block_id, quote, author_id, text, parent_id)
      values (comment_id, on_page, case when reply_to is null then on_block end, case when reply_to is null then quoted else '' end, who, comment_text, reply_to);
    -- An answer opens a resolved thread again.
    update public.page_comments c set resolved_by = null, resolved_at = null, version = c.version + 1 where c.id = reply_to and c.resolved_at is not null;
  else
    if old.page_id <> on_page or old.parent_id is not null then raise exception 'Only a thread can be resolved.' using errcode = 'PT422'; end if;
    update public.page_comments c set version = c.version + 1, resolved_by = case when is_resolved then who end, resolved_at = case when is_resolved then now() end where c.id = comment_id;
  end if;
  return seen_version + 1;
end $$;

create function public.save_date(date_id text, date_scope text, date_kind text, date_title text, on_day date, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.calendar_dates;
  saved public.calendar_dates;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon date ' || date_id));
  if not exists (select 1 from public.scopes s where s.id = date_scope) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  select * into old from public.calendar_dates d where d.id = date_id for update;
  if not (private.is_staff_in(date_scope) and (old.id is null or private.is_staff_in(old.scope_id))) then
    raise exception 'You do not belong to this event.' using errcode = 'PT403';
  end if;
  if old.id is null and seen_version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  insert into public.calendar_dates as d (id, scope_id, kind, title, day, version, created_by, updated_by)
    values (date_id, date_scope, date_kind, date_title, on_day, seen_version + 1, who, who)
    on conflict (id) do update set scope_id = excluded.scope_id, kind = excluded.kind, title = excluded.title, day = excluded.day,
      version = excluded.version, updated_at = now(), updated_by = excluded.updated_by
    returning * into saved;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after)
    values (who, date_scope, 'date', date_id, case when old.id is not null then to_jsonb(old) end, to_jsonb(saved));
  return saved.version;
end $$;

-- Whoever made it, and those who run its event. The last text of a page and its comments stay in the history.
create function public.remove_page(page_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.pages;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon page ' || page_id));
  select * into old from public.pages p where p.id = page_id for update;
  -- The same answer when it is gone and when it belongs to others, so that nobody can ask what exists.
  if old.id is null or not private.is_staff_in(old.scope_id) then return; end if;
  if not (private.runs_event(old.scope_id) or coalesce(old.created_by = who, false)) then
    raise exception 'Only the person who made it and people with full access can delete it.' using errcode = 'PT403';
  end if;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before) values (who, old.scope_id, 'page', page_id,
    to_jsonb(old) || jsonb_build_object('comments', (select coalesce(jsonb_agg(to_jsonb(c) order by c.at), '[]'::jsonb) from public.page_comments c where c.page_id = old.id)));
  delete from public.pages p where p.id = old.id;
end $$;

create function public.remove_date(date_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.calendar_dates;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon date ' || date_id));
  select * into old from public.calendar_dates d where d.id = date_id for update;
  if old.id is null or not private.is_staff_in(old.scope_id) then return; end if;
  if not (private.runs_event(old.scope_id) or coalesce(old.created_by = who, false)) then
    raise exception 'Only the person who made it and people with full access can delete it.' using errcode = 'PT403';
  end if;
  delete from public.calendar_dates d where d.id = date_id;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before) values (who, old.scope_id, 'date', date_id, to_jsonb(old));
end $$;

/* ---------- Chat ---------- */

-- A channel belongs to a place. A direct conversation belongs to two people and to nobody else, not even to administrators.
-- Its id is made of both of them, so there is only one.
create table public.chat_rooms (
  id text primary key check (length(id) <= 200),
  kind text not null check (kind in ('channel', 'dm')),
  name text not null check (length(name) <= 80),
  scope_id text references public.scopes (id),
  first_person uuid references public.people (id) on delete set null,
  second_person uuid references public.people (id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  check ((kind = 'channel') = (scope_id is not null)),
  check (kind = 'dm' or (name <> '' and first_person is null and second_person is null))
);
create unique index one_channel_per_name on public.chat_rooms (scope_id, name) where kind = 'channel';

-- Every new message and reaction takes the next number, so a browser asks only for what came after the last one it saw.
create sequence public.chat_steps;
create table public.chat_messages (
  id uuid primary key,
  room_id text not null references public.chat_rooms (id) on delete cascade,
  author_id uuid references public.people (id) on delete set null,
  text text not null check (length(text) <= 10000),
  at timestamptz not null,
  parent_id uuid references public.chat_messages (id) on delete cascade,
  work_id text check (length(work_id) <= 200),
  asset_ids text[] not null default '{}' check (cardinality(asset_ids) <= 50),
  reactions jsonb not null default '{}',
  step bigint not null,
  check (btrim(text) <> '' or work_id is not null or cardinality(asset_ids) > 0)
);
create index chat_messages_by_room on public.chat_messages (room_id, at);
create index chat_messages_by_step on public.chat_messages (step);
create index chat_messages_by_time on public.chat_messages (at desc);
create index chat_messages_by_parent on public.chat_messages (parent_id);

-- Up to when somebody has read a room, on every device of theirs.
create table public.chat_seen (
  person_id uuid not null references public.people (id) on delete cascade,
  room_id text not null check (length(room_id) between 1 and 200),
  at timestamptz not null,
  primary key (person_id, room_id)
);

create function private.may_enter(room public.chat_rooms) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case room.kind when 'channel' then private.is_staff_in(room.scope_id) else private.me() in (room.first_person, room.second_person) end, false)
$$;

create function public.open_channel(channel_id text, channel_name text, channel_scope text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.chat_rooms;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not exists (select 1 from public.scopes s where s.id = channel_scope) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  if not private.is_staff_in(channel_scope) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  if channel_id !~ '^[A-Za-z0-9-]{1,200}$' then raise exception 'This channel cannot be saved.' using errcode = 'PT422'; end if;
  insert into public.chat_rooms (id, kind, name, scope_id, created_by) values (channel_id, 'channel', channel_name, channel_scope, who) on conflict do nothing;
  select * into old from public.chat_rooms r where r.id = channel_id;
  if old.id is null then raise exception 'There is already a channel with this name.' using errcode = 'PT422'; end if;
  if old.created_by is distinct from who or old.name <> channel_name or old.scope_id <> channel_scope then raise exception 'This channel cannot be saved.' using errcode = 'PT422'; end if;
end $$;

-- Sending the same message twice, after a lost answer, writes it once. The first message opens a direct conversation.
create function public.send_message(message_id uuid, to_room text, message_text text, reply_to uuid, about_work text, assets text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  room public.chat_rooms;
  pair uuid[];
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  -- One at a time, so that a lower number never appears after a higher one.
  perform pg_advisory_xact_lock(hashtext('fon chat'));
  select * into room from public.chat_rooms r where r.id = to_room;
  if room.id is null and to_room ~ '^dm:[0-9a-f-]{36}:[0-9a-f-]{36}$' then
    pair := array[split_part(to_room, ':', 2)::uuid, split_part(to_room, ':', 3)::uuid];
    if not who = any (pair) or pair[1] >= pair[2] then raise exception 'You do not belong to this conversation.' using errcode = 'PT403'; end if;
    if not private.is_staff_in('company') or (select count(*) from public.people p where p.id = any (pair) and p.active
      and (p.is_admin or exists (select 1 from public.memberships m where m.person_id = p.id and m.preset_id in ('full', 'creative')))) <> 2 then
      raise exception 'Only staff can write to each other here.' using errcode = 'PT403';
    end if;
    insert into public.chat_rooms (id, kind, name, first_person, second_person, created_by) values (to_room, 'dm', '', pair[1], pair[2], who) returning * into room;
  end if;
  if room.id is null then raise exception 'This channel is not saved yet.' using errcode = 'PT424'; end if;
  if not private.may_enter(room) then raise exception 'You do not belong to this conversation.' using errcode = 'PT403'; end if;
  if reply_to is not null and not exists (select 1 from public.chat_messages m where m.id = reply_to and m.room_id = to_room and m.parent_id is null) then
    raise exception 'The message it answers is not here any more.' using errcode = 'PT422';
  end if;
  insert into public.chat_messages (id, room_id, author_id, text, at, parent_id, work_id, asset_ids, step)
    values (message_id, to_room, who, message_text, clock_timestamp(), reply_to, about_work, assets, nextval('public.chat_steps')) on conflict (id) do nothing;
  if not exists (select 1 from public.chat_messages m where m.id = message_id and m.room_id = to_room and m.author_id = who) then
    raise exception 'This message cannot be saved.' using errcode = 'PT422';
  end if;
end $$;

create function public.react_to_message(message_id uuid, emoji text, is_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.chat_messages;
  room public.chat_rooms;
  people jsonb;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if emoji not in ('👍', '❤️', '✅', '👀') then raise exception 'This reaction does not exist.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon chat'));
  select * into old from public.chat_messages m where m.id = message_id for update;
  select * into room from public.chat_rooms r where r.id = old.room_id;
  if room.id is null or not private.may_enter(room) then raise exception 'This message is not here any more.' using errcode = 'PT422'; end if;
  people := coalesce(old.reactions -> emoji, '[]'::jsonb) - who::text;
  if is_on then people := people || to_jsonb(who::text); end if;
  update public.chat_messages m set step = nextval('public.chat_steps'),
    reactions = case when people = '[]'::jsonb then old.reactions - emoji else old.reactions || jsonb_build_object(emoji, people) end where m.id = message_id;
end $$;

create function public.mark_seen(seen_room text, seen_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  -- '@me' is the list of mentions. Nobody can read ahead of time.
  if seen_room <> '@me' and not exists (select 1 from public.chat_rooms r where r.id = seen_room and private.may_enter(r)) then return; end if;
  insert into public.chat_seen as s (person_id, room_id, at) values (who, seen_room, least(seen_at, now()))
    on conflict (person_id, room_id) do update set at = greatest(s.at, excluded.at);
end $$;

alter table public.pages enable row level security;
alter table public.page_comments enable row level security;
alter table public.calendar_dates enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_seen enable row level security;
revoke all on public.pages, public.page_comments, public.calendar_dates, public.chat_rooms, public.chat_messages, public.chat_seen from anon, authenticated;
revoke all on sequence public.chat_steps from anon, authenticated;
revoke all on function private.may_enter(public.chat_rooms) from public;
revoke all on function public.save_page(text, text, text, text, jsonb, integer), public.save_page_comment(uuid, text, text, text, uuid, text, boolean, integer),
  public.save_date(text, text, text, text, date, integer), public.remove_page(text), public.remove_date(text), public.open_channel(text, text, text),
  public.send_message(uuid, text, text, uuid, text, text[]), public.react_to_message(uuid, text, boolean), public.mark_seen(text, timestamptz) from public, anon;
grant execute on function private.is_staff_in(text), private.may_enter(public.chat_rooms) to authenticated;
grant execute on function public.save_page(text, text, text, text, jsonb, integer), public.save_page_comment(uuid, text, text, text, uuid, text, boolean, integer),
  public.save_date(text, text, text, text, date, integer), public.remove_page(text), public.remove_date(text), public.open_channel(text, text, text),
  public.send_message(uuid, text, text, uuid, text, text[]), public.react_to_message(uuid, text, boolean), public.mark_seen(text, timestamptz) to authenticated;
grant select on public.pages, public.page_comments, public.calendar_dates, public.chat_rooms, public.chat_messages, public.chat_seen to authenticated;

create policy "staff see the pages of their events" on public.pages for select to authenticated using (private.is_staff_in(scope_id));
create policy "read what is said about a page" on public.page_comments for select to authenticated using (page_id in (select p.id from public.pages p));
create policy "staff see the dates of their events" on public.calendar_dates for select to authenticated using (private.is_staff_in(scope_id));
create policy "see your channels and your own conversations" on public.chat_rooms for select to authenticated using (private.may_enter(chat_rooms));
create policy "read the rooms you may enter" on public.chat_messages for select to authenticated using (room_id in (select r.id from public.chat_rooms r));
create policy "see how far you have read" on public.chat_seen for select to authenticated using (person_id = (select private.me()));
