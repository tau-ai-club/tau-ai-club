-- The pre-session checklist (DECISIONS 01.12, with 30.11 "tracking rules" and "final steps").
--
-- What:
--   * Each club session (event) has a checklist of steps before and after it, saved per session. The
--     management home shows each step as a square: done, late, or 'not needed' (a recorded manual mark).
--   * Founders change the list itself: add, remove, rename, reorder, set an owner per step, and tick.
--   * The default list is the 5 steps of 30.11, seeded below by text, with no owners (owners are member
--     ids, set in the app; never names in git).
--   * "Auto" steps tick themselves from the data (30.11): the Luma import before the session, a published
--     pAIr round, published material, a published summary, the Luma import after the session. A
--     manual mark ('done' / 'not needed') always wins over the data.
--
-- Default vs this session (open question in DECISIONS 01.12; this shape supports either answer):
--   * checklist_default_steps is the default list. An event has no list of its own until a founder
--     writes to it (event_checklists + event_checklist_steps, a copy); until then it shows the default
--     live, so future sessions follow the default.
--   * Every write RPC takes p_scope: 'event' changes only that session's copy; 'default' changes the
--     default (future sessions) and also the given session's copy, if it has one.
--   * Before the default changes, every session that has already started and has no copy gets one, so
--     a past session's list never changes afterwards.
--
-- Who (DECISIONS 01.12 + 30.11):
--   * Founders write (assert_founder). The site owner reads, read-only. Editors (material / pAIr jobs),
--     members, outsiders and guests get nothing: no rows, and every RPC refuses.
--   * A step's owner is a founder or a holder of an admin job (e.g. the summaries or pAIr person). They
--     don't see the checklist because of that; it only puts their name on the step.
--
-- How it's enforced: RLS reads for founders + owner, no write grants at all; every write is a
-- security-definer RPC that checks the caller. Due times come back as `due_at`; the app decides
-- "late" (state open and now > due_at) with its own clock, so DEBUG_NOW keeps working.
-- Every function is `set search_path = ''` and fully qualifies names.

-- ---------------------------------------------------------------------------
-- Types and tables
-- ---------------------------------------------------------------------------
create type public.checklist_phase as enum ('before', 'after');
create type public.checklist_auto as enum ('luma_before', 'pair', 'material', 'summary', 'attendance_after');
create type public.checklist_state as enum ('open', 'done', 'not_needed');

create table public.checklist_default_steps (
  id          uuid primary key default gen_random_uuid(),
  position    int not null check (position between 1 and 1000),
  phase       public.checklist_phase not null,
  title       text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  owner_id    uuid references public.members (id) on delete set null,
  auto        public.checklist_auto,
  updated_by  uuid references public.members (id) on delete set null,
  updated_at  timestamptz not null default now()
);

-- A row here = this session has its own list (possibly empty). No row = it follows the default.
create table public.event_checklists (
  event_id    uuid primary key references public.events (id) on delete cascade,
  created_by  uuid references public.members (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.event_checklist_steps (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.event_checklists (event_id) on delete cascade,
  -- The default step this was copied from (null: added to this session only, or the default is gone).
  default_step_id  uuid references public.checklist_default_steps (id) on delete set null,
  position         int not null check (position between 1 and 1000),
  phase            public.checklist_phase not null,
  title            text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  owner_id         uuid references public.members (id) on delete set null,
  auto             public.checklist_auto,
  state            public.checklist_state not null default 'open',
  state_by         uuid references public.members (id) on delete set null,
  state_at         timestamptz,
  updated_by       uuid references public.members (id) on delete set null,
  updated_at       timestamptz not null default now(),
  unique (event_id, default_step_id),
  check ((state = 'open') = (state_at is null))
);
create index event_checklist_steps_event_idx on public.event_checklist_steps (event_id, position);

-- The default list (30.11, "final steps"). Text only; owners are set in the app.
insert into public.checklist_default_steps (position, phase, title, auto) values
  (1, 'before', 'רשימת הנרשמים מלומה', 'luma_before'),
  (2, 'before', 'משחק pAIr מוכן', 'pair'),
  (3, 'before', 'חומר ההרצאה עלה', 'material'),
  (4, 'after',  'הסיכום עלה', 'summary'),
  (5, 'after',  'נוכחות מעודכנת מלומה', 'attendance_after');

-- ---------------------------------------------------------------------------
-- Grants and RLS (reads only: founders and the site owner)
-- ---------------------------------------------------------------------------
revoke all on public.checklist_default_steps, public.event_checklists, public.event_checklist_steps
  from public, anon, authenticated;
grant select on public.checklist_default_steps, public.event_checklists, public.event_checklist_steps
  to authenticated;

alter table public.checklist_default_steps enable row level security;
alter table public.event_checklists        enable row level security;
alter table public.event_checklist_steps   enable row level security;

create or replace function public.checklist_can_read()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_founder() or public.is_site_owner()
$$;

create policy "founders and owner read default checklist" on public.checklist_default_steps
  for select to authenticated using ((select public.checklist_can_read()));
create policy "founders and owner read event checklists" on public.event_checklists
  for select to authenticated using ((select public.checklist_can_read()));
create policy "founders and owner read event checklist steps" on public.event_checklist_steps
  for select to authenticated using ((select public.checklist_can_read()));

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable through the API)
-- ---------------------------------------------------------------------------
create or replace function public.checklist_clean_title(p_title text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_title, ''));
begin
  if char_length(v) not between 1 and 120 then
    raise exception 'a step needs a name of 1-120 characters' using errcode = '23514';
  end if;
  return v;
end;
$$;

-- A step's owner: none, or an active member who is a founder or holds an admin job.
create or replace function public.checklist_check_owner(p_owner uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_owner is null then return; end if;
  if not exists (
    select 1 from public.members m
    where m.id = p_owner and m.status = 'active'
      and (exists (select 1 from public.founders f where f.member_id = m.id)
           or exists (select 1 from public.admin_jobs j where j.member_id = m.id))
  ) then
    raise exception 'a step''s owner must be a founder or hold an admin job' using errcode = '23514';
  end if;
end;
$$;

-- Give a session its own copy of the default list, once. Locks the event row so two writers at
-- once can't both copy.
create or replace function public.checklist_materialize(p_event uuid, p_me uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1 from public.events e where e.id = p_event for update;
  if not found then
    raise exception 'no such event' using errcode = '23503';
  end if;
  if exists (select 1 from public.event_checklists c where c.event_id = p_event) then return; end if;
  insert into public.event_checklists (event_id, created_by) values (p_event, p_me);
  insert into public.event_checklist_steps (event_id, default_step_id, position, phase, title, owner_id, auto, updated_by)
  select p_event, d.id, d.position, d.phase, d.title, d.owner_id, d.auto, p_me
  from public.checklist_default_steps d;
end;
$$;

-- Before the default changes: every session that has started and has no list of its own gets one.
create or replace function public.checklist_freeze_past(p_me uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event uuid;
begin
  for v_event in
    select e.id from public.events e
    where e.starts_at <= now() and not exists (select 1 from public.event_checklists c where c.event_id = e.id)
  loop
    perform public.checklist_materialize(v_event, p_me);
  end loop;
end;
$$;

-- The session's own step for an id the app passed: the copy's id, or the default step it came from.
create or replace function public.checklist_event_step(p_event uuid, p_step uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.event_checklist_steps s
  where s.event_id = p_event and (s.id = p_step or s.default_step_id = p_step)
  order by (s.id = p_step) desc
  limit 1
$$;

-- The default step for an id the app passed: a default id, or the default a session's copy came from.
create or replace function public.checklist_default_step(p_step uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select d.id from public.checklist_default_steps d where d.id = p_step),
    (select s.default_step_id from public.event_checklist_steps s where s.id = p_step)
  )
$$;

create or replace function public.checklist_check_scope(p_event uuid, p_scope text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_scope is null or p_scope not in ('event', 'default') then
    raise exception 'scope must be event or default' using errcode = '22023';
  end if;
  if p_scope = 'event' and p_event is null then
    raise exception 'which session?' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads: founders and the site owner
-- ---------------------------------------------------------------------------
-- One session's checklist, in order. step_id is the session's own step, or the default step while the
-- session follows the default; every write RPC accepts either. state is the effective state: a manual
-- mark, else 'done' when the data says so, else 'open'. due_at: 'before' steps at the start; 'after'
-- steps at 00:00 Israel time on the day after the session (30.11: red the day after).
create or replace function public.checklist_for_event(p_event uuid)
returns table (
  step_id uuid, "position" int, phase public.checklist_phase, title text,
  owner_id uuid, owner_name text, auto public.checklist_auto,
  due_at timestamptz, state public.checklist_state, done_source text,
  done_at timestamptz, done_by uuid, done_by_name text, customized boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_starts timestamptz;
  v_ends   timestamptz;
  v_own    boolean;
  v_data   jsonb;
begin
  if not public.checklist_can_read() then
    raise exception 'founders only' using errcode = '42501';
  end if;
  select e.starts_at, e.ends_at into v_starts, v_ends from public.events e where e.id = p_event;
  if not found then
    raise exception 'no such event' using errcode = '23503';
  end if;
  v_own := exists (select 1 from public.event_checklists c where c.event_id = p_event);

  -- When the data last made each auto step true (null = not yet).
  v_data := jsonb_build_object(
    'luma_before', (select i.before_imported_at from public.attendance_imports i where i.event_id = p_event),
    'pair', (select r.published_at from public.pair_rounds r where r.event_id = p_event and r.status = 'published'),
    'material', (select min(f.created_at) from public.event_files f
                 where f.event_id = p_event and f.status = 'published'
                   and (f.kind = 'lesson' or f.category in ('slides', 'resources'))),
    'summary', (select min(x) from (
                  select min(f.created_at) as x from public.event_files f
                  where f.event_id = p_event and f.status = 'published' and f.kind = 'pdf' and f.category = 'summary'
                  union all
                  select c.updated_at from public.event_content c
                  where c.event_id = p_event and c.section = 'summary' and c.status = 'published'
                ) t),
    'attendance_after', (select i.after_imported_at from public.attendance_imports i where i.event_id = p_event)
  );

  return query
  with steps as (
    select s.id, s.position, s.phase, s.title, s.owner_id, s.auto, s.state, s.state_by, s.state_at
    from public.event_checklist_steps s where v_own and s.event_id = p_event
    union all
    select d.id, d.position, d.phase, d.title, d.owner_id, d.auto,
           'open'::public.checklist_state, null::uuid, null::timestamptz
    from public.checklist_default_steps d where not v_own
  )
  select s.id, s.position, s.phase, s.title, s.owner_id, o.full_name, s.auto,
         case s.phase
           when 'before' then v_starts
           else (((v_ends at time zone 'Asia/Jerusalem')::date + 1)::timestamp at time zone 'Asia/Jerusalem')
         end,
         case when s.state <> 'open' then s.state
              when s.auto is not null and (v_data ->> s.auto::text) is not null then 'done'::public.checklist_state
              else 'open'::public.checklist_state end,
         case when s.state <> 'open' then 'manual'
              when s.auto is not null and (v_data ->> s.auto::text) is not null then 'data' end,
         case when s.state <> 'open' then s.state_at
              when s.auto is not null then (v_data ->> s.auto::text)::timestamptz end,
         case when s.state <> 'open' then s.state_by end,
         case when s.state <> 'open' then b.full_name end,
         v_own
  from steps s
  left join public.members o on o.id = s.owner_id
  left join public.members b on b.id = s.state_by and s.state <> 'open'
  order by s.position, s.id;
end;
$$;

-- The default list (what future sessions get).
create or replace function public.checklist_default()
returns table (
  step_id uuid, "position" int, phase public.checklist_phase, title text,
  owner_id uuid, owner_name text, auto public.checklist_auto
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.checklist_can_read() then
    raise exception 'founders only' using errcode = '42501';
  end if;
  return query
  select d.id, d.position, d.phase, d.title, d.owner_id, o.full_name, d.auto
  from public.checklist_default_steps d
  left join public.members o on o.id = d.owner_id
  order by d.position, d.id;
end;
$$;

-- Who can own a step: active founders and admin-job holders. Names only, never an email.
create or replace function public.checklist_owner_choices()
returns table (member_id uuid, full_name text, is_founder boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.checklist_can_read() then
    raise exception 'founders only' using errcode = '42501';
  end if;
  return query
  select m.id, m.full_name, exists (select 1 from public.founders f where f.member_id = m.id)
  from public.members m
  where m.status = 'active'
    and (exists (select 1 from public.founders f where f.member_id = m.id)
         or exists (select 1 from public.admin_jobs j where j.member_id = m.id))
  order by m.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writes: founders only
-- ---------------------------------------------------------------------------
-- Tick a step: 'done', 'not_needed' (a recorded manual mark) or back to 'open'.
create or replace function public.checklist_set_state(p_event uuid, p_step uuid, p_state public.checklist_state)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.assert_founder();
  v_id uuid;
begin
  if p_state is null then
    raise exception 'state must be open, done or not_needed' using errcode = '22023';
  end if;
  perform public.checklist_materialize(p_event, v_me);
  v_id := public.checklist_event_step(p_event, p_step);
  if v_id is null then
    raise exception 'no such step' using errcode = 'P0002';
  end if;
  update public.event_checklist_steps s set
    state = p_state,
    state_by = case when p_state = 'open' then null else v_me end,
    state_at = case when p_state = 'open' then null else now() end,
    updated_by = v_me, updated_at = now()
  where s.id = v_id;
end;
$$;

-- Add a step at the end. 'event': this session only. 'default': the default list (future sessions),
-- and this session too when it has its own list.
create or replace function public.checklist_add_step(
  p_event uuid, p_title text, p_phase public.checklist_phase, p_owner uuid, p_scope text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me      uuid := public.assert_founder();
  v_title   text := public.checklist_clean_title(p_title);
  v_default uuid;
  v_id      uuid;
begin
  perform public.checklist_check_scope(p_event, p_scope);
  if p_phase is null then
    raise exception 'phase must be before or after' using errcode = '22023';
  end if;
  perform public.checklist_check_owner(p_owner);

  if p_scope = 'default' then
    perform public.checklist_freeze_past(v_me);
    if (select count(*) from public.checklist_default_steps) >= 30 then
      raise exception 'at most 30 steps' using errcode = '54000';
    end if;
    insert into public.checklist_default_steps (position, phase, title, owner_id, updated_by)
    values (coalesce((select max(d.position) from public.checklist_default_steps d), 0) + 1, p_phase, v_title, p_owner, v_me)
    returning id into v_default;
    v_id := v_default;
    if p_event is null or not exists (select 1 from public.event_checklists c where c.event_id = p_event) then
      return v_id;
    end if;
  else
    perform public.checklist_materialize(p_event, v_me);
  end if;

  if (select count(*) from public.event_checklist_steps s where s.event_id = p_event) >= 30 then
    raise exception 'at most 30 steps' using errcode = '54000';
  end if;
  insert into public.event_checklist_steps (event_id, default_step_id, position, phase, title, owner_id, updated_by)
  values (p_event, v_default,
          coalesce((select max(s.position) from public.event_checklist_steps s where s.event_id = p_event), 0) + 1,
          p_phase, v_title, p_owner, v_me)
  returning id into v_id;
  return coalesce(v_default, v_id);
end;
$$;

-- Rename a step, move it between before/after, or change its owner (the whole form).
create or replace function public.checklist_update_step(
  p_event uuid, p_step uuid, p_title text, p_phase public.checklist_phase, p_owner uuid, p_scope text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me      uuid := public.assert_founder();
  v_title   text := public.checklist_clean_title(p_title);
  v_default uuid;
  v_id      uuid;
begin
  perform public.checklist_check_scope(p_event, p_scope);
  if p_phase is null then
    raise exception 'phase must be before or after' using errcode = '22023';
  end if;
  perform public.checklist_check_owner(p_owner);

  if p_scope = 'default' then
    v_default := public.checklist_default_step(p_step);
    if v_default is null then
      raise exception 'this step is only on one session' using errcode = 'P0002';
    end if;
    perform public.checklist_freeze_past(v_me);
    update public.checklist_default_steps d set
      title = v_title, phase = p_phase, owner_id = p_owner, updated_by = v_me, updated_at = now()
    where d.id = v_default;
    if p_event is null then return; end if;
    v_id := (select s.id from public.event_checklist_steps s where s.event_id = p_event and s.default_step_id = v_default);
    if v_id is null then return; end if;
  else
    perform public.checklist_materialize(p_event, v_me);
    v_id := public.checklist_event_step(p_event, p_step);
    if v_id is null then
      raise exception 'no such step' using errcode = 'P0002';
    end if;
  end if;

  update public.event_checklist_steps s set
    title = v_title, phase = p_phase, owner_id = p_owner, updated_by = v_me, updated_at = now()
  where s.id = v_id;
end;
$$;

-- Remove a step. 'default' removes it from the default list and from this session's own list.
create or replace function public.checklist_remove_step(p_event uuid, p_step uuid, p_scope text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me      uuid := public.assert_founder();
  v_default uuid;
  v_id      uuid;
begin
  perform public.checklist_check_scope(p_event, p_scope);
  if p_scope = 'default' then
    v_default := public.checklist_default_step(p_step);
    if v_default is null then
      raise exception 'this step is only on one session' using errcode = 'P0002';
    end if;
    perform public.checklist_freeze_past(v_me);
    if p_event is not null then
      delete from public.event_checklist_steps s where s.event_id = p_event and s.default_step_id = v_default;
    end if;
    delete from public.checklist_default_steps d where d.id = v_default;
  else
    perform public.checklist_materialize(p_event, v_me);
    v_id := public.checklist_event_step(p_event, p_step);
    if v_id is null then
      raise exception 'no such step' using errcode = 'P0002';
    end if;
    delete from public.event_checklist_steps s where s.id = v_id;
  end if;
end;
$$;

-- New order: p_step_ids is the whole list, every step exactly once. 'default' reorders the default
-- list; the session's own list (if any) then puts its default steps in that order, in the places
-- they already hold, so steps added to this session only stay where they are.
create or replace function public.checklist_reorder(p_event uuid, p_step_ids uuid[], p_scope text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me  uuid := public.assert_founder();
  v_ids uuid[];
begin
  perform public.checklist_check_scope(p_event, p_scope);

  if p_scope = 'default' then
    v_ids := array(select public.checklist_default_step(x) from unnest(coalesce(p_step_ids, '{}'::uuid[])) with ordinality u(x, n) order by n);
    if array_position(v_ids, null) is not null
       or cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x)
       or cardinality(v_ids) <> (select count(*) from public.checklist_default_steps)
       or exists (select 1 from public.checklist_default_steps d where d.id <> all (v_ids)) then
      raise exception 'the new order must list every step once' using errcode = '22023';
    end if;
    perform public.checklist_freeze_past(v_me);
    update public.checklist_default_steps d set position = u.n, updated_by = v_me, updated_at = now()
    from unnest(v_ids) with ordinality u(x, n) where d.id = u.x;
    if p_event is null then return; end if;
    -- The session's default steps take the slots they already hold, in the new default order.
    with linked as (
      select s.id, s.position, d.position as new_rank
      from public.event_checklist_steps s join public.checklist_default_steps d on d.id = s.default_step_id
      where s.event_id = p_event
    ), slots as (
      select position, row_number() over (order by position, id) as k from linked
    ), ranked as (
      select id, row_number() over (order by new_rank) as k from linked
    )
    update public.event_checklist_steps s set position = sl.position, updated_by = v_me, updated_at = now()
    from ranked r join slots sl on sl.k = r.k
    where s.id = r.id;
    return;
  end if;

  perform public.checklist_materialize(p_event, v_me);
  v_ids := array(select public.checklist_event_step(p_event, x) from unnest(coalesce(p_step_ids, '{}'::uuid[])) with ordinality u(x, n) order by n);
  if array_position(v_ids, null) is not null
     or cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x)
     or cardinality(v_ids) <> (select count(*) from public.event_checklist_steps s where s.event_id = p_event) then
    raise exception 'the new order must list every step once' using errcode = '22023';
  end if;
  update public.event_checklist_steps s set position = u.n, updated_by = v_me, updated_at = now()
  from unnest(v_ids) with ordinality u(x, n) where s.id = u.x;
end;
$$;

-- Back to the default: this session drops its own list (and its ticks) and follows the default again.
create or replace function public.checklist_reset_event(p_event uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.assert_founder();
begin
  delete from public.event_checklists c where c.event_id = p_event;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.checklist_can_read(), public.checklist_clean_title(text), public.checklist_check_owner(uuid),
  public.checklist_materialize(uuid, uuid), public.checklist_freeze_past(uuid),
  public.checklist_event_step(uuid, uuid), public.checklist_default_step(uuid),
  public.checklist_check_scope(uuid, text),
  public.checklist_for_event(uuid), public.checklist_default(), public.checklist_owner_choices(),
  public.checklist_set_state(uuid, uuid, public.checklist_state),
  public.checklist_add_step(uuid, text, public.checklist_phase, uuid, text),
  public.checklist_update_step(uuid, uuid, text, public.checklist_phase, uuid, text),
  public.checklist_remove_step(uuid, uuid, text),
  public.checklist_reorder(uuid, uuid[], text),
  public.checklist_reset_event(uuid)
  from public, anon, authenticated;

-- checklist_can_read() only says whether the CALLER may read (the RLS policies above call it).
grant execute on function
  public.checklist_can_read(),
  public.checklist_for_event(uuid), public.checklist_default(), public.checklist_owner_choices(),
  public.checklist_set_state(uuid, uuid, public.checklist_state),
  public.checklist_add_step(uuid, text, public.checklist_phase, uuid, text),
  public.checklist_update_step(uuid, uuid, text, public.checklist_phase, uuid, text),
  public.checklist_remove_step(uuid, uuid, text),
  public.checklist_reorder(uuid, uuid[], text),
  public.checklist_reset_event(uuid)
  to authenticated;
