-- Daily work: teams of colleagues, taking work without an owner, and the history of a task.

-- The team is only for grouping and gives no rights. Still no emails.
drop function public.colleagues();
create function public.colleagues() returns table (id uuid, name text, team text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.team from public.people p where p.active and private.me() is not null order by p.name
$$;
revoke all on function public.colleagues() from public, anon;
grant execute on function public.colleagues() to authenticated;

-- As before, with one addition: anybody in the event may take work that nobody owns. Taking it changes nothing else.
create or replace function public.save_work(work_id text, work_scope text, work_kind text, work_project text, work_title text, work_status text, work_due date, work_owner uuid, new_details jsonb, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.work;
  saved public.work;
  project public.work;
  place text := work_scope;
  taking boolean;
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
  -- A sample role that was chosen as the owner stands in the details.
  taking := coalesce(old.owner_id is null and coalesce(work_owner = who, false) and not coalesce(old.details ? 'role', true)
    and (place, work_title, work_status, new_details) = (old.scope_id, old.title, old.status, old.details) and work_due is not distinct from old.due, false);
  if old.id is not null and not (private.can_open(old.scope_id) and (private.runs_event(old.scope_id) or coalesce(who = old.owner_id, false) or coalesce(who = old.created_by, false) or taking)) then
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

-- Everybody who sees a task may read who changed it. What was written while it stood in an event they cannot open stays out.
create function public.work_history(on_work text) returns table (id bigint, at timestamptz, who text, before jsonb, after jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.at, coalesce(p.name, ''), c.before, c.after
  from public.record_changes c left join public.people p on p.id = c.person_id
  where c.kind = 'work' and c.record_id = on_work and private.can_open(c.scope_id)
    and (c.before is null or private.can_open(c.before ->> 'scope_id'))
    and exists (select 1 from public.work w where w.id = on_work and private.can_open(w.scope_id))
  order by c.id desc limit 200
$$;
revoke all on function public.work_history(text) from public, anon;
grant execute on function public.work_history(text) to authenticated;
