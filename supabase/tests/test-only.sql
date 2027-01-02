-- Only for the test database. supabase/server/check.sh adds it after the real migrations, and it never goes to a live one.
-- Makes everything that happened in one event a minute older, so that a test does not have to wait.
create function public.test_quiet(scope text) returns boolean language sql security definer set search_path = '' as $$
  update public.record_changes set at = at - interval '1 minute' where scope_id = scope; select true
$$;
revoke all on function public.test_quiet(text) from public, anon, authenticated;
grant execute on function public.test_quiet(text) to service_role;
-- What supabase/server/live/erasures.sh does on the server after an old backup was restored.
create function public.test_repeat(log jsonb) returns text language sql security definer set search_path = '' as $$ select private.repeat_erasure(log) $$;
create function public.test_sign_in_log(email text) returns bigint language sql security definer set search_path = '' as $$ select count(*) from auth.audit_log_entries a where a.payload::text ilike '%' || email || '%' $$;
revoke all on function public.test_repeat(jsonb), public.test_sign_in_log(text) from public, anon, authenticated;
grant execute on function public.test_repeat(jsonb), public.test_sign_in_log(text) to service_role;
grant select, insert, update, delete on public.erasures, public.erased_records, public.erased_files, public.retention, public.files, public.file_uses, public.record_changes, public.access_changes, public.business_records,
  public.chat_rooms, public.chat_messages, public.portal_keys, public.portal_drafts, public.visitor_talks, public.janus_talks, public.janus_turns, public.feedback, public.profiles, public.work, public.work_comments, public.pages, public.agent_keys to service_role;
grant execute on function private.agent() to service_role;

create function public.test_drop_cvs() returns integer language sql security definer set search_path = '' as $$ select private.drop_unused_cvs() $$;
revoke all on function public.test_drop_cvs() from public, anon, authenticated;
grant execute on function public.test_drop_cvs() to service_role;
