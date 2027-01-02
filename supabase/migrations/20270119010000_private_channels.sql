-- A channel can be private: then only the people in it see it, its messages and its files, as with a direct conversation. Not even administrators do.
-- Somebody who is taken out, or whose access to the event ends, loses all of it at once.

alter table public.chat_rooms add column is_private boolean not null default false, add constraint only_channels_are_private check (kind = 'channel' or not is_private);
create table public.chat_members (
  room_id text not null references public.chat_rooms (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  added_by uuid references public.people (id) on delete set null,
  at timestamptz not null default now(),
  primary key (room_id, person_id)
);
create index chat_members_by_person on public.chat_members (person_id);
-- A name that is taken would tell others that a private channel exists.
drop index public.one_channel_per_name;
create unique index one_channel_per_name on public.chat_rooms (scope_id, name) where kind = 'channel' and not is_private;

create or replace function private.may_enter(room public.chat_rooms) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case room.kind when 'channel' then private.is_staff_in(room.scope_id) and (not room.is_private or exists (select 1 from public.chat_members c where c.room_id = room.id and c.person_id = private.me()))
    else private.me() in (room.first_person, room.second_person) end, false)
$$;
-- The same question as private.is_staff_in, about somebody else.
create function private.person_is_staff(person uuid, scope text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people p where p.id = person and p.active and (p.is_admin
    or exists (select 1 from private.open_memberships m where m.person_id = p.id and m.preset_id in ('full', 'creative') and (m.scope_id = scope or scope = 'company'))))
$$;
create function private.let_into_channel(room public.chat_rooms, people uuid[], who uuid) returns void language plpgsql security definer set search_path = '' as $$
declare wrong uuid := (select x from unnest(people) x where not private.person_is_staff(x, room.scope_id) limit 1);
begin
  if wrong is not null then
    raise exception '% does not work in this event, so they cannot be in its channel.', coalesce((select p.name from public.people p where p.id = wrong), 'Somebody') using errcode = 'PT422';
  end if;
  insert into public.chat_members (room_id, person_id, added_by) select room.id, x, who from unnest(people) x on conflict do nothing;
  if (select count(*) from public.chat_members c where c.room_id = room.id) > 200 then raise exception 'This channel is full.' using errcode = 'PT422'; end if;
end $$;

-- As before, and `members` makes it private. Whoever makes it is always in it.
drop function public.open_channel(text, text, text);
create function public.open_channel(channel_id text, channel_name text, channel_scope text, members uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.chat_rooms;
  made boolean;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not exists (select 1 from public.scopes s where s.id = channel_scope) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  if not private.is_staff_in(channel_scope) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  if channel_id !~ '^[A-Za-z0-9-]{1,200}$' then raise exception 'This channel cannot be saved.' using errcode = 'PT422'; end if;
  insert into public.chat_rooms (id, kind, name, scope_id, created_by, is_private) values (channel_id, 'channel', channel_name, channel_scope, who, members is not null) on conflict do nothing;
  made := found;
  select * into old from public.chat_rooms r where r.id = channel_id;
  if old.id is null then raise exception 'There is already a channel with this name.' using errcode = 'PT422'; end if;
  if old.created_by is distinct from who or old.name <> channel_name or old.scope_id <> channel_scope or old.is_private <> (members is not null) then raise exception 'This channel cannot be saved.' using errcode = 'PT422'; end if;
  -- Sent twice after a lost answer: by then somebody may have been taken out again.
  if made and old.is_private then perform private.let_into_channel(old, array_append(members, who), who); end if;
end $$;

-- Everybody in the channel may bring somebody in, and may leave. Whoever made it takes others out. When they are gone, everybody in it may.
create function public.change_channel_people(channel_id text, add_people uuid[], remove_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  room public.chat_rooms;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon chat'));
  select * into room from public.chat_rooms r where r.id = channel_id;
  if room.id is null or not room.is_private or not private.may_enter(room) then raise exception 'You do not belong to this conversation.' using errcode = 'PT403'; end if;
  if room.created_by is distinct from who and exists (select 1 from unnest(remove_people) x where x <> who)
    and exists (select 1 from public.chat_members c where c.room_id = room.id and c.person_id = room.created_by) and private.person_is_staff(room.created_by, room.scope_id) then
    raise exception 'Only the person who made this channel can take others out.' using errcode = 'PT403';
  end if;
  perform private.let_into_channel(room, add_people, who);
  delete from public.chat_members c where c.room_id = room.id and c.person_id = any (remove_people);
  if not exists (select 1 from public.chat_members c where c.room_id = room.id) then raise exception 'You are the last one here. Add somebody before you leave.' using errcode = 'PT422'; end if;
end $$;

-- The list of personal data shows administrators that such a message exists, and not what it says or where.
do $$
declare def text := pg_get_functiondef('private.person_rows()'::regprocedure);
begin
  if array_length(string_to_array(def, 'case when r.kind = ''dm'' then'), 1) is distinct from 3 then raise exception 'person_rows changed'; end if;
  execute replace(def, 'case when r.kind = ''dm'' then', 'case when r.kind = ''dm'' or r.is_private then');
end $$;

alter table public.chat_members enable row level security;
revoke all on public.chat_members from anon, authenticated;
grant select on public.chat_members to authenticated;
create policy "see who is in your channels" on public.chat_members for select to authenticated using (room_id in (select r.id from public.chat_rooms r));
revoke all on all functions in schema private from public;
revoke all on function public.open_channel(text, text, text, uuid[]), public.change_channel_people(text, uuid[], uuid[]) from public, anon;
grant execute on function public.open_channel(text, text, text, uuid[]), public.change_channel_people(text, uuid[], uuid[]) to authenticated;
