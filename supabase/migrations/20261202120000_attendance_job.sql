-- A third admin job, 'attendance' (DECISIONS 02.12): the member who handles Luma marks, before a
-- session, who registered / is coming, and after it, who actually came. Same pattern as the
-- 'material' and 'pair' jobs (20261130200000_admin_access.sql): founders and the site owner keep
-- everything; the job holder gets exactly the attendance part of "ניהול" and nothing else.
--
-- What the job holder gets (all through RLS or a checked RPC):
--   * reads: every event (drafts too, read-only, to pick the session), all attendance rows and the
--     import summaries (attendance_imports), and active members' rows (members: id, full name, role,
--     status, cohort; the same columns the pAIr job already reads; never an email, those live in
--     member_emails, which stays closed);
--   * the Luma import (admin_import_attendance): preview and save, before and after a session. It
--     answers with member ids, names and statuses, and the Luma addresses from the uploaded file that
--     matched no one (from the file the job holder uploaded; nothing else is read back);
--   * linking an unmatched Luma address to a member (attendance_link_luma_email), refused when the
--     address already belongs to another member (by mailbox key), and undoing a link they made
--     (attendance_unlink_luma_email). They can't read member_luma_emails or member_emails, and
--     admin_email_owner stays founders + owner only (it would map any address to a member).
-- What the job holder does NOT get: the founders' board, the checklist, editing events, places or
-- speakers, members' emails, phones or profiles, pAIr, material, jobs, or any other admin tab.
--
-- Postgres can't use a new enum value in the transaction that adds it, so the job is checked by
-- has_attendance_job() comparing the job as text. The job itself is granted later, by member id, in
-- the launch SQL (not here, and never by name in git); admin_set_job accepts it once this is applied.
-- Every function is `set search_path = ''` and fully qualifies names.

alter type public.admin_job add value if not exists 'attendance';

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
-- Full admins (founders, the site owner), or a member who holds the attendance job.
create or replace function public.has_attendance_job()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (
        select 1 from public.admin_jobs j
        where j.member_id = public.current_member_id() and j.job::text = 'attendance'
      )
$$;

create or replace function public.assert_attendance_job()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_attendance_job() then
    raise exception 'admins only' using errcode = '42501';
  end if;
end;
$$;

-- What the caller may see in admin: same as 20261130200000_admin_access.sql plus `attendance`.
-- The returned columns change, so the function is dropped and made again (grants below).
drop function public.my_admin_access();
create function public.my_admin_access()
returns table (full_access boolean, material boolean, pair boolean, founder boolean, board boolean, attendance boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin(),
         public.has_admin_job('material'),
         public.has_admin_job('pair'),
         public.is_founder(),
         public.is_founder() or public.is_site_owner(),
         public.has_attendance_job()
$$;

-- ---------------------------------------------------------------------------
-- Reads (RLS, read-only)
-- ---------------------------------------------------------------------------
create policy "attendance job reads all events"
  on public.events for select to authenticated
  using ((select public.has_attendance_job()));
create policy "attendance job reads attendance"
  on public.attendance for select to authenticated
  using ((select public.has_attendance_job()));
create policy "attendance job reads attendance imports"
  on public.attendance_imports for select to authenticated
  using ((select public.has_attendance_job()));
-- Names for the attendance lists; never emails (member_emails stays closed).
create policy "attendance job reads active members"
  on public.members for select to authenticated
  using (status = 'active' and (select public.has_attendance_job()));

-- ---------------------------------------------------------------------------
-- The Luma import: same body as 20261126000000_attendance_email_matching.sql; only the caller check
-- changed (assert_admin() to assert_attendance_job()). create or replace keeps its grants.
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

  -- A member's sign-in emails and the Luma addresses linked to them, matched by mailbox key.
  -- self_added: the match came through an address the member added themselves (shown to the
  -- admin in the preview, tau-security F3).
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

  -- Non-members: counted once per email, never kept.
  select count(distinct r.email), count(distinct r.email) filter (where r.checked_in)
    into v_g_reg, v_g_in
  from pg_temp.att_rows r where r.member_id is null;
  -- ...and listed back to the admin's browser (which sent them) so they can be linked. Not stored.
  select coalesce(jsonb_agg(distinct r.email::text), '[]'::jsonb)
    into v_unmatched
  from pg_temp.att_rows r where r.member_id is null;

  -- One row per member, even if they registered with two of their emails.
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
    delete from public.attendance a where a.event_id = p_event_id;
    insert into public.attendance (event_id, member_id, status, checked_in_at, source, imported_by)
      select p_event_id, a.member_id, a.status, a.checked_in_at, 'luma_csv', v_admin from pg_temp.att_members a;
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

-- ---------------------------------------------------------------------------
-- Link an unmatched Luma address to a member, and undo it
-- ---------------------------------------------------------------------------
-- Refused when the mailbox (by match key) is already another member's sign-in or Luma address, so a
-- Gmail dot variant of another member's email can't be pinned on the wrong person.
create or replace function public.attendance_link_luma_email(p_email text, p_member uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_key   text;
  v_owner uuid;
begin
  perform public.assert_attendance_job();
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'not an email address' using errcode = '22023';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member and m.status = 'active') then
    raise exception 'unknown member' using errcode = '22023';
  end if;
  v_key := public.email_match_key(v_email);
  v_owner := coalesce(
    (select e.member_id from public.member_emails e where public.email_match_key(e.email::text) = v_key limit 1),
    (select l.member_id from public.member_luma_emails l where public.email_match_key(l.email::text) = v_key limit 1));
  if v_owner = p_member then
    return;  -- already this member's
  end if;
  if v_owner is not null then
    raise exception 'this address belongs to another member' using errcode = '23505';
  end if;
  insert into public.member_luma_emails (email, member_id, linked_by)
  values (v_email::extensions.citext, p_member, public.current_member_id());
end;
$$;

-- Undo a link. The job holder removes only links they made; founders and the owner any.
-- Returns whether a link was removed.
create or replace function public.attendance_unlink_luma_email(p_email text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
  v_n  int;
begin
  perform public.assert_attendance_job();
  delete from public.member_luma_emails l
  where l.email = lower(btrim(coalesce(p_email, '')))::extensions.citext
    and (public.is_admin() or l.linked_by = v_me);
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.has_attendance_job(), public.assert_attendance_job(), public.my_admin_access(),
  public.attendance_link_luma_email(text, uuid), public.attendance_unlink_luma_email(text)
  from public, anon, authenticated;
-- has_attendance_job() only says whether the CALLER holds it (the RLS policies above call it).
grant execute on function
  public.has_attendance_job(), public.my_admin_access(),
  public.attendance_link_luma_email(text, uuid), public.attendance_unlink_luma_email(text)
  to authenticated;
