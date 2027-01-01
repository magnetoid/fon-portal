-- Links with which people outside read a published copy of a page. Staff of the event see them, and whoever may share changes them.
create table public.page_links (
  id text primary key check (id ~ '^[a-z][a-z0-9]{6}$'),
  page_id text not null references public.pages (id) on delete cascade,
  audience text not null check (btrim(audience) <> '' and length(audience) <= 500),
  channel text not null check (length(channel) <= 80),
  download boolean not null,
  until date,
  -- What they read: {n, title, blocks, by, at}.
  copy jsonb not null check (jsonb_typeof(copy) = 'object' and length(copy::text) < 450000),
  revoked jsonb check (jsonb_typeof(revoked) = 'object'),
  log jsonb not null check (jsonb_typeof(log) = 'array'),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  -- Whoever has the address opens it. Here is only its hash. A new address ends the one before.
  key_hash text unique check (key_hash ~ '^[0-9a-f]{64}$')
);
create index page_links_by_page on public.page_links (page_id);
alter table public.page_links enable row level security;
revoke all on public.page_links from public, anon, authenticated, fon_outside;
grant select (id, page_id, audience, channel, download, until, copy, revoked, log, version, created_at, created_by) on public.page_links to authenticated;
create policy "see who reads the pages of your events" on public.page_links for select to authenticated using (page_id in (select p.id from public.pages p));

-- Sharing belongs to the module of the page. A page without one follows any function that the person may share.
create function private.may_share_page(place text, in_module text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff_in(place) and exists (select 1 from public.portal_functions f where (in_module = '' or f.module = in_module) and private.has_right(place, f.name, 'share'))
$$;
create function public.save_page_link(link_id text, on_page text, for_whom text, used_for text, may_download boolean, last_day date, n integer, copy_title text, copy_blocks jsonb, is_off boolean, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  who uuid := private.me();
  p public.pages;
  old public.page_links;
  saved public.page_links;
  stamp jsonb := jsonb_build_object('by', private.me(), 'at', private.stamp_now());
  lines jsonb := '[]'::jsonb;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select * into p from public.pages x where x.id = on_page for share;
  select * into old from public.page_links x where x.id = link_id for update;
  if p.id is null then
    if seen_version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
    raise exception 'Its page is not saved yet.' using errcode = 'PT424';
  end if;
  if not private.may_share_page(p.scope_id, p.module) or (old.id is not null and old.page_id <> on_page) then raise exception 'You may not share this page.' using errcode = 'PT403'; end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if old.revoked is not null then raise exception 'This link was switched off. Make a new one.' using errcode = 'PT422'; end if;
  if (old.id is null or old.until is distinct from last_day) and last_day < private.today() then raise exception 'Pick a day that has not passed.' using errcode = 'PT422'; end if;
  if used_for = '' and exists (select 1 from jsonb_array_elements(copy_blocks) b where coalesce(b ->> 'assetId', '') <> '') then raise exception 'This page has files. Choose what they are used for.' using errcode = 'PT422'; end if;
  saved := old;
  if old.id is null then
    if n <> 1 or is_off then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    lines := lines || jsonb_build_array(jsonb_build_object('text', 'Link made with version 1') || stamp);
  elsif n = (old.copy ->> 'n')::integer then
    if old.copy -> 'blocks' is distinct from copy_blocks or old.copy ->> 'title' is distinct from copy_title then raise exception 'What they read has a new number each time.' using errcode = 'PT422'; end if;
  elsif n = (old.copy ->> 'n')::integer + 1 then
    lines := lines || jsonb_build_array(jsonb_build_object('text', format('Version %s published', n)) || stamp);
  else raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  if old.id is null or n > (old.copy ->> 'n')::integer then saved.copy := jsonb_build_object('n', n, 'title', copy_title, 'blocks', copy_blocks) || stamp; end if;
  if old.id is not null and (old.audience, old.channel, old.download) is distinct from (btrim(for_whom), used_for, may_download) or (old.id is not null and old.until is distinct from last_day) then
    lines := lines || jsonb_build_array(jsonb_build_object('text', 'Terms changed') || stamp); end if;
  if is_off then saved.revoked := stamp; lines := lines || jsonb_build_array(jsonb_build_object('text', 'Switched off') || stamp); end if;
  insert into public.page_links as l (id, page_id, audience, channel, download, until, copy, revoked, log, version, created_by)
    values (link_id, on_page, btrim(for_whom), used_for, may_download, last_day, saved.copy, saved.revoked, coalesce(old.log, '[]'::jsonb) || lines, seen_version + 1, who)
    on conflict (id) do update set audience = excluded.audience, channel = excluded.channel, download = excluded.download, until = excluded.until, copy = excluded.copy, revoked = excluded.revoked, log = excluded.log, version = excluded.version
    returning * into saved;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, p.scope_id, 'page-link', link_id, case when old.id is not null then to_jsonb(old) - 'key_hash' end, to_jsonb(saved) - 'key_hash');
  return saved.version;
end $$;
create function public.make_page_link(link_id text, hash text) returns void language plpgsql security definer set search_path = '' as $$
declare
  l public.page_links;
  p public.pages;
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if hash !~ '^[0-9a-f]{64}$' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  select * into l from public.page_links x where x.id = link_id for update;
  select * into p from public.pages x where x.id = l.page_id;
  if l.id is null then raise exception 'This is not saved yet. Try again in a moment.' using errcode = 'PT424'; end if;
  if not private.may_share_page(p.scope_id, p.module) then raise exception 'You may not share this page.' using errcode = 'PT403'; end if;
  if l.revoked is not null or l.until < private.today() then raise exception 'This link has ended. Make a new one.' using errcode = 'PT422'; end if;
  update public.page_links x set key_hash = hash where x.id = link_id;
end $$;

/* ---------- For people outside ---------- */

create function private.open_page_link(hash text) returns public.page_links language sql stable security definer set search_path = '' as $$
  select l.* from public.page_links l where l.key_hash = hash and l.revoked is null and (l.until is null or l.until >= private.today())
$$;
-- The version of a file that a page shows: the chosen one, or the newest that is approved.
create function private.version_on_page(block jsonb) returns integer language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(block -> 'pin') = 'number' and (block ->> 'pin')::integer > 0 then (block ->> 'pin')::integer
    else (select max(v.n)::integer from public.business_records f cross join jsonb_array_elements(f.data -> 'versions') with ordinality v(x, n) where f.kind = 'mediafile' and f.id = block ->> 'assetId' and v.x -> 'review' ->> 'answer' = 'approved') end
$$;
-- The files in the copy that may leave now. What is held back is not even named.
create function private.page_link_files(l public.page_links) returns table (asset text, n integer) language sql stable security definer set search_path = '' as $$
  select q.asset, q.n from (select b ->> 'assetId' as asset, private.version_on_page(b) as n from jsonb_array_elements(l.copy -> 'blocks') b where coalesce(b ->> 'assetId', '') <> '') q
  where q.n is not null and private.file_problem(q.asset, q.n, (select p.scope_id from public.pages p where p.id = l.page_id), l.channel) = ''
$$;
-- As in 20270107010000_guide_links.sql, and now also pages.
create or replace function public.outside_link(hash text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l public.page_links := private.open_page_link(hash);
  b public.business_records;
  g public.business_records;
begin
  if l.id is not null then
    return jsonb_build_object('kind', 'page', 'version', l.version, 'names', '[]'::jsonb, 'scope', (select p.scope_id from public.pages p where p.id = l.page_id),
      'record', jsonb_build_object('id', l.id, 'channel', l.channel, 'download', l.download, 'until', l.until, 'copy', l.copy, 'revoked', null),
      'files', (select coalesce(jsonb_agg(f.data), '[]'::jsonb) from private.site_records('mediafile') f where f.id in (select x.asset from private.page_link_files(l) x)));
  end if;
  b := private.linked(hash);
  if b.kind = 'guidelink' then
    select * into g from public.business_records x where x.kind = 'guide' and x.id = b.data ->> 'guideId';
    return jsonb_build_object('kind', b.kind, 'version', b.version, 'record', b.data, 'guide', g.data, 'held', private.guide_held(g), 'files', '[]'::jsonb, 'names', '[]'::jsonb,
      'episode', (select s.name from public.scopes s where s.id = g.scope_id),
      'newer', (select jsonb_build_object('n', x.data -> 'n', 'at', x.data -> 'at') from private.site_records('guide') x where x.data ->> 'pageId' = g.data ->> 'pageId' and (x.data ->> 'n')::integer > (g.data ->> 'n')::integer order by (x.data ->> 'n')::integer desc limit 1));
  end if;
  return jsonb_build_object('kind', b.kind, 'version', b.version, 'record', b.data,
    'files', case when b.kind = 'mediashare' then (select coalesce(jsonb_agg(f.data), '[]'::jsonb) from private.site_records('mediafile') f where f.id in (select q ->> 'assetId' from jsonb_array_elements(b.data -> 'refs') q)) else '[]'::jsonb end,
    'names', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)), '[]'::jsonb) from public.people p where p.id::text = b.data ->> 'ownerId'));
end $$;
create or replace function public.outside_link_file(hash text, file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l public.page_links := private.open_page_link(hash);
  b public.business_records;
  g public.business_records;
  f public.files;
  part text := '/files/' || file;
begin
  select * into f from public.files x where x.id = file and x.ready_at is not null;
  if l.id is not null then
    -- Without the right to download, the small picture only.
    if f.id is null or not exists (select 1 from private.page_link_files(l) x join public.business_records a on a.kind = 'mediafile' and a.id = x.asset cross join lateral (select a.data -> 'versions' -> (x.n - 1) as v) q
      where (l.download and position(part in q.v ->> 'link') > 0) or (position(part in coalesce(q.v ->> 'preview', '')) > 0 and (l.download or position(part in q.v ->> 'link') = 0))) then perform private.no_file(); end if;
    return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size);
  end if;
  b := private.linked(hash);
  if f.id is null or b.kind not in ('mediashare', 'guidelink') then perform private.no_file(); end if;
  if b.kind = 'guidelink' then
    select * into g from public.business_records x where x.kind = 'guide' and x.id = b.data ->> 'guideId';
    -- Without the right to download, the small picture only. An original that is its own picture stays closed too.
    if not exists (select 1 from jsonb_array_elements(g.data -> 'files') x where not private.guide_held(g) ? (x ->> 'assetId' || ' ' || (x ->> 'n'))
      and ((b.data -> 'download' = 'true'::jsonb and position(part in x ->> 'link') > 0) or (position(part in x ->> 'preview') > 0 and (b.data -> 'download' = 'true'::jsonb or position(part in x ->> 'link') = 0)))) then perform private.no_file(); end if;
  elsif not exists (select 1 from private.site_records('mediafile') a where a.id in (select q ->> 'assetId' from jsonb_array_elements(b.data -> 'refs') q) and position(part in (a.data -> 'versions')::text) > 0) then perform private.no_file(); end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size);
end $$;

revoke all on all functions in schema private from public;
revoke all on function public.save_page_link(text, text, text, text, boolean, date, integer, text, jsonb, boolean, integer), public.make_page_link(text, text) from public, anon;
grant execute on function public.save_page_link(text, text, text, text, boolean, date, integer, text, jsonb, boolean, integer), public.make_page_link(text, text) to authenticated;
