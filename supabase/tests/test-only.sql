-- Only for the test database. supabase/server/check.sh adds it after the real migrations, and it never goes to a live one.
-- Makes everything that happened in one event a minute older, so that a test does not have to wait.
create function public.test_quiet(scope text) returns boolean language sql security definer set search_path = '' as $$
  update public.record_changes set at = at - interval '1 minute' where scope_id = scope; select true
$$;
revoke all on function public.test_quiet(text) from public, anon, authenticated;
grant execute on function public.test_quiet(text) to service_role;
