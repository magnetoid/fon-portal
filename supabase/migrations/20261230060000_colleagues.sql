-- The names of active colleagues, so staff can choose an owner or mention somebody. No emails and no rights.
create function public.colleagues() returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name from public.people p where p.active and private.me() is not null order by p.name
$$;
revoke all on function public.colleagues() from public, anon;
grant execute on function public.colleagues() to authenticated;

-- The first real event, with the id the portal already uses for it.
insert into public.scopes (id, name) values ('s2-e03', 'Lis Be Freaks') on conflict (id) do nothing;
