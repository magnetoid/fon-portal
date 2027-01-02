-- The words inside uploaded files, page by page, so that the search finds them. The server of the portal reads each file once, after the upload.
-- Nothing here decides who may see a word: every search asks again whether this person may open the file. A file that cannot be read still opens as before.

create table public.file_reads (
  file_id uuid primary key references public.files (id) on delete cascade,
  -- "part" is a very long file, of which only the beginning is here. "none" has no text inside, as a picture or a scan.
  state text not null check (state in ('reading', 'ready', 'part', 'none', 'failed')),
  tries integer not null default 1,
  at timestamptz not null default now()
);
create table public.file_passages (
  file_id uuid not null references public.files (id) on delete cascade,
  n integer not null check (n >= 0),
  -- "Page 3", "Slide 2" or the name of a sheet. Empty where a file has no such parts.
  label text not null check (length(label) <= 200),
  text text not null check (length(text) <= 4000),
  words tsvector not null,
  primary key (file_id, n)
);
create index file_passages_words on public.file_passages using gin (words);

-- Small letters without accents, and only letters and numbers, so that "conceicao" finds "Conceição".
create function private.plain_words(x text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(normalize(coalesce(x, ''), nfkd)), U&'[\0300-\036F\064B-\065F]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))
$$;

/* ---------- Reading, by the server ---------- */

-- The next file that nobody has read. A file that stops the server three times is left alone.
create function public.outside_next_file() returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.files;
begin
  update public.file_reads r set state = 'failed' where r.state = 'reading' and r.tries >= 3 and r.at < now() - interval '10 minutes';
  select x.* into f from public.files x left join public.file_reads r on r.file_id = x.id
    where x.ready_at is not null and (r.file_id is null or (r.state = 'reading' and r.at < now() - interval '10 minutes')) order by x.ready_at limit 1 for update of x skip locked;
  if f.id is null then return null; end if;
  insert into public.file_reads as r (file_id, state) values (f.id, 'reading') on conflict (file_id) do update set tries = r.tries + 1, at = now();
  return jsonb_build_object('id', f.id, 'type', f.type);
end $$;
-- In pieces, because one request cannot hold a long file. The last one says how it ended.
create function public.outside_keep_text(file uuid, passages jsonb, ended text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.file_reads r join public.files f on f.id = r.file_id where r.file_id = file and r.state = 'reading' for update;
  -- Deleted in the meantime.
  if not found then return; end if;
  if passages -> 0 ->> 'n' = '0' or ended in ('none', 'failed') then delete from public.file_passages p where p.file_id = file; end if;
  insert into public.file_passages (file_id, n, label, text, words)
    select file, x.n, x.label, x.text, to_tsvector('pg_catalog.simple', private.plain_words(x.text)) from jsonb_to_recordset(passages) x (n integer, label text, text text) on conflict (file_id, n) do nothing;
  if ended is not null then update public.file_reads r set state = ended, at = now() where r.file_id = file; end if;
end $$;

/* ---------- Searching, by staff ---------- */

-- The best place in each file with all the words, and files whose name has them. At most ten, and only what this person may open right now.
create function public.search_files(looking_for text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q tsquery;
  hit record;
  f public.files;
  found_files jsonb := '[]';
begin
  perform private.staff();
  select string_agg(quote_literal(w) || ':*', ' & ')::tsquery into q from (select w from regexp_split_to_table(private.plain_words(left(looking_for, 200)), ' ') w where w <> '' limit 8) words;
  if q is null or length(private.plain_words(looking_for)) < 2 then return found_files; end if;
  for hit in
    select b.file_id, b.n from (select distinct on (a.file_id) a.file_id, a.n, a.rank from (
        select p.file_id, p.n, ts_rank(p.words, q) as rank from public.file_passages p where p.words @@ q
        union all select x.id, null, 2 from public.files x where x.ready_at is not null and to_tsvector('pg_catalog.simple', private.plain_words(x.name)) @@ q
      ) a order by a.file_id, a.n is null, a.rank desc, a.n) b join public.files y on y.id = b.file_id order by b.rank desc, y.created_at desc limit 500
  loop
    select * into f from public.files x where x.id = hit.file_id;
    continue when not private.may_open_file(f);
    found_files := found_files || (select jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'state', coalesce((select r.state from public.file_reads r where r.file_id = f.id), 'reading'), 'label', p.label, 'text', p.text)
      from (select 1) one left join public.file_passages p on p.file_id = hit.file_id and p.n = hit.n);
    exit when jsonb_array_length(found_files) >= 10;
  end loop;
  return found_files;
end $$;

-- Whether the words of one file can be found. With `again`, a file that could not be read is tried once more.
create function public.file_text_state(file uuid, again boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare f public.files;
begin
  perform private.staff();
  select * into f from public.files x where x.id = file;
  if f.id is null or not private.may_open_file(f) then perform private.no_file(); end if;
  if again then delete from public.file_reads r where r.file_id = file and r.state = 'failed'; end if;
  return coalesce((select r.state from public.file_reads r where r.file_id = file), 'reading');
end $$;

alter table public.file_reads enable row level security;
alter table public.file_passages enable row level security;
revoke all on public.file_reads, public.file_passages from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.outside_next_file(), public.outside_keep_text(uuid, jsonb, text), public.search_files(text), public.file_text_state(uuid, boolean) from public, anon, authenticated;
grant execute on function public.outside_next_file(), public.outside_keep_text(uuid, jsonb, text) to fon_outside;
grant execute on function public.search_files(text), public.file_text_state(uuid, boolean) to authenticated;
