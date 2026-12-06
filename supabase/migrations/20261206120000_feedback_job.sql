-- A 'feedback' admin job (DECISIONS 06.12): whoever holds it sees the meeting-feedback results
-- (/admin/feedback) exactly as founders do, and nothing else. Same pattern as the 'attendance',
-- 'photos' and 'tools' jobs: founders and the site owner keep everything; the job is given and taken
-- away with admin_set_job(member, 'feedback', on) by a founder or the owner, by member id, in SQL.
--
-- The results stay ANONYMOUS (20261204120000_feedback_and_photos.sql): the only way to read them is
-- admin_feedback_results(), which returns per meeting the answer count, the average, the spread of
-- scores and the notes, with no member id, name, email or time, and the notes in an order that says
-- nothing about who wrote them. This migration changes only WHO may call it (is_admin() becomes
-- has_feedback_job()); the body, columns and grants are the same. meeting_feedback itself still has
-- no admin policy: a feedback-job holder gets no table read, no event read (drafts), no members, no
-- emails, no write of any kind.
--
-- Postgres can't use a new enum value in the transaction that adds it, so the job is checked by
-- has_feedback_job() comparing the job as text (same as 'attendance', 'photos' and 'tools').
-- Every function is `set search_path = ''` and fully qualifies names.

alter type public.admin_job add value if not exists 'feedback';

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
create or replace function public.has_feedback_job()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (
        select 1 from public.admin_jobs j
        where j.member_id = public.current_member_id() and j.job::text = 'feedback'
      )
$$;

create or replace function public.assert_feedback_job()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_feedback_job() then
    raise exception 'admins only' using errcode = '42501';
  end if;
end;
$$;

-- What the caller may see in admin: as 20261205120000_toolbox.sql plus `feedback`.
-- The returned columns change, so the function is dropped and made again (grants below).
drop function public.my_admin_access();
create function public.my_admin_access()
returns table (full_access boolean, material boolean, pair boolean, founder boolean, board boolean, attendance boolean, photos boolean, tools boolean, feedback boolean)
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
         public.has_feedback_job()
$$;

-- ---------------------------------------------------------------------------
-- The results: same body as 20261204120000_feedback_and_photos.sql; only the caller check changed
-- (is_admin() to has_feedback_job(), which is true for founders and the owner too). create or
-- replace keeps the grants.
-- ---------------------------------------------------------------------------
create or replace function public.admin_feedback_results()
returns table (
  event_id uuid, slug text, title_he text, title_en text, starts_at timestamptz,
  answers integer, avg_score numeric, distribution integer[], improve jsonb, keep jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_feedback_job();
  return query
  select e.id, e.slug, e.title_he, e.title_en, e.starts_at,
         count(f.id)::integer,
         round(avg(f.score), 2),
         array[
           (count(f.id) filter (where f.score = 1))::integer, (count(f.id) filter (where f.score = 2))::integer,
           (count(f.id) filter (where f.score = 3))::integer, (count(f.id) filter (where f.score = 4))::integer,
           (count(f.id) filter (where f.score = 5))::integer],
         -- Notes in an order that says nothing about who wrote them or when.
         coalesce(jsonb_agg(f.improve_note order by md5(f.id::text)) filter (where f.improve_note is not null), '[]'::jsonb),
         coalesce(jsonb_agg(f.keep_note order by md5(f.id::text)) filter (where f.keep_note is not null), '[]'::jsonb)
  from public.events e
  left join public.meeting_feedback f on f.event_id = e.id
  where e.status = 'published' and e.starts_at <= now()
  group by e.id
  order by e.starts_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.has_feedback_job(), public.assert_feedback_job(), public.my_admin_access()
  from public, anon, authenticated;
-- has_feedback_job() only says whether the CALLER holds it.
grant execute on function public.has_feedback_job(), public.my_admin_access() to authenticated;
