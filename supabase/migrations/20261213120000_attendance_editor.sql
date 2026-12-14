-- Attendance: ONE person edits, founders and the owner only look (DECISIONS 13.12).
--
-- Before: everyone with attendance access could upload the Luma lists and link Luma emails
-- (all founders, the site owner, and anyone holding the 'attendance' admin job).
-- Now:
--   * EDIT (upload before/after, link or unlink a Luma email): only a member who holds the
--     'attendance' admin_job. Founders and the owner do NOT get edit by being admins.
--   * SEE (the attendance screens, the grid, the CSV, the per-member history): as before,
--     has_attendance_job() = founders, the owner, or the job holder. Read-only.
-- Who holds the job is data (public.admin_jobs), not code: moving the editor to someone else is
-- one insert and one delete in the SQL editor (see the notes folder), no deploy.
--
-- The writes go only through three SECURITY DEFINER functions (admin_import_attendance,
-- attendance_link_luma_email, attendance_unlink_luma_email); each starts with
-- assert_attendance_job(). Redefining that one function moves all three. The tables have no
-- insert/update/delete grants for any app role, so there is no other write path.

create or replace function public.has_attendance_edit()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_jobs j
    where j.member_id = public.current_member_id() and j.job::text = 'attendance'
  )
$$;

-- Same name and signature as in 20261202120000_attendance_job.sql, so the three writing functions
-- keep calling it: it now asks for the edit right, not for "may see". create or replace keeps grants.
create or replace function public.assert_attendance_job()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_attendance_edit() then
    raise exception 'admins only' using errcode = '42501';
  end if;
end;
$$;

-- What the caller may see in admin: as 20261206120000_feedback_job.sql plus `attendance_edit`
-- (the app hides the upload and link controls with it; the functions above check again).
-- The returned columns change, so the function is dropped and made again (grants below).
drop function public.my_admin_access();
create function public.my_admin_access()
returns table (full_access boolean, material boolean, pair boolean, founder boolean, board boolean, attendance boolean, photos boolean, tools boolean, feedback boolean, attendance_edit boolean)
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
         public.has_attendance_job(),
         public.has_photos_job(),
         public.has_tools_job(),
         public.has_feedback_job(),
         public.has_attendance_edit()
$$;

revoke all on function public.has_attendance_edit(), public.my_admin_access() from public, anon, authenticated;
grant execute on function public.has_attendance_edit(), public.my_admin_access() to authenticated;

-- ---------------------------------------------------------------------------
-- Security M1 (13.12): Luma links decide who an upload marks present, so changing them is editing
-- attendance. Founders and the owner used to INSERT and DELETE member_luma_emails directly
-- ("admins manage luma emails", from 20261126000000_attendance_email_matching.sql). Now they only read.
-- Links are written through functions only: attendance_link_luma_email / attendance_unlink_luma_email
-- (editor only, above) and a member's own add_my_luma_email / remove_my_luma_email.
-- ---------------------------------------------------------------------------
drop policy "admins manage luma emails" on public.member_luma_emails;
create policy "admins read luma emails"
  on public.member_luma_emails for select to authenticated
  using ((select public.is_admin()));
revoke insert, update, delete on public.member_luma_emails from authenticated;

-- ---------------------------------------------------------------------------
-- Security S1 (13.12): the attendance editor changes only through SQL (the prod snippet in the notes
-- folder), never through admin_set_job. Same body as 20261130200000_admin_access.sql plus the refusal;
-- create or replace keeps the grants.
-- ---------------------------------------------------------------------------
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
  if p_job::text = 'attendance' then
    raise exception 'the attendance job is changed in SQL only' using errcode = '42501';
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
