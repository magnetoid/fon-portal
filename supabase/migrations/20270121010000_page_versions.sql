-- Earlier versions of a page, and bringing one back. The history already keeps how a page was before each person's turn (save_page), so this only opens it to
-- everybody who may read the page. What was written while the page stood in an event they cannot open stays out.

create function private.page_version(on_page text, line bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select c.before from public.record_changes c join public.pages p on p.id = c.record_id
  where c.id = line and c.kind = 'page' and c.record_id = on_page and c.before is not null and private.is_staff_in(p.scope_id) and private.is_staff_in(c.before ->> 'scope_id')
$$;

-- The newest first. Each one with who wrote it and when they stopped.
create function public.page_versions(on_page text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.pages;
begin
  perform private.staff();
  select * into p from public.pages x where x.id = on_page;
  if p.id is null or not private.is_staff_in(p.scope_id) then raise exception 'This page is not here any more.' using errcode = 'PT404'; end if;
  return jsonb_build_object('version', p.version, 'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'n', (v.b ->> 'version')::integer, 'at', v.b ->> 'updated_at', 'title', v.b ->> 'title',
      'by', coalesce((select w.name from public.people w where w.id = (v.b ->> 'updated_by')::uuid), '')) order by v.id desc), '[]')
    from (select c.id, c.before as b from public.record_changes c where c.kind = 'page' and c.record_id = on_page and c.before is not null and private.is_staff_in(c.before ->> 'scope_id') order by c.id desc limit 100) v));
end $$;

create function public.read_page_version(on_page text, line bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare was jsonb := private.page_version(on_page, line);
begin
  perform private.staff();
  if was is null then raise exception 'This version is not here any more.' using errcode = 'PT404'; end if;
  return jsonb_build_object('title', was -> 'title', 'blocks', was -> 'blocks');
end $$;

-- Only the title and the text come back. The event, the module, the comments and the links for people outside stay as they are now.
-- How the page is now always goes into the history first, so this can be undone in the same way.
create function public.restore_page(on_page text, line bigint, seen_version integer) returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.staff();
  was jsonb;
  old public.pages;
begin
  perform pg_advisory_xact_lock(hashtext('fon page ' || on_page));
  select * into old from public.pages p where p.id = on_page for update;
  was := private.page_version(on_page, line);
  if was is null then raise exception 'This version is not here any more.' using errcode = 'PT404'; end if;
  if old.version <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before) values (who, old.scope_id, 'page', on_page, to_jsonb(old));
  -- A file that was taken off the page comes back with it, whoever uploaded it. Everybody who read that version could open it.
  insert into public.file_uses (file_id, place, record_id) select f.id, 'page', on_page from public.files f
    where f.ready_at is not null and f.id in (select m[1]::uuid from regexp_matches((was -> 'blocks')::text, '/files/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'g') m) on conflict do nothing;
  update public.pages p set title = was ->> 'title', blocks = was -> 'blocks', version = p.version + 1, updated_at = now(), updated_by = who where p.id = on_page;
  return old.version + 1;
end $$;

revoke all on all functions in schema private from public;
revoke all on function public.page_versions(text), public.read_page_version(text, bigint), public.restore_page(text, bigint, integer) from public, anon;
grant execute on function public.page_versions(text), public.read_page_version(text, bigint), public.restore_page(text, bigint, integer) to authenticated;
