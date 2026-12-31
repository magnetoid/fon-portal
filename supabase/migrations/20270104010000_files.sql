-- Files that people upload. The bytes are in a private folder of the portal server, and here is who may open them.
-- A file has an address in the portal, and records keep that address where they would keep any other link. So a file follows its record:
-- whoever may read the address in at least one record may open it. Until a record has it, only the person who uploaded it can.

create table public.files (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and length(name) <= 200),
  size bigint not null check (size between 1 and 209715200),
  type text check (length(type) <= 200),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  made_by uuid references public.people (id) on delete set null,
  -- Somebody outside FoN.
  guest_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Empty while it is still arriving.
  ready_at timestamptz,
  check (ready_at is null or (type is not null and sha256 is not null))
);
create index files_by_person on public.files (made_by);
create index files_by_guest on public.files (guest_id);
create table public.file_uses (
  file_id uuid not null references public.files (id) on delete cascade,
  place text not null check (place in ('business', 'record', 'work', 'work comment', 'page', 'page comment', 'message')),
  record_id text not null,
  primary key (file_id, place, record_id)
);
create index file_uses_by_record on public.file_uses (place, record_id);

/* ---------- Who may open a file ---------- */

create function private.no_file() returns void language plpgsql immutable set search_path = '' as $$
begin raise exception 'This file is not here, or you do not have access to it.' using errcode = 'PT404'; end $$;

create function private.may_open_file(f public.files) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  who uuid := private.me();
  business text[];
begin
  if who is null or f.ready_at is null then return false; end if;
  if not exists (select 1 from public.file_uses u where u.file_id = f.id) then return f.made_by is not distinct from who; end if;
  -- The same function that fills the screens, so a link that is hidden there opens nothing here.
  business := array(select u.record_id from public.file_uses u where u.file_id = f.id and u.place = 'business');
  if cardinality(business) > 0 and position('/files/' || f.id in public.my_business(business)::text) > 0 then return true; end if;
  return exists (select 1 from public.file_uses u join public.work w on w.id = u.record_id where u.file_id = f.id and u.place = 'work' and private.can_open(w.scope_id))
    or exists (select 1 from public.file_uses u join public.work_comments c on c.id::text = u.record_id join public.work w on w.id = c.work_id where u.file_id = f.id and u.place = 'work comment' and private.can_open(w.scope_id))
    or exists (select 1 from public.file_uses u join public.pages p on p.id = u.record_id where u.file_id = f.id and u.place = 'page' and private.is_staff_in(p.scope_id))
    or exists (select 1 from public.file_uses u join public.page_comments c on c.id::text = u.record_id join public.pages p on p.id = c.page_id where u.file_id = f.id and u.place = 'page comment' and private.is_staff_in(p.scope_id))
    or exists (select 1 from public.file_uses u join public.records r on r.kind || ':' || r.id = u.record_id where u.file_id = f.id and u.place = 'record' and private.may_read_record(r.kind, r.scope_id, r.data, r.created_by))
    or exists (select 1 from public.file_uses u join public.chat_messages m on m.id::text = u.record_id join public.chat_rooms r on r.id = m.room_id where u.file_id = f.id and u.place = 'message' and private.may_enter(r));
end $$;

-- Runs before every change of a record that can hold an address, so what somebody may open is still decided on what was there.
-- Without the check, a copied address in a record of your own would open the file. It also counts how often the record says it: part of a record can be hidden.
create function private.note_files() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  what constant text := tg_argv[0];
  row_now jsonb := to_jsonb(new);
  row_was text := case when tg_op = 'UPDATE' then to_jsonb(old)::text end;
  key text := case when what in ('business', 'record') then (row_now ->> 'kind') || ':' || (row_now ->> 'id') else row_now ->> 'id' end;
  has uuid[] := array(select distinct m[1]::uuid from regexp_matches(row_now::text, '/files/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'g') m);
  contact text := nullif(current_setting('fon.contact', true), '');
  who uuid := private.me();
  f public.files;
begin
  delete from public.file_uses u where u.place = what and u.record_id = key and not u.file_id = any (has);
  for f in select x.* from public.files x where x.id = any (has) and (regexp_count(row_now::text, '/files/' || x.id) > regexp_count(row_was, '/files/' || x.id)
    or not exists (select 1 from public.file_uses u where u.file_id = x.id and u.place = what and u.record_id = key)) loop
    if f.ready_at is null or not coalesce(case when who is not null then f.made_by = who or private.may_open_file(f)
      when contact is not null then f.guest_id = private.guest_of(private.mail_of(contact)) end, false) then
      raise exception 'You cannot use the file “%” here. Upload it again, or paste another link.', f.name using errcode = 'PT403';
    end if;
    insert into public.file_uses (file_id, place, record_id) values (f.id, what, key) on conflict do nothing;
  end loop;
  return new;
end $$;
create trigger note_files before insert or update on public.business_records for each row execute function private.note_files('business');
create trigger note_files before insert or update on public.records for each row execute function private.note_files('record');
create trigger note_files before insert or update on public.work for each row execute function private.note_files('work');
create trigger note_files before insert or update on public.work_comments for each row execute function private.note_files('work comment');
create trigger note_files before insert or update on public.pages for each row execute function private.note_files('page');
create trigger note_files before insert or update on public.page_comments for each row execute function private.note_files('page comment');
create trigger note_files before insert on public.chat_messages for each row execute function private.note_files('message');

create function private.forget_files() returns trigger language plpgsql security definer set search_path = '' as $$
declare row_was jsonb := to_jsonb(old);
begin
  delete from public.file_uses u where u.place = tg_argv[0] and u.record_id = case when tg_argv[0] in ('business', 'record') then (row_was ->> 'kind') || ':' || (row_was ->> 'id') else row_was ->> 'id' end;
  return null;
end $$;
create trigger forget_files after delete on public.business_records for each row execute function private.forget_files('business');
create trigger forget_files after delete on public.records for each row execute function private.forget_files('record');
create trigger forget_files after delete on public.work for each row execute function private.forget_files('work');
create trigger forget_files after delete on public.work_comments for each row execute function private.forget_files('work comment');
create trigger forget_files after delete on public.pages for each row execute function private.forget_files('page');
create trigger forget_files after delete on public.page_comments for each row execute function private.forget_files('page comment');
create trigger forget_files after delete on public.chat_messages for each row execute function private.forget_files('message');

-- As before, and it says for whom, so that the trigger above knows whose files these may be.
create or replace function private.keep_outside(k text, key text, place text, new_data jsonb, contact text) returns integer language plpgsql security definer set search_path = '' as $$
declare before jsonb; made integer;
begin
  perform set_config('fon.contact', coalesce(contact, ''), true);
  select b.data into before from public.business_records b where b.kind = k and b.id = key for update;
  insert into public.business_records as b (kind, id, scope_id, data) values (k, key, place, new_data)
    on conflict (kind, id) do update set data = excluded.data, version = b.version + 1, updated_at = now(), updated_by = null returning b.version into made;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after, outsider) values (null, place, k, key, before, new_data, contact);
  perform set_config('fon.contact', '', true);
  return made;
end $$;

/* ---------- Uploading ---------- */

-- Also names the unfinished uploads of yesterday that are gone now, so that the server can remove what arrived of them.
create function private.start_file(name text, size bigint, person uuid, guest uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare made uuid; old uuid[];
begin
  if coalesce(btrim(name), '') = '' or length(name) > 200 then raise exception 'This file needs a shorter name.' using errcode = 'PT422'; end if;
  if size is null or size < 1 then raise exception 'This file is empty.' using errcode = 'PT422'; end if;
  if size > 209715200 then raise exception 'This file is larger than 200 MB. Put it in Google Drive and paste its link.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon files'));
  with gone as (delete from public.files f where f.ready_at is null and f.created_at < now() - interval '1 day' returning f.id) select coalesce(array_agg(g.id), '{}') into old from gone g;
  if (select count(*) from public.files f where f.ready_at is null and (f.made_by = person or f.guest_id = guest)) >= 20 then raise exception 'Too many uploads are not finished yet. Finish them, or try again tomorrow.' using errcode = 'PT429'; end if;
  if guest is not null and (select coalesce(sum(f.size), 0) from public.files f where f.guest_id = guest) + size > 1073741824 then raise exception 'You have sent 1 GB already. Ask your FoN contact how to send more.' using errcode = 'PT422'; end if;
  if (select coalesce(sum(f.size), 0) from public.files f) + size > 10737418240 then raise exception 'The file storage of the portal is full. Paste a link instead, and tell an administrator.' using errcode = 'PT422'; end if;
  insert into public.files (name, size, made_by, guest_id) values (btrim(name), size, person, guest) returning id into made;
  return jsonb_build_object('id', made, 'old', to_jsonb(old));
end $$;
create function private.coming_file(file uuid, person uuid, guest uuid) returns public.files language plpgsql stable security definer set search_path = '' as $$
declare f public.files;
begin
  select * into f from public.files x where x.id = file and x.ready_at is null and (x.made_by = person or x.guest_id = guest);
  if f.id is null then perform private.no_file(); end if;
  return f;
end $$;
create function private.finish_file(file uuid, kind text, hash text, person uuid, guest uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.coming_file(file, person, guest);
  update public.files f set type = kind, sha256 = hash, ready_at = now() where f.id = file;
end $$;
create function private.staff() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if; return private.me(); end $$;
create function private.guest_with_work(guest uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare mail text := private.guest_mail(guest);
begin
  if mail is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not exists (select 1 from private.site_records('access') x where private.mail_of(x.data ->> 'contactId') = mail and private.is_open(x.data)) then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
  return mail;
end $$;

create function public.start_file(name text, size bigint) returns jsonb language sql security definer set search_path = '' as $$ select private.start_file(name, size, private.staff(), null) $$;
create function public.coming_file(file uuid) returns jsonb language sql stable security definer set search_path = '' as $$ select jsonb_build_object('name', f.name, 'size', f.size) from private.coming_file(file, private.staff(), null) f $$;
create function public.finish_file(file uuid, kind text, hash text) returns void language sql security definer set search_path = '' as $$ select private.finish_file(file, kind, hash, private.staff(), null) $$;
create function public.open_file(file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.files;
begin
  perform private.staff();
  select * into f from public.files x where x.id = file;
  if f.id is null or not private.may_open_file(f) then perform private.no_file(); end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size);
end $$;

create function public.outside_start_file(guest uuid, name text, size bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform private.guest_with_work(guest); return private.start_file(name, size, null, guest); end $$;
create function public.outside_coming_file(guest uuid, file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.files;
begin perform private.guest_with_work(guest); f := private.coming_file(file, null, guest); return jsonb_build_object('name', f.name, 'size', f.size); end $$;
create function public.outside_finish_file(guest uuid, file uuid, kind text, hash text) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.guest_with_work(guest); perform private.finish_file(file, kind, hash, null, guest); end $$;
-- "own" is an upload that no record has yet. For everything else the server also looks whether the portal of this person shows it.
create function public.outside_open_file(guest uuid, file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  mail text := private.guest_with_work(guest);
  f public.files;
  own boolean;
begin
  select * into f from public.files x where x.id = file and x.ready_at is not null;
  own := f.guest_id is not distinct from guest and not exists (select 1 from public.file_uses u where u.file_id = f.id);
  if f.id is null or not (own or position('/files/' || f.id in private.outside_sources(mail)::text) > 0) then perform private.no_file(); end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size, 'own', own);
end $$;

/* ---------- Who may use the API ---------- */

alter table public.files enable row level security;
alter table public.file_uses enable row level security;
revoke all on public.files, public.file_uses from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.start_file(text, bigint), public.coming_file(uuid), public.finish_file(uuid, text, text), public.open_file(uuid),
  public.outside_start_file(uuid, text, bigint), public.outside_coming_file(uuid, uuid), public.outside_finish_file(uuid, uuid, text, text), public.outside_open_file(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_file(text, bigint), public.coming_file(uuid), public.finish_file(uuid, text, text), public.open_file(uuid) to authenticated;
grant execute on function public.outside_start_file(uuid, text, bigint), public.outside_coming_file(uuid, uuid), public.outside_finish_file(uuid, uuid, text, text), public.outside_open_file(uuid, uuid) to fon_outside;
