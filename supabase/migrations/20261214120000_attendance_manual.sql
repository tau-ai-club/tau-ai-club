-- Manual attendance, per session (DECISIONS 14.12, option B): the attendance editor can mark a member
-- came / didn't come / not registered by hand, and a Luma upload later does not overwrite that mark.
--
-- How it fits:
--   * public.attendance stays the one place everything reads ("the effective attendance": the grid, a
--     member's history, pAIr, /me). A manual mark is written there with source 'manual'.
--       came           -> status 'checked_in'  (checked_in_at: the file's time if it had one, else now)
--       didn't come    -> status 'no_show'
--       not registered -> no row
--   * public.attendance_manual remembers WHICH marks are manual, who set them and when, and what the Luma
--     file says about that member for that session (file_status / file_checked_in_at), so "return to the
--     file's value" is possible and a re-upload can refresh that snapshot without touching the mark.
--   * Writes only through the three functions below, each starting with assert_attendance_job() (the
--     editor only, 20261213120000_attendance_editor.sql). No write grants on any table.
--   * Founders and the owner read attendance_manual (the grid shows a dot on manual marks), they can't write.

alter table public.attendance drop constraint attendance_source_check;
alter table public.attendance add constraint attendance_source_check check (source in ('luma_csv', 'manual'));

create table public.attendance_manual (
  event_id          uuid not null references public.events (id) on delete cascade,
  member_id         uuid not null references public.members (id) on delete cascade,
  status            text not null check (status in ('checked_in', 'no_show', 'not_registered')),
  file_status       public.attendance_status,   -- what the last Luma file said (null: the member was not in it)
  file_checked_in_at timestamptz,
  set_by            uuid references public.members (id) on delete set null,
  set_at            timestamptz not null default now(),
  primary key (event_id, member_id)
);
create index attendance_manual_member_idx on public.attendance_manual (member_id);

revoke all on public.attendance_manual from public, anon, authenticated;
grant select on public.attendance_manual to authenticated;
alter table public.attendance_manual enable row level security;
create policy "attendance viewers read manual marks"
  on public.attendance_manual for select to authenticated
  using ((select public.has_attendance_job()));

-- ---------------------------------------------------------------------------
-- Mark a member by hand
-- ---------------------------------------------------------------------------
create or replace function public.attendance_set_manual(p_event_id uuid, p_member_id uuid, p_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.current_member_id();
  v_cur  public.attendance%rowtype;
  v_man  public.attendance_manual%rowtype;
  v_file_status public.attendance_status;
  v_file_at     timestamptz;
begin
  perform public.assert_attendance_job();
  if p_status is null or p_status not in ('checked_in', 'no_show', 'not_registered') then
    raise exception 'status must be checked_in, no_show or not_registered' using errcode = '22023';
  end if;
  if not exists (select 1 from public.events e where e.id = p_event_id and e.starts_at <= now()) then
    raise exception 'unknown event, or it has not started' using errcode = '22023';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.status = 'active') then
    raise exception 'unknown member' using errcode = '22023';
  end if;

  select * into v_man from public.attendance_manual m where m.event_id = p_event_id and m.member_id = p_member_id;
  if found then
    v_file_status := v_man.file_status;
    v_file_at := v_man.file_checked_in_at;
  else
    -- First manual mark here: what is saved now still came from the file; remember it.
    select * into v_cur from public.attendance a where a.event_id = p_event_id and a.member_id = p_member_id;
    if found then
      v_file_status := v_cur.status;
      v_file_at := v_cur.checked_in_at;
    end if;
  end if;

  insert into public.attendance_manual as m (event_id, member_id, status, file_status, file_checked_in_at, set_by, set_at)
    values (p_event_id, p_member_id, p_status, v_file_status, v_file_at, v_me, now())
    on conflict (event_id, member_id) do update
      set status = excluded.status, set_by = excluded.set_by, set_at = excluded.set_at;

  if p_status = 'not_registered' then
    delete from public.attendance a where a.event_id = p_event_id and a.member_id = p_member_id;
  else
    insert into public.attendance as a (event_id, member_id, status, checked_in_at, source, imported_at, imported_by)
      values (p_event_id, p_member_id, p_status::public.attendance_status,
              case when p_status = 'checked_in' then coalesce(v_file_at, now()) end, 'manual', now(), v_me)
      on conflict (event_id, member_id) do update
        set status = excluded.status, checked_in_at = excluded.checked_in_at, source = 'manual',
            imported_at = excluded.imported_at, imported_by = excluded.imported_by;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Return a member's mark to what the Luma file says. Returns whether there was a manual mark.
-- ---------------------------------------------------------------------------
create or replace function public.attendance_reset_manual(p_event_id uuid, p_member_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_man public.attendance_manual%rowtype;
begin
  perform public.assert_attendance_job();
  select * into v_man from public.attendance_manual m where m.event_id = p_event_id and m.member_id = p_member_id;
  if not found then
    return false;
  end if;
  delete from public.attendance_manual m where m.event_id = p_event_id and m.member_id = p_member_id;
  if v_man.file_status is null then
    delete from public.attendance a where a.event_id = p_event_id and a.member_id = p_member_id;
  else
    insert into public.attendance as a (event_id, member_id, status, checked_in_at, source, imported_at, imported_by)
      values (p_event_id, p_member_id, v_man.file_status, v_man.file_checked_in_at, 'luma_csv', now(), public.current_member_id())
      on conflict (event_id, member_id) do update
        set status = excluded.status, checked_in_at = excluded.checked_in_at, source = 'luma_csv',
            imported_at = excluded.imported_at, imported_by = excluded.imported_by;
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- The Luma import keeps manual marks. Same body as 20261202120000_attendance_job.sql; only the commit
-- step changed: for members with a manual mark it refreshes the file snapshot and leaves the mark alone.
-- create or replace keeps the grants.
-- ---------------------------------------------------------------------------
create or replace function public.admin_import_attendance(p_event_id uuid, p_rows jsonb, p_commit boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ends      timestamptz;
  v_admin     uuid := public.current_member_id();
  v_members   jsonb;
  v_unmatched jsonb;
  v_total     int;
  v_ignored   int;
  v_g_reg     int;
  v_g_in      int;
begin
  perform public.assert_attendance_job();
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'rows must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'too many rows (max 5000)' using errcode = '22023';
  end if;
  select e.ends_at into v_ends from public.events e where e.id = p_event_id;
  if not found then
    raise exception 'unknown event' using errcode = '22023';
  end if;

  create temporary table if not exists pg_temp.att_rows (
    email extensions.citext, going boolean, checked_in boolean, checked_in_at timestamptz, member_id uuid,
    self_added boolean not null default false
  ) on commit drop;
  truncate pg_temp.att_rows;

  insert into pg_temp.att_rows (email, going, checked_in, checked_in_at)
  select lower(btrim(coalesce(x ->> 'email', '')))::extensions.citext,
         coalesce((x ->> 'going')::boolean, false),
         coalesce((x ->> 'checked_in')::boolean, false) or nullif(x ->> 'checked_in_at', '') is not null,
         nullif(x ->> 'checked_in_at', '')::timestamptz
  from jsonb_array_elements(p_rows) as x;

  v_total := (select count(*) from pg_temp.att_rows);
  delete from pg_temp.att_rows r where r.email::text !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or not (r.going or r.checked_in);
  v_ignored := v_total - (select count(*) from pg_temp.att_rows);

  update pg_temp.att_rows r set member_id = k.member_id, self_added = k.self_added
  from (
    select public.email_match_key(me.email::text) as key, me.member_id, false as self_added
    from public.member_emails me
    join public.members m on m.id = me.member_id and m.status = 'active'
    union
    select public.email_match_key(le.email::text), le.member_id, le.linked_by is not distinct from le.member_id
    from public.member_luma_emails le
    join public.members m on m.id = le.member_id and m.status = 'active'
  ) k
  where k.key = public.email_match_key(r.email::text);

  select count(distinct r.email), count(distinct r.email) filter (where r.checked_in)
    into v_g_reg, v_g_in
  from pg_temp.att_rows r where r.member_id is null;
  select coalesce(jsonb_agg(distinct r.email::text), '[]'::jsonb)
    into v_unmatched
  from pg_temp.att_rows r where r.member_id is null;

  create temporary table if not exists pg_temp.att_members (
    member_id uuid primary key, status public.attendance_status, checked_in_at timestamptz, self_added boolean
  ) on commit drop;
  truncate pg_temp.att_members;
  insert into pg_temp.att_members
  select r.member_id,
         case when bool_or(r.checked_in) then 'checked_in'
              when v_ends < now() then 'no_show'
              else 'registered' end::public.attendance_status,
         min(r.checked_in_at),
         bool_or(r.self_added)
  from pg_temp.att_rows r where r.member_id is not null
  group by r.member_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', a.member_id, 'full_name', m.full_name, 'status', a.status, 'checked_in_at', a.checked_in_at,
           'self_added', a.self_added)
         order by a.status, m.full_name), '[]'::jsonb)
    into v_members
  from pg_temp.att_members a join public.members m on m.id = a.member_id;

  if p_commit then
    -- Manual marks stay (DECISIONS 14.12). Remember what the new file says about those members, so
    -- "return to the file's value" gives the newest value.
    update public.attendance_manual mm
      set file_status = a.status, file_checked_in_at = a.checked_in_at
      from pg_temp.att_members a
      where mm.event_id = p_event_id and mm.member_id = a.member_id;
    update public.attendance_manual mm
      set file_status = null, file_checked_in_at = null
      where mm.event_id = p_event_id
        and not exists (select 1 from pg_temp.att_members a where a.member_id = mm.member_id);
    -- Everything else is replaced by the file, as before.
    delete from public.attendance a
      where a.event_id = p_event_id
        and not exists (select 1 from public.attendance_manual mm where mm.event_id = a.event_id and mm.member_id = a.member_id);
    insert into public.attendance (event_id, member_id, status, checked_in_at, source, imported_by)
      select p_event_id, a.member_id, a.status, a.checked_in_at, 'luma_csv', v_admin
      from pg_temp.att_members a
      where not exists (select 1 from public.attendance_manual mm where mm.event_id = p_event_id and mm.member_id = a.member_id);
    insert into public.attendance_imports as i (event_id, rows_total, guests_registered, guests_checked_in, imported_at, imported_by)
      values (p_event_id, v_total, v_g_reg, v_g_in, now(), v_admin)
      on conflict (event_id) do update
        set rows_total = excluded.rows_total, guests_registered = excluded.guests_registered,
            guests_checked_in = excluded.guests_checked_in, imported_at = excluded.imported_at,
            imported_by = excluded.imported_by;
  end if;

  truncate pg_temp.att_rows;
  truncate pg_temp.att_members;
  return jsonb_build_object(
    'members', v_members, 'rows_total', v_total, 'ignored', v_ignored,
    'guests_registered', v_g_reg, 'guests_checked_in', v_g_in, 'committed', p_commit,
    'unmatched', v_unmatched);
end;
$$;

revoke all on function public.attendance_set_manual(uuid, uuid, text), public.attendance_reset_manual(uuid, uuid) from public, anon, authenticated;
grant execute on function public.attendance_set_manual(uuid, uuid, text), public.attendance_reset_manual(uuid, uuid) to authenticated;
