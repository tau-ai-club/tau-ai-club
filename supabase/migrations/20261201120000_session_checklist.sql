-- The pre-session checklist and the founders' first-use guide (DECISIONS 01.12, with 30.11 "tracking
-- rules" and "final steps").
--
-- What:
--   * Each club session (event) has a checklist of steps before and after it, saved per session. The
--     management home shows each step as a square: done, late, or 'not needed' (a recorded manual mark).
--   * Founders change the list itself (add, remove, rename, reorder, an owner per step) and mark steps.
--   * The default list is the 5 steps of 30.11, seeded below by text, with no owners (owners are member
--     ids, set in the app; never names in git).
--   * Auto steps (auto_key) tick themselves from the data in the app (Luma imports, pAIr, material,
--     summary). A founder can't mark an auto step 'done' by hand, only 'not needed'.
--   * "Late" lives in the app: 'before' steps once the session starts, 'after' steps from the next day
--     (Israel time).
--
-- Default vs this session (DECISIONS 01.12, answered: the founder chooses each time):
--   * checklist_template_steps is the default list. A session has no list of its own until a founder
--     writes to it; then event_checklists gets a row and event_checklist_steps a copy. With no row in
--     event_checklists the app shows the default (so an emptied list stays empty).
--   * checklist_save_event changes one session; checklist_save_template changes the default for
--     sessions that don't have their own list. "This session and the default" =
--     checklist_save_event(..., p_also_default => true): both in one transaction.
--   * Before the default changes, every session that has already started and has no list of its own
--     gets one, so a past session's list never changes afterwards.
--
-- The first-use guide: founder_guide_progress remembers, per founder and guide, 'done' or 'skipped'.
-- Each founder reads and writes only their own row.
--
-- Who (DECISIONS 01.12 + 30.11):
--   * Founders write (assert_founder). The site owner reads the checklist, read-only. Editors
--     (material / pAIr jobs), members, outsiders and guests get nothing: no rows, and every RPC refuses.
--   * A step's owner is a founder or an admin-job holder (the pAIr and material people). Owning a step
--     doesn't let them see the checklist.
--
-- How it's enforced: RLS reads only, no write grants at all; every write is a security-definer RPC
-- that checks the caller. Every function is `set search_path = ''` and fully qualifies names.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.checklist_template_steps (
  id             uuid primary key default gen_random_uuid(),
  position       int not null check (position between 1 and 1000),
  phase          text not null check (phase in ('before', 'after')),
  title_he       text check (title_he is null or (char_length(title_he) between 1 and 120 and title_he = btrim(title_he))),
  title_en       text check (title_en is null or (char_length(title_en) between 1 and 120 and title_en = btrim(title_en))),
  auto_key       text check (auto_key in ('luma_before', 'pair', 'material', 'summary', 'luma_after')),
  default_owner  uuid references public.members (id) on delete set null,
  updated_by     uuid references public.members (id) on delete set null,
  updated_at     timestamptz not null default now(),
  check (title_he is not null or title_en is not null)
);

-- A row here = this session has its own list (possibly empty). No row = it follows the default.
create table public.event_checklists (
  event_id    uuid primary key references public.events (id) on delete cascade,
  created_by  uuid references public.members (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.event_checklist_steps (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references public.event_checklists (event_id) on delete cascade,
  -- The default step this was copied from (null: added to this session only, or the default is gone).
  template_step_id  uuid references public.checklist_template_steps (id) on delete set null,
  position          int not null check (position between 1 and 1000),
  phase             text not null check (phase in ('before', 'after')),
  title_he          text check (title_he is null or (char_length(title_he) between 1 and 120 and title_he = btrim(title_he))),
  title_en          text check (title_en is null or (char_length(title_en) between 1 and 120 and title_en = btrim(title_en))),
  auto_key          text check (auto_key in ('luma_before', 'pair', 'material', 'summary', 'luma_after')),
  owner_id          uuid references public.members (id) on delete set null,
  mark              text check (mark in ('done', 'not_needed')),
  marked_by         uuid references public.members (id) on delete set null,
  marked_at         timestamptz,
  updated_by        uuid references public.members (id) on delete set null,
  updated_at        timestamptz not null default now(),
  unique (event_id, template_step_id),
  check (title_he is not null or title_en is not null),
  check ((mark is null) = (marked_at is null)),
  check (mark is distinct from 'done' or auto_key is null)
);
create index event_checklist_steps_event_idx on public.event_checklist_steps (event_id, position);

create table public.founder_guide_progress (
  member_id   uuid not null references public.members (id) on delete cascade,
  guide       text not null check (guide ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  status      text not null check (status in ('done', 'skipped')),
  updated_at  timestamptz not null default now(),
  primary key (member_id, guide)
);

-- The default list (30.11, "final steps"). Text only; owners are set in the app by member id.
insert into public.checklist_template_steps (position, phase, title_he, title_en, auto_key) values
  (1, 'before', 'רשימת הנרשמים מלומה', 'Luma registrants', 'luma_before'),
  (2, 'before', 'משחק pAIr מוכן', 'pAIr game set up', 'pair'),
  (3, 'before', 'חומר ההרצאה עלה', 'Lecture material up', 'material'),
  (4, 'after',  'הסיכום עלה', 'Summary up', 'summary'),
  (5, 'after',  'נוכחות מעודכנת מלומה', 'Attendance updated from Luma', 'luma_after');

-- ---------------------------------------------------------------------------
-- Grants and RLS (reads only)
-- ---------------------------------------------------------------------------
revoke all on public.checklist_template_steps, public.event_checklists, public.event_checklist_steps,
              public.founder_guide_progress
  from public, anon, authenticated;
grant select on public.checklist_template_steps, public.event_checklists, public.event_checklist_steps,
                public.founder_guide_progress
  to authenticated;

alter table public.checklist_template_steps enable row level security;
alter table public.event_checklists         enable row level security;
alter table public.event_checklist_steps    enable row level security;
alter table public.founder_guide_progress   enable row level security;

create or replace function public.checklist_can_read()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_founder() or public.is_site_owner()
$$;

create policy "founders and owner read the default checklist" on public.checklist_template_steps
  for select to authenticated using ((select public.checklist_can_read()));
create policy "founders and owner read session checklists" on public.event_checklists
  for select to authenticated using ((select public.checklist_can_read()));
create policy "founders and owner read session checklist steps" on public.event_checklist_steps
  for select to authenticated using ((select public.checklist_can_read()));
create policy "a founder reads their own guide progress" on public.founder_guide_progress
  for select to authenticated
  using (member_id = (select public.current_member_id()) and (select public.is_founder()));

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable through the API)
-- ---------------------------------------------------------------------------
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

-- The list a save sends: a JSON array (at most 30), each step
-- {id: uuid|null, title_he, title_en, phase: 'before'|'after', owner_id: uuid|null}, in order.
-- auto_key is never read from the client.
create or replace function public.checklist_parse_steps(p_steps jsonb)
returns table (ord int, id uuid, title_he text, title_en text, phase text, owner_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r   record;
  v_he text;
  v_en text;
  v_ph text;
  v_ow uuid;
begin
  if p_steps is null or jsonb_typeof(p_steps) <> 'array' then
    raise exception 'steps must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_steps) > 30 then
    raise exception 'at most 30 steps' using errcode = '54000';
  end if;
  for r in select e.value as v, e.n::int as n from jsonb_array_elements(p_steps) with ordinality e(value, n) loop
    if jsonb_typeof(r.v) <> 'object' then
      raise exception 'each step must be an object' using errcode = '22023';
    end if;
    v_he := nullif(btrim(coalesce(r.v ->> 'title_he', '')), '');
    v_en := nullif(btrim(coalesce(r.v ->> 'title_en', '')), '');
    if v_he is null and v_en is null then
      raise exception 'a step needs a name' using errcode = '23514';
    end if;
    if char_length(coalesce(v_he, '')) > 120 or char_length(coalesce(v_en, '')) > 120 then
      raise exception 'a step name is at most 120 characters' using errcode = '23514';
    end if;
    v_ph := r.v ->> 'phase';
    if v_ph is null or v_ph not in ('before', 'after') then
      raise exception 'phase must be before or after' using errcode = '22023';
    end if;
    v_ow := nullif(r.v ->> 'owner_id', '')::uuid;
    perform public.checklist_check_owner(v_ow);
    ord := r.n; id := nullif(r.v ->> 'id', '')::uuid; title_he := v_he; title_en := v_en; phase := v_ph; owner_id := v_ow;
    return next;
  end loop;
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
  insert into public.event_checklist_steps
    (event_id, template_step_id, position, phase, title_he, title_en, auto_key, owner_id, updated_by)
  select p_event, t.id, t.position, t.phase, t.title_he, t.title_en, t.auto_key, t.default_owner, p_me
  from public.checklist_template_steps t;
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

-- The session's own step for an id the app passed: the copy's own id, or the default step it came
-- from (what the app shows while a session still follows the default).
create or replace function public.checklist_event_step(p_event uuid, p_step uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.event_checklist_steps s
  where s.event_id = p_event and (s.id = p_step or s.template_step_id = p_step)
  order by (s.id = p_step) desc
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Reads: founders and the site owner
-- ---------------------------------------------------------------------------
-- Everyone the checklist can name: founders, admin-job holders, and anyone already on a step (owner,
-- default owner, who marked it). For the owner picker and the squares. Names and photos, never an email.
create or replace function public.checklist_people()
returns table (member_id uuid, full_name text, photo_url text, is_founder boolean, jobs public.admin_job[])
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
    with ids as (
      select f.member_id as id from public.founders f
      union select j.member_id from public.admin_jobs j
      union select t.default_owner from public.checklist_template_steps t where t.default_owner is not null
      union select s.owner_id from public.event_checklist_steps s where s.owner_id is not null
      union select s.marked_by from public.event_checklist_steps s where s.marked_by is not null
    )
    select m.id, m.full_name, p.photo_url,
           exists (select 1 from public.founders f where f.member_id = m.id),
           coalesce(array(select j.job from public.admin_jobs j where j.member_id = m.id order by j.job), '{}')
    from ids
    join public.members m on m.id = ids.id
    left join public.profiles p on p.member_id = m.id
    order by m.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writes: founders only
-- ---------------------------------------------------------------------------
-- Mark one step: 'done', 'not_needed' (a recorded manual mark), or null to clear. Pass the session
-- step's id (p_step) or, while the session still follows the default, the default step's id
-- (p_template_step). An auto step can't be marked 'done' by hand: the data ticks it.
create or replace function public.checklist_mark(p_event uuid, p_step uuid, p_template_step uuid, p_mark text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.assert_founder();
  v_id   uuid;
  v_auto text;
begin
  if p_mark is not null and p_mark not in ('done', 'not_needed') then
    raise exception 'mark must be done, not_needed or null' using errcode = '22023';
  end if;
  perform public.checklist_materialize(p_event, v_me);
  v_id := public.checklist_event_step(p_event, coalesce(p_step, p_template_step));
  if v_id is null then
    raise exception 'no such step' using errcode = 'P0002';
  end if;
  select s.auto_key into v_auto from public.event_checklist_steps s where s.id = v_id;
  if p_mark = 'done' and v_auto is not null then
    raise exception 'this step ticks itself from the data' using errcode = '22023';
  end if;
  update public.event_checklist_steps s set
    mark = p_mark,
    marked_by = case when p_mark is null then null else v_me end,
    marked_at = case when p_mark is null then null else now() end,
    updated_by = v_me, updated_at = now()
  where s.id = v_id;
  return v_id;
end;
$$;

-- Replace one session's list in one step: the array order is the new order; a step with a known id
-- keeps its marks, auto_key and link to the default; a step with id null is new (no auto_key); a step
-- left out is removed. Ids may be the session's or, before its first save, the default's.
-- p_also_default = true ("this session and the default", in the same transaction): the default list
-- becomes this session's list (same steps, order, names and owners; steps added here are added to the
-- default and linked; default steps left out are removed from it). Sessions that already started get
-- their own copy first, as with checklist_save_template.
create or replace function public.checklist_save_event(p_event uuid, p_steps jsonb, p_also_default boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.assert_founder();
  r      record;
  v_id   uuid;
  v_kept uuid[] := '{}';
begin
  perform public.checklist_materialize(p_event, v_me);
  for r in select * from public.checklist_parse_steps(p_steps) order by ord loop
    if r.id is null then
      insert into public.event_checklist_steps (event_id, position, phase, title_he, title_en, owner_id, updated_by)
      values (p_event, r.ord, r.phase, r.title_he, r.title_en, r.owner_id, v_me)
      returning id into v_id;
    else
      v_id := public.checklist_event_step(p_event, r.id);
      if v_id is null then
        raise exception 'no such step' using errcode = 'P0002';
      end if;
      if v_id = any (v_kept) then
        raise exception 'a step is listed twice' using errcode = '22023';
      end if;
      update public.event_checklist_steps s set
        position = r.ord, phase = r.phase, title_he = r.title_he, title_en = r.title_en,
        owner_id = r.owner_id, updated_by = v_me, updated_at = now()
      where s.id = v_id;
    end if;
    v_kept := v_kept || v_id;
  end loop;
  delete from public.event_checklist_steps s where s.event_id = p_event and s.id <> all (v_kept);

  if not coalesce(p_also_default, false) then return; end if;
  perform public.checklist_freeze_past(v_me);
  -- Steps of this session with no default step yet get one, and are linked to it.
  for r in
    select s.id, s.position, s.phase, s.title_he, s.title_en, s.auto_key, s.owner_id
    from public.event_checklist_steps s where s.event_id = p_event and s.template_step_id is null
    order by s.position
  loop
    insert into public.checklist_template_steps (position, phase, title_he, title_en, auto_key, default_owner, updated_by)
    values (r.position, r.phase, r.title_he, r.title_en, r.auto_key, r.owner_id, v_me)
    returning id into v_id;
    update public.event_checklist_steps s set template_step_id = v_id where s.id = r.id;
  end loop;
  update public.checklist_template_steps t set
    position = s.position, phase = s.phase, title_he = s.title_he, title_en = s.title_en,
    default_owner = s.owner_id, updated_by = v_me, updated_at = now()
  from public.event_checklist_steps s
  where s.event_id = p_event and s.template_step_id = t.id;
  delete from public.checklist_template_steps t
  where not exists (select 1 from public.event_checklist_steps s where s.event_id = p_event and s.template_step_id = t.id);
end;
$$;

-- Replace the default list (future sessions), same shape. Sessions that have already started get
-- their own copy first, so their lists don't change. Sessions with their own list keep it.
create or replace function public.checklist_save_template(p_steps jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.assert_founder();
  r      record;
  v_id   uuid;
  v_kept uuid[] := '{}';
begin
  perform 1 from public.checklist_parse_steps(p_steps);  -- validate before freezing anything
  perform public.checklist_freeze_past(v_me);
  for r in select * from public.checklist_parse_steps(p_steps) order by ord loop
    if r.id is null then
      insert into public.checklist_template_steps (position, phase, title_he, title_en, default_owner, updated_by)
      values (r.ord, r.phase, r.title_he, r.title_en, r.owner_id, v_me)
      returning id into v_id;
    else
      v_id := (select t.id from public.checklist_template_steps t where t.id = r.id);
      if v_id is null then
        raise exception 'no such step' using errcode = 'P0002';
      end if;
      if v_id = any (v_kept) then
        raise exception 'a step is listed twice' using errcode = '22023';
      end if;
      update public.checklist_template_steps t set
        position = r.ord, phase = r.phase, title_he = r.title_he, title_en = r.title_en,
        default_owner = r.owner_id, updated_by = v_me, updated_at = now()
      where t.id = v_id;
    end if;
    v_kept := v_kept || v_id;
  end loop;
  delete from public.checklist_template_steps t where t.id <> all (v_kept);
end;
$$;

-- Back to the default: this session drops its own list (and its marks) and follows the default again.
create or replace function public.checklist_reset_event(p_event uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_founder();
  delete from public.event_checklists c where c.event_id = p_event;
end;
$$;

-- The first-use guide: the caller's own progress. p_status 'done' | 'skipped', or null to forget it
-- (the guide then shows again). Founders only.
create or replace function public.set_my_guide_progress(p_guide text, p_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.assert_founder();
begin
  if p_guide is null or p_guide !~ '^[a-z0-9][a-z0-9-]{0,39}$' then
    raise exception 'unknown guide' using errcode = '22023';
  end if;
  if p_status is null then
    delete from public.founder_guide_progress g where g.member_id = v_me and g.guide = p_guide;
    return;
  end if;
  if p_status not in ('done', 'skipped') then
    raise exception 'status must be done, skipped or null' using errcode = '22023';
  end if;
  if (select count(*) from public.founder_guide_progress g where g.member_id = v_me) >= 50 then
    raise exception 'too many guides' using errcode = '54000';
  end if;
  insert into public.founder_guide_progress (member_id, guide, status)
  values (v_me, p_guide, p_status)
  on conflict (member_id, guide) do update set status = excluded.status, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.checklist_can_read(), public.checklist_check_owner(uuid), public.checklist_parse_steps(jsonb),
  public.checklist_materialize(uuid, uuid), public.checklist_freeze_past(uuid),
  public.checklist_event_step(uuid, uuid),
  public.checklist_people(),
  public.checklist_mark(uuid, uuid, uuid, text),
  public.checklist_save_event(uuid, jsonb, boolean), public.checklist_save_template(jsonb),
  public.checklist_reset_event(uuid),
  public.set_my_guide_progress(text, text)
  from public, anon, authenticated;

-- checklist_can_read() only says whether the CALLER may read (the RLS policies above call it).
grant execute on function
  public.checklist_can_read(),
  public.checklist_people(),
  public.checklist_mark(uuid, uuid, uuid, text),
  public.checklist_save_event(uuid, jsonb, boolean), public.checklist_save_template(jsonb),
  public.checklist_reset_event(uuid),
  public.set_my_guide_progress(text, text)
  to authenticated;
