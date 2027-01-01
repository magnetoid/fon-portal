-- An administrator makes a link, and a colleague sets a password with it. It works once, for one day.
-- Here is only its hash, so nobody who reads this table can use one. A new link ends the one before.
create table public.staff_keys (
  person_id uuid primary key references public.people (id) on delete cascade,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  until timestamptz not null,
  made_by uuid references public.people (id) on delete set null,
  made_at timestamptz not null default now()
);
alter table public.staff_keys enable row level security;
revoke all on public.staff_keys from public, anon, authenticated, fon_outside;

-- The sign-in of a colleague, also one that was prepared and never used.
create function private.staff_user(mail text, joined uuid) returns auth.users language sql stable security definer set search_path = '' as $$
  select u.* from auth.users u where u.id = joined or (joined is null and lower(u.email) = mail) limit 1
$$;
create function public.make_staff_link(target uuid, hash text) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  p public.people;
  u auth.users;
  ends timestamptz := now() + interval '1 day';
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not private.is_admin() then raise exception 'Only administrators can make a password link.' using errcode = 'PT403'; end if;
  if hash !~ '^[0-9a-f]{64}$' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  select * into p from public.people x where x.id = target;
  if p.id is null then raise exception 'This person is not here any more.' using errcode = 'PT404'; end if;
  if not p.active then raise exception 'This person is switched off. Switch them on first.' using errcode = 'PT422'; end if;
  u := private.staff_user(p.email, p.user_id);
  if u.id is not null and private.is_guest(u.raw_app_meta_data) then raise exception 'This email already signs in as somebody outside FoN. Use another work email.' using errcode = 'PT422'; end if;
  insert into public.staff_keys as k (person_id, key_hash, until, made_by) values (target, hash, ends, who)
    on conflict (person_id) do update set key_hash = excluded.key_hash, until = excluded.until, made_by = excluded.made_by, made_at = now();
  -- Who let whom in, without the hash.
  insert into public.access_changes (by_user, table_name, action, after) values (auth.uid(), 'staff_keys', 'insert', jsonb_build_object('person_id', target, 'until', ends));
  return ends;
end $$;
-- Only for the server of the portal. Answers with the email, so that the person is signed in right away.
create function public.staff_enter(hash text, secret text) returns text language plpgsql security definer set search_path = '' as $$
declare
  k public.staff_keys;
  p public.people;
  u auth.users;
begin
  select * into k from public.staff_keys x where x.key_hash = hash and x.until > now() for update;
  select * into p from public.people x where x.id = k.person_id and x.active for update;
  if p.id is not null then u := private.staff_user(p.email, p.user_id); end if;
  if p.id is null or (u.id is not null and private.is_guest(u.raw_app_meta_data)) then
    raise exception 'This link was used already or is too old. Ask an administrator for a new one.' using errcode = 'PT404'; end if;
  if length(coalesce(secret, '')) < 12 then raise exception 'Use at least 12 characters.' using errcode = 'PT422'; end if;
  if octet_length(secret) > 72 then raise exception 'This password is too long. Use at most 72 characters.' using errcode = 'PT422'; end if;
  if u.id is not null then
    -- A link that was made on the server before this one ends too.
    update auth.users x set encrypted_password = extensions.crypt(secret, extensions.gen_salt('bf', 10)), email_confirmed_at = coalesce(x.email_confirmed_at, now()), confirmation_token = '', recovery_token = '', updated_at = now() where x.id = u.id;
    delete from auth.one_time_tokens t where t.user_id = u.id;
    -- Whoever was signed in with the old password is out.
    delete from auth.sessions s where s.user_id = u.id;
  else
    u.id := gen_random_uuid();
    u.email := p.email;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, confirmation_token, recovery_token, email_change_token_new, email_change, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', p.email, extensions.crypt(secret, extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider": "email", "providers": ["email"]}', '{}', now(), now());
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at) values (u.id::text, u.id, jsonb_build_object('sub', u.id, 'email', p.email, 'email_verified', true), 'email', now(), now());
  end if;
  delete from public.staff_keys x where x.person_id = p.id;
  return u.email;
end $$;

revoke all on all functions in schema private from public;
revoke all on function public.make_staff_link(uuid, text), public.staff_enter(text, text) from public, anon, authenticated;
grant execute on function public.make_staff_link(uuid, text) to authenticated;
grant execute on function public.staff_enter(text, text) to fon_outside;
