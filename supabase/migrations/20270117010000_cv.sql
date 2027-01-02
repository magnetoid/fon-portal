-- A CV with an application. Somebody without an account sends it from a job page, a candidate from their portal, and a colleague for somebody else.
-- It hangs on the application, so only the hiring team opens it, and it goes when the application is deleted.

create function private.cv_ticket(hash text) returns text language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'This upload does not exist.' using errcode = 'PT404'; end if;
  return 'cv:' || hash;
end $$;
create function private.no_open_job(job text) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from private.site_records('vacancy') v where lower(v.data ->> 'code') = lower(job) and v.data ->> 'state' = 'open' and coalesce(v.data ->> 'closes', '9999') >= private.today()::text)
$$;
-- The browser of the visitor keeps a secret, and here is only its hash. Nobody can open the file with it: it is only for sending.
create function public.cv_start(hash text, job text, name text, size bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ticket text := private.cv_ticket(hash);
begin
  if private.no_open_job(job) then raise exception 'This role does not take applications now.' using errcode = 'PT422'; end if;
  if coalesce(name, '') !~* '[.](pdf|docx?|odt|jpe?g|png)$' then raise exception 'Choose a PDF, a Word file or a picture.' using errcode = 'PT422'; end if;
  if size > 20971520 then raise exception 'This file is larger than 20 MB. Send a smaller one.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon files'));
  if (select count(*) from public.files f where f.intake_id = ticket) >= 10 then raise exception 'That was a lot of files. Send the application without a CV, or write to us.' using errcode = 'PT429'; end if;
  -- Files that no application has, from everybody together. Without this, strangers could fill the disk.
  if (select coalesce(sum(f.size), 0) from public.files f where f.intake_id like 'cv:%' and not exists (select 1 from public.file_uses u where u.file_id = f.id)) + size > 1073741824 then
    raise exception 'We cannot take files right now. Send the application without a CV, and add a link to it.' using errcode = 'PT429'; end if;
  return private.start_file(name, size, null, null, ticket);
end $$;
create function public.cv_coming(hash text, file uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', f.name, 'size', f.size) from private.coming_file(file, null, null, private.cv_ticket(hash)) f
$$;
create function public.cv_finish(hash text, file uuid, kind text, hash256 text) returns void language sql security definer set search_path = '' as $$
  select private.finish_file(file, kind, hash256, null, null, private.cv_ticket(hash))
$$;

create or replace function public.apply_for_job(job text, form jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare
  v public.business_records;
  person text;
  app public.business_records;
  mail text := lower(btrim(coalesce(form ->> 'email', '')));
  key text;
  stamp text := private.stamp_now();
  ticket text;
  cv text := '';
begin
  if jsonb_typeof(form) is distinct from 'object' or length(form::text) > 60000 or coalesce(jsonb_typeof(form -> 'answers'), '') <> 'array' then raise exception 'This is not complete, or it is too long.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon business'));
  select * into v from public.business_records b where b.kind = 'vacancy' and not b.data ? 'removed' and lower(b.data ->> 'code') = lower(job);
  if v.id is null or v.data ->> 'state' <> 'open' or coalesce(v.data ->> 'closes', '9999') < private.today()::text then raise exception 'This role does not take applications now.' using errcode = 'PT422'; end if;
  if btrim(coalesce(form ->> 'name', '')) = '' then raise exception 'Enter a name.' using errcode = 'PT422'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(mail) > 320 or length(form ->> 'name') > 500 or length(coalesce(form ->> 'phone', '')) > 500 then raise exception 'Enter a full email address.' using errcode = 'PT422'; end if;
  if btrim(coalesce(form ->> 'availability', '')) = '' then raise exception 'Say when you can work.' using errcode = 'PT422'; end if;
  if jsonb_array_length(form -> 'answers') <> jsonb_array_length(v.data -> 'questions') or exists (select 1 from jsonb_array_elements(form -> 'answers') a where jsonb_typeof(a) <> 'string' or btrim(a #>> '{}') = '') then raise exception 'Answer every question.' using errcode = 'PT422'; end if;
  if coalesce(form ->> 'portfolio', '') <> '' and (form ->> 'portfolio' !~* '^https?://[^\s]+$' or length(form ->> 'portfolio') > 2000) then raise exception 'Paste a full link that starts with https://' using errcode = 'PT422'; end if;

  select x.id into person from private.site_records('candidate') x where lower(x.data ->> 'email') = mail;
  if person is null then
    person := private.new_id('p');
    perform private.keep('candidate', person, 'company', jsonb_build_object('id', person, 'name', btrim(form ->> 'name'), 'email', mail, 'phone', btrim(coalesce(form ->> 'phone', ''))));
  end if;
  select * into app from public.business_records b where b.kind = 'application' and not b.data ? 'removed' and b.data ->> 'candidateId' = person and b.data ->> 'vacancyId' = v.id and b.data ->> 'stage' not in ('declined', 'withdrawn') limit 1;
  if app.id is not null then return app.data ->> 'code'; end if;
  if coalesce(jsonb_typeof(form -> 'cv'), 'null') <> 'null' then
    ticket := private.cv_ticket(encode(sha256(convert_to(coalesce(form -> 'cv' ->> 'key', ''), 'UTF8')), 'hex'));
    select '/files/' || f.id || '/CV.' || lower(substring(f.name from '[^.]+$')) into cv from public.files f
      where f.id::text = form -> 'cv' ->> 'id' and f.intake_id = ticket and f.ready_at is not null and not exists (select 1 from public.file_uses u where u.file_id = f.id);
    if cv is null then raise exception 'We do not have your CV any more. Choose it again.' using errcode = 'PT422'; end if;
  end if;
  key := private.new_id('a');
  -- For note_files: whose file this may be.
  perform set_config('fon.intake', coalesce(ticket, ''), true);
  perform private.keep('application', key, v.scope_id, jsonb_build_object('id', key, 'code', 'A-' || upper(substr(key, 2)), 'vacancyId', v.id, 'candidateId', person, 'at', stamp, 'stage', 'received', 'availability', btrim(form ->> 'availability'),
    'experience', btrim(coalesce(form ->> 'experience', '')), 'portfolio', coalesce(form ->> 'portfolio', ''), 'cv', cv, 'answers', (select coalesce(jsonb_agg(btrim(a #>> '{}') order by n), '[]'::jsonb) from jsonb_array_elements(form -> 'answers') with ordinality x(a, n)),
    'reviews', '[]'::jsonb, 'offers', '[]'::jsonb, 'caseId', null, 'history', jsonb_build_array(jsonb_build_object('id', 'h1', 'by', 'party', 'at', stamp, 'text', 'Applied for ' || (v.data ->> 'title') || ' on the website', 'notify', 'fon'))));
  perform set_config('fon.intake', '', true);
  return 'A-' || upper(substr(key, 2));
end $$;

-- A CV that no application has after seven days goes from everywhere, as a deleted one does. The nightly copy of the files calls this.
alter table public.erased_files alter column erasure drop not null;
create function private.drop_unused_cvs() returns integer language sql security definer set search_path = '' as $$
  with gone as (delete from public.files f where f.intake_id like 'cv:%' and f.created_at < now() - interval '7 days' and not exists (select 1 from public.file_uses u where u.file_id = f.id) returning f.id),
  noted as (insert into public.erased_files (id) select g.id from gone g on conflict (id) do nothing returning 1)
  select count(*)::integer from noted
$$;

-- Small changes in long functions. Each has to fit exactly, or nothing is changed.
create function pg_temp.change(fn regprocedure, old text, new text) returns void language plpgsql as $$
declare def text := pg_get_functiondef(fn);
begin
  if array_length(string_to_array(def, old), 1) is distinct from 2 then raise exception '% does not have this once: %', fn, old; end if;
  execute replace(def, old, new);
end $$;
-- Finance sees who was hired and for how much, and no CV.
select pg_temp.change('private.shown_to_ledger(text, jsonb)', '"portfolio": "", "answers": []', '"portfolio": "", "cv": "", "answers": []');
-- Of somebody who was hired the application stays, with the offer only. Its files go too, unless something else needs them.
select pg_temp.change('private.find_person(jsonb)', 'r.place || '' '' || r.id = u.record and r.action = ''delete''', 'r.place || '' '' || r.id = u.record and (r.action = ''delete'' or r.kind = ''application'')');
select pg_temp.change('private.find_person(jsonb)', 'y.place || '' '' || y.id = x.record and y.action = ''delete''', 'y.place || '' '' || y.id = x.record and (y.action = ''delete'' or y.kind = ''application'')');
select pg_temp.change('private.erase(jsonb, jsonb, text, uuid, uuid, bigint, timestamptz)', '''portfolio'', '''',', '''portfolio'', '''', ''cv'', '''',');

revoke all on all functions in schema private from public;
revoke all on function public.cv_start(text, text, text, bigint), public.cv_coming(text, uuid), public.cv_finish(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.cv_start(text, text, text, bigint), public.cv_coming(text, uuid), public.cv_finish(text, uuid, text, text) to fon_outside;
