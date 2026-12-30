-- Projects and tasks. Everybody in an event sees its work. The owner, the person who made it,
-- and people with full access in the event change it. Sample work never comes here.
create table public.work (
  id text primary key check (id ~ '^[A-Za-z0-9-]{1,200}$'),
  scope_id text not null references public.scopes (id),
  kind text not null check (kind in ('project', 'task')),
  project_id text references public.work (id),
  title text not null check (btrim(title) <> '' and length(title) <= 500),
  status text not null check (status in ('requested', 'backlog', 'in-progress', 'blocked', 'review', 'done')),
  due date,
  owner_id uuid references public.people (id) on delete set null,
  details jsonb not null check (jsonb_typeof(details) = 'object' and length(details::text) < 100000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null,
  check (kind = 'task' or project_id is null)
);
create index work_by_scope on public.work (scope_id);
create index work_by_project on public.work (project_id);
create index work_by_owner on public.work (owner_id);

-- Written once, by anybody in the event. A comment does not change the version of the work.
create table public.work_comments (
  id uuid primary key,
  work_id text not null references public.work (id) on delete cascade,
  author_id uuid references public.people (id) on delete set null,
  text text not null check (btrim(text) <> '' and length(text) <= 10000),
  at timestamptz not null default now()
);
create index work_comments_by_work on public.work_comments (work_id, at);

-- The same question as private.can_open, about somebody else.
create function private.person_can_open(person uuid, scope text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people p where p.id = person and p.active and (p.is_admin
    or exists (select 1 from public.memberships m where m.person_id = p.id and m.scope_id = scope)))
$$;

-- The only way to write work. The work and its history change together or not at all.
create function public.save_work(work_id text, work_scope text, work_kind text, work_project text, work_title text, work_status text, work_due date, work_owner uuid, new_details jsonb, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.work;
  saved public.work;
  project public.work;
  place text := work_scope;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon work ' || work_id));
  -- The project first, always in this order, so that moving a project and saving its task cannot block each other.
  if work_project is not null then
    select * into project from public.work w where w.id = work_project and w.kind = 'project' for share;
    if project.id is null then raise exception 'Its project is not saved yet.' using errcode = 'PT424'; end if;
    -- A task always belongs where its project does.
    place := project.scope_id;
  end if;
  select * into old from public.work w where w.id = work_id for update;
  if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  if not private.can_open(place) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  if old.id is not null and not (private.can_open(old.scope_id) and (private.runs_event(old.scope_id) or coalesce(who = old.owner_id, false) or coalesce(who = old.created_by, false))) then
    raise exception 'Only its owner, the person who made it and people with full access can change it.' using errcode = 'PT403';
  end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if old.id is not null and (old.kind <> work_kind or old.project_id is distinct from work_project) then
    raise exception 'Work cannot move to another project.' using errcode = 'PT422';
  end if;
  if work_owner is not null and (old.id is null or old.owner_id is distinct from work_owner or old.scope_id <> place) and not private.person_can_open(work_owner, place) then
    raise exception 'The owner does not belong to this event.' using errcode = 'PT422';
  end if;
  insert into public.work as w (id, scope_id, kind, project_id, title, status, due, owner_id, details, version, created_by, updated_by)
    values (work_id, place, work_kind, work_project, work_title, work_status, work_due, work_owner, new_details, seen_version + 1, who, who)
    on conflict (id) do update set scope_id = excluded.scope_id, title = excluded.title, status = excluded.status, due = excluded.due, owner_id = excluded.owner_id,
      details = excluded.details, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by
    returning * into saved;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after)
    values (who, place, 'work', work_id, case when old.id is not null then to_jsonb(old) end, to_jsonb(saved));
  -- The tasks of a project move with it, whoever they belong to.
  if old.scope_id <> place and work_kind = 'project' then
    with before as (select * from public.work w where w.project_id = work_id for update),
    moved as (
      update public.work w set scope_id = place, version = w.version + 1, updated_at = now(), updated_by = who
      from before b where w.id = b.id returning w.*)
    insert into public.record_changes (person_id, scope_id, kind, record_id, before, after)
      select who, place, 'work', b.id, to_jsonb(b), to_jsonb(m) from before b join moved m on m.id = b.id;
  end if;
  return saved.version;
end $$;

-- Sending the same comment twice, after a lost answer, writes it once.
create function public.add_work_comment(comment_id uuid, on_work text, comment_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  place text;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select w.scope_id into place from public.work w where w.id = on_work;
  if place is null then raise exception 'This work is not saved yet.' using errcode = 'PT424'; end if;
  if not private.can_open(place) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  insert into public.work_comments (id, work_id, author_id, text) values (comment_id, on_work, who, comment_text) on conflict (id) do nothing;
  if not exists (select 1 from public.work_comments c where c.id = comment_id and c.work_id = on_work and c.author_id = who) then
    raise exception 'This comment cannot be saved.' using errcode = 'PT422';
  end if;
end $$;

alter table public.work enable row level security;
alter table public.work_comments enable row level security;
revoke all on public.work, public.work_comments from anon, authenticated;
revoke all on function private.person_can_open(uuid, text) from public;
revoke all on function public.save_work(text, text, text, text, text, text, date, uuid, jsonb, integer) from public, anon;
revoke all on function public.add_work_comment(uuid, text, text) from public, anon;
grant execute on function public.save_work(text, text, text, text, text, text, date, uuid, jsonb, integer) to authenticated;
grant execute on function public.add_work_comment(uuid, text, text) to authenticated;
grant select on public.work, public.work_comments to authenticated;

-- The policies of scopes and work answer inside these, once for the whole list instead of once per line.
create policy "see the work of your events" on public.work for select to authenticated using (scope_id in (select s.id from public.scopes s));
create policy "read what is said about it" on public.work_comments for select to authenticated using (work_id in (select w.id from public.work w));
