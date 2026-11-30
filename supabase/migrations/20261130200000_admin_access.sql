-- Who may do what in admin (DECISIONS 30.11, the top rows): founders and the site owner do
-- everything; an editor only their own job; an editor with no job nothing.
--
--   * Full admin access = a founder (public.founders) OR the site owner (public.site_owners, new).
--     is_admin() now means exactly that, so every existing admin policy, RPC and storage rule
--     (events, places, speakers and speaker profiles and tokens, members and emails, attendance,
--     initiatives review, club team, ...) is founders + owner only, with no change to those
--     objects: anything this file doesn't re-open stays closed to editors (fails closed).
--   * Jobs (public.admin_jobs, new), per person by member id:
--       material: lecture material, i.e. event_content, event_files (summaries, files, HTML lessons)
--                 and the event-files storage bucket;
--       pair:     pAIr, i.e. the pair_* tables and the admin_pair_* RPCs, plus reading what pAIr
--                 needs: active members' rows and attendance (who registered).
--     Both jobs also read every event (drafts too) to pick the one they work on.
--   * members.role = 'admin' no longer grants anything in the database by itself. An "editor
--     with no job" has role admin and no job: they get nothing. Removing the mark is a plain
--     update of members.role (members_keep_one_admin still keeps one active role-admin).
--   * The site owner is set once by SQL (by member id, as the table owner), never by name in git
--     and never through the API: site_owners has no grants. The owner isn't a founder: never a
--     task owner, and reads the founders' board (tasks, comments, history, marks) read-only.
--   * Founders and the owner change who holds a job (admin_set_job); nobody else can.
-- Every function is `set search_path = ''` and fully qualifies names.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create type public.admin_job as enum ('material', 'pair');

create table public.site_owners (
  member_id uuid primary key references public.members (id) on delete cascade,
  added_at  timestamptz not null default now()
);

create table public.admin_jobs (
  member_id  uuid not null references public.members (id) on delete cascade,
  job        public.admin_job not null,
  granted_by uuid references public.members (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (member_id, job)
);

revoke all on public.site_owners, public.admin_jobs from public, anon, authenticated;
-- Full admins read who holds which job (for a future "jobs" screen). No direct writes: RPC only.
grant select on public.admin_jobs to authenticated;
alter table public.site_owners enable row level security;
alter table public.admin_jobs  enable row level security;

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
-- current_member_id() is only an ACTIVE member with a verified email on the list.
create or replace function public.is_site_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.site_owners o where o.member_id = public.current_member_id())
$$;

-- Full admin access: a founder or the site owner. (Before: members.role = 'admin'.)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_founder() or public.is_site_owner()
$$;

-- Full admins, or a member who holds this job.
create or replace function public.has_admin_job(p_job public.admin_job)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (
        select 1 from public.admin_jobs j
        where j.member_id = public.current_member_id() and j.job = p_job
      )
$$;

create or replace function public.assert_admin_job(p_job public.admin_job)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_admin_job(p_job) then
    raise exception 'admins only' using errcode = '42501';
  end if;
end;
$$;

-- What the caller may see in admin, in one call (the app hides tabs with it; RLS checks again).
create or replace function public.my_admin_access()
returns table (full_access boolean, material boolean, pair boolean, founder boolean, board boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin(),
         public.has_admin_job('material'),
         public.has_admin_job('pair'),
         public.is_founder(),
         public.is_founder() or public.is_site_owner()
$$;

create policy "full admins read jobs" on public.admin_jobs for select to authenticated
  using ((select public.is_admin()));

-- Founders and the owner give or take a job, by member id. Active members only.
create or replace function public.admin_set_job(p_member uuid, p_job public.admin_job, p_on boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_job is null or p_on is null then
    raise exception 'job and on are required' using errcode = '22023';
  end if;
  if p_on then
    if not exists (select 1 from public.members m where m.id = p_member and m.status = 'active') then
      raise exception 'unknown member' using errcode = '22023';
    end if;
    insert into public.admin_jobs (member_id, job, granted_by)
      values (p_member, p_job, public.current_member_id())
      on conflict (member_id, job) do nothing;
  else
    delete from public.admin_jobs j where j.member_id = p_member and j.job = p_job;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Both jobs: every event (drafts too), to pick the one they work on. Read only.
-- ---------------------------------------------------------------------------
create policy "admin jobs read all events"
  on public.events for select to authenticated
  using ((select public.has_admin_job('material')) or (select public.has_admin_job('pair')));

-- ---------------------------------------------------------------------------
-- Job: material (summaries, files, HTML lessons)
-- ---------------------------------------------------------------------------
create policy "material job manages event content"
  on public.event_content for all to authenticated
  using ((select public.has_admin_job('material'))) with check ((select public.has_admin_job('material')));
create policy "material job manages event files"
  on public.event_files for all to authenticated
  using ((select public.has_admin_job('material'))) with check ((select public.has_admin_job('material')));

create policy "material job reads event files"
  on storage.objects for select to authenticated
  using (bucket_id = 'event-files' and (select public.has_admin_job('material')));
create policy "material job uploads event files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'event-files' and (select public.has_admin_job('material')));
create policy "material job replaces event files"
  on storage.objects for update to authenticated
  using (bucket_id = 'event-files' and (select public.has_admin_job('material')))
  with check (bucket_id = 'event-files' and (select public.has_admin_job('material')));
create policy "material job deletes event files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'event-files' and (select public.has_admin_job('material')));

-- ---------------------------------------------------------------------------
-- Job: pAIr
-- ---------------------------------------------------------------------------
create policy "pair job reads pair rounds"   on public.pair_rounds        for select to authenticated using ((select public.has_admin_job('pair')));
create policy "pair job reads pair people"   on public.pair_round_people  for select to authenticated using ((select public.has_admin_job('pair')));
create policy "pair job reads pair groups"   on public.pair_groups        for select to authenticated using ((select public.has_admin_job('pair')));
create policy "pair job reads pair members"  on public.pair_group_members for select to authenticated using ((select public.has_admin_job('pair')));
create policy "pair job reads pair confirms" on public.pair_confirms      for select to authenticated using ((select public.has_admin_job('pair')));

-- What pAIr shows: active members (names; never emails, which live in member_emails) and who
-- registered for or came to a meetup. Read only.
create policy "pair job reads active members"
  on public.members for select to authenticated
  using (status = 'active' and (select public.has_admin_job('pair')));
create policy "pair job reads attendance"
  on public.attendance for select to authenticated
  using ((select public.has_admin_job('pair')));

-- The admin_pair_* RPCs, same bodies as 20261122000000_pair_icebreakers.sql; only the caller check
-- changed (assert_admin() to assert_admin_job('pair')). create or replace keeps their grants.

-- The round for an event, created on first open with everyone registered on Luma (or checked
-- in) who is an active member. Returns the round id.
create or replace function public.admin_pair_open_round(p_event_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_round uuid;
begin
  perform public.assert_admin_job('pair');
  -- Only a published meetup gets a round: matched members see its title and date, so a draft
  -- event must never reach them this way (security review N1). Same error as a missing event.
  if not exists (select 1 from public.events e where e.id = p_event_id and e.status = 'published') then
    raise exception 'unknown event' using errcode = '22023';
  end if;
  select r.id into v_round from public.pair_rounds r where r.event_id = p_event_id;
  if v_round is not null then
    return v_round;
  end if;
  insert into public.pair_rounds (event_id, created_by)
    values (p_event_id, public.current_member_id())
    on conflict (event_id) do nothing
    returning id into v_round;
  if v_round is null then
    select r.id into v_round from public.pair_rounds r where r.event_id = p_event_id;
    return v_round;
  end if;
  insert into public.pair_round_people (round_id, member_id, source)
    select v_round, a.member_id, 'luma'
    from public.attendance a
    join public.members m on m.id = a.member_id and m.status = 'active'
    where a.event_id = p_event_id and a.status in ('registered', 'checked_in');
  return v_round;
end;
$$;

-- Who is coming: replaces the list. Anyone in the Luma import keeps source = 'luma'. Any change
-- to the list clears the conversations (as in pAIr: "attendance changed, matching reset").
create or replace function public.admin_pair_set_people(p_round_id uuid, p_member_ids uuid[])
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event   uuid;
  v_ids     uuid[] := coalesce((select array_agg(distinct x) from unnest(p_member_ids) as x where x is not null), '{}');
  v_changed boolean;
begin
  perform public.assert_admin_job('pair');
  perform public.pair_draft_round(p_round_id);
  if cardinality(v_ids) > 2000 then
    raise exception 'too many people' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_ids) as x
    where not exists (select 1 from public.members m where m.id = x and m.status = 'active')
  ) then
    raise exception 'unknown member' using errcode = '22023';
  end if;
  select r.event_id into v_event from public.pair_rounds r where r.id = p_round_id;

  v_changed := exists (select 1 from public.pair_round_people p where p.round_id = p_round_id and p.member_id <> all (v_ids))
            or exists (select 1 from unnest(v_ids) as x
                       where not exists (select 1 from public.pair_round_people p where p.round_id = p_round_id and p.member_id = x));
  if not v_changed then
    return cardinality(v_ids);
  end if;

  delete from public.pair_groups g where g.round_id = p_round_id;
  delete from public.pair_round_people p where p.round_id = p_round_id and p.member_id <> all (v_ids);
  insert into public.pair_round_people (round_id, member_id, source)
    select p_round_id, x,
           case when exists (select 1 from public.attendance a
                             where a.event_id = v_event and a.member_id = x and a.status in ('registered', 'checked_in'))
                then 'luma' else 'manual' end
    from unnest(v_ids) as x
    on conflict (round_id, member_id) do nothing;
  return cardinality(v_ids);
end;
$$;

-- The conversations of a draft round, replaced in one go. p_groups: [[member_id, member_id], ...],
-- each of 2 or 3 people who are on the round's list, nobody twice.
create or replace function public.admin_pair_save_groups(p_round_id uuid, p_groups jsonb)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group jsonb;
  v_id    uuid;
  v_i     int := 0;
begin
  perform public.assert_admin_job('pair');
  perform public.pair_draft_round(p_round_id);
  if jsonb_typeof(p_groups) is distinct from 'array' or jsonb_array_length(p_groups) > 1000 then
    raise exception 'groups must be a JSON array' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_groups) as g
    where jsonb_typeof(g) is distinct from 'array' or jsonb_array_length(g) not between 2 and 3
  ) then
    raise exception 'each conversation has 2 or 3 people' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_groups) as g, jsonb_array_elements(g) as m
    where jsonb_typeof(m) is distinct from 'string'
       or (m #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    raise exception 'members must be ids' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(p_groups) as g, jsonb_array_elements_text(g) as m)
     <> (select count(distinct m) from jsonb_array_elements(p_groups) as g, jsonb_array_elements_text(g) as m) then
    raise exception 'a person appears twice' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_groups) as g, jsonb_array_elements_text(g) as m
    where not exists (select 1 from public.pair_round_people p where p.round_id = p_round_id and p.member_id = m::uuid)
  ) then
    raise exception 'everyone must be on the round''s list' using errcode = '22023';
  end if;

  delete from public.pair_groups g where g.round_id = p_round_id;
  for v_group in select value from jsonb_array_elements(p_groups) loop
    insert into public.pair_groups (round_id, sort) values (p_round_id, v_i) returning id into v_id;
    insert into public.pair_group_members (group_id, round_id, member_id)
      select v_id, p_round_id, m::uuid from jsonb_array_elements_text(v_group) as m;
    v_i := v_i + 1;
  end loop;
  return v_i;
end;
$$;

-- Publish (members see their conversation) or take back to draft. Taking it back clears the
-- members' "it happened" confirmations of that round, as pAIr did; admin marks stay.
create or replace function public.admin_pair_publish(p_round_id uuid, p_publish boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin_job('pair');
  perform 1 from public.pair_rounds r where r.id = p_round_id for update;
  if not found then
    raise exception 'unknown round' using errcode = '22023';
  end if;
  if p_publish then
    if not exists (select 1 from public.pair_groups g where g.round_id = p_round_id) then
      raise exception 'nothing to publish' using errcode = '22023';
    end if;
    update public.pair_rounds r set status = 'published', published_at = coalesce(r.published_at, now())
      where r.id = p_round_id;
  else
    delete from public.pair_confirms c where c.round_id = p_round_id;
    update public.pair_rounds r set status = 'draft', published_at = null where r.id = p_round_id;
  end if;
end;
$$;

-- An admin's mark on a conversation of a published round: 'met', 'missed', or null (go by the
-- members' confirmations).
create or replace function public.admin_pair_mark_group(p_group_id uuid, p_mark text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin_job('pair');
  if p_mark is not null and p_mark not in ('met', 'missed') then
    raise exception 'mark must be met, missed or null' using errcode = '22023';
  end if;
  update public.pair_groups g set mark = p_mark::public.pair_mark
  from public.pair_rounds r
  where g.id = p_group_id and r.id = g.round_id and r.status = 'published';
  if not found then
    raise exception 'unknown conversation, or its round is not published' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.admin_pair_delete_round(p_round_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin_job('pair');
  delete from public.pair_rounds r where r.id = p_round_id;
  if not found then
    raise exception 'unknown round' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The founders' board: the site owner reads it, read-only (DECISIONS 30.11). Every write stays a
-- founders-only RPC (assert_founder), so the owner can't add, edit, comment or own a task.
-- ---------------------------------------------------------------------------
create policy "site owner reads founders" on public.founders for select to authenticated
  using ((select public.is_site_owner()));
create policy "site owner reads tasks" on public.founder_tasks for select to authenticated
  using ((select public.is_site_owner()));
create policy "site owner reads owners" on public.founder_task_owners for select to authenticated
  using ((select public.is_site_owner()));
create policy "site owner reads comments" on public.founder_task_comments for select to authenticated
  using ((select public.is_site_owner()));
create policy "site owner reads activity" on public.founder_activity for select to authenticated
  using ((select public.is_site_owner()));

-- founder_people(): same body as 20261130120000_founder_tasks.sql, open to the owner for reading.
create or replace function public.founder_people()
returns table (member_id uuid, full_name text, photo_url text, is_founder boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_founder() or public.is_site_owner()) then
    raise exception 'founders only' using errcode = '42501';
  end if;
  return query
    with ids as (
      select f.member_id as id from public.founders f
      union select o.member_id from public.founder_task_owners o
      union select c.author_id from public.founder_task_comments c where c.author_id is not null
      union select a.actor_id from public.founder_activity a where a.actor_id is not null
      union select (a.detail ->> 'member')::uuid from public.founder_activity a
        where a.action in ('founder_added', 'founder_removed') and a.detail ? 'member'
      union select jsonb_array_elements_text(a.detail -> k)::uuid
        from public.founder_activity a, unnest(array['owners', 'added', 'removed']) k
        where jsonb_typeof(a.detail -> k) = 'array'
    )
    select m.id, m.full_name, p.photo_url, exists (select 1 from public.founders f where f.member_id = m.id)
    from ids
    join public.members m on m.id = ids.id
    left join public.profiles p on p.member_id = m.id
    order by m.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.is_site_owner(), public.has_admin_job(public.admin_job), public.assert_admin_job(public.admin_job),
  public.my_admin_access(), public.admin_set_job(uuid, public.admin_job, boolean)
  from public, anon, authenticated;
-- has_admin_job() is used inside RLS policies, so the API role must be able to run it.
grant execute on function
  public.is_site_owner(), public.has_admin_job(public.admin_job),
  public.my_admin_access(), public.admin_set_job(uuid, public.admin_job, boolean)
  to authenticated;
