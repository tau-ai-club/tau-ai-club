-- Meeting feedback and the meeting photos area (DECISIONS 03.12, the two newest rows).
--
-- 1. MEETING FEEDBACK (replaces the Google Form: the same 3 questions)
--    * meeting_feedback: one answer per member per meeting: a score 1-5 (required), "notes for
--      improvement" and "notes to keep" (both optional free text).
--    * Answers open when the meeting starts (events.starts_at <= now()), for published meetings.
--      A member can change their own answer any time after.
--    * ANONYMOUS TO FOUNDERS: the table has no admin policy and no admin grant. A member reads only
--      their own row (RLS). Founders and the site owner get the results only through
--      admin_feedback_results(), which returns per meeting the answer count, the average, the
--      spread of scores and the notes, with NO member id, name, email or timestamp, and the notes in
--      an order that has nothing to do with who or when (md5 of the row's random id). Nobody can
--      write the table directly: save_my_feedback() is the only way in.
--
-- 2. MEETING PHOTOS (members only)
--    * A new admin job 'photos', handed out like 'attendance' (admin_set_job, by member id, in SQL).
--      Founders and the site owner hold every job, so they can upload too.
--    * meeting_photos: up to 10 per meeting, each pointing at an object in the PRIVATE Storage bucket
--      `meeting-photos` (jpeg / png / webp, 8 MB each).
--    * meeting_albums: the meeting's Google Drive folder link (https://drive.google.com/... only). It
--      lives apart from `events` on purpose: events is readable by guests, the link is for members.
--      The site never reads Drive; it only shows the button.
--    * Members read photos and albums of published meetings, and Storage lets a member read (and so
--      sign a URL for) only an object that a meeting_photos row of a published meeting points at.
--      The photos job reads every meeting (drafts too, to pick one) and writes through the RPCs
--      below. Nobody writes the two tables directly.
--
-- Postgres can't use a new enum value in the transaction that adds it, so the job is checked by
-- has_photos_job() comparing the job as text (same as 20261202120000_attendance_job.sql).
-- Every function is `set search_path = ''` and fully qualifies names.

alter type public.admin_job add value if not exists 'photos';

-- ---------------------------------------------------------------------------
-- Identity helpers for the photos job
-- ---------------------------------------------------------------------------
create or replace function public.has_photos_job()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (
        select 1 from public.admin_jobs j
        where j.member_id = public.current_member_id() and j.job::text = 'photos'
      )
$$;

create or replace function public.assert_photos_job()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_photos_job() then
    raise exception 'admins only' using errcode = '42501';
  end if;
end;
$$;

-- What the caller may see in admin: same as 20261202120000_attendance_job.sql plus `photos`.
-- The returned columns change, so the function is dropped and made again (grants below).
drop function public.my_admin_access();
create function public.my_admin_access()
returns table (full_access boolean, material boolean, pair boolean, founder boolean, board boolean, attendance boolean, photos boolean)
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
         public.has_photos_job()
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.meeting_feedback (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  member_id    uuid not null references public.members (id) on delete cascade,
  score        smallint not null check (score between 1 and 5),
  improve_note text check (improve_note is null or char_length(improve_note) between 1 and 2000),
  keep_note    text check (keep_note is null or char_length(keep_note) between 1 and 2000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (event_id, member_id)
);
create index meeting_feedback_event_idx on public.meeting_feedback (event_id);

create table public.meeting_photos (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  -- Object name in the `meeting-photos` bucket: <event slug>/<uuid>.<jpg|png|webp>
  path        text not null unique
              check (path ~ '^[a-z0-9][a-z0-9-]*/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  sort        smallint not null check (sort between 1 and 10),
  uploaded_by uuid references public.members (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index meeting_photos_event_idx on public.meeting_photos (event_id, sort);

create table public.meeting_albums (
  event_id   uuid primary key references public.events (id) on delete cascade,
  -- A Google Drive link only (a folder link, usually with ?usp=sharing). Members get a button to it.
  drive_url  text not null
             check (char_length(drive_url) <= 300 and drive_url ~ '^https://drive\.google\.com/[A-Za-z0-9/_?=&.%+:#-]+$'),
  updated_by uuid references public.members (id) on delete set null,
  updated_at timestamptz not null default now()
);

revoke all on public.meeting_feedback, public.meeting_photos, public.meeting_albums from public, anon, authenticated;
grant select on public.meeting_feedback, public.meeting_photos, public.meeting_albums to authenticated;
alter table public.meeting_feedback enable row level security;
alter table public.meeting_photos   enable row level security;
alter table public.meeting_albums   enable row level security;

-- ---------------------------------------------------------------------------
-- Reads (RLS)
-- ---------------------------------------------------------------------------
-- Feedback: a member reads their own answer. Nobody else, founders and the owner included.
create policy "a member reads their own feedback"
  on public.meeting_feedback for select to authenticated
  using (member_id = (select public.current_member_id()));

-- Photos and albums: members, for published meetings.
create policy "members read photos of published meetings"
  on public.meeting_photos for select to authenticated
  using (
    (select public.is_member())
    and exists (select 1 from public.events e where e.id = meeting_photos.event_id and e.status = 'published')
  );
create policy "members read albums of published meetings"
  on public.meeting_albums for select to authenticated
  using (
    (select public.is_member())
    and exists (select 1 from public.events e where e.id = meeting_albums.event_id and e.status = 'published')
  );
-- The photos job (and so founders and the owner) reads everything, drafts too, and every meeting.
create policy "photos job reads photos"
  on public.meeting_photos for select to authenticated
  using ((select public.has_photos_job()));
create policy "photos job reads albums"
  on public.meeting_albums for select to authenticated
  using ((select public.has_photos_job()));
create policy "photos job reads all events"
  on public.events for select to authenticated
  using ((select public.has_photos_job()));

-- ---------------------------------------------------------------------------
-- Feedback: members
-- ---------------------------------------------------------------------------
-- Give or change my answer. Open from the meeting's start, for published meetings. Returns nothing.
create or replace function public.save_my_feedback(p_event uuid, p_score integer, p_improve text, p_keep text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me      uuid := public.current_member_id();
  v_starts  timestamptz;
  v_improve text := nullif(btrim(coalesce(p_improve, '')), '');
  v_keep    text := nullif(btrim(coalesce(p_keep, '')), '');
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if p_score is null or p_score < 1 or p_score > 5 then
    raise exception 'bad_score' using errcode = '22023';
  end if;
  if char_length(coalesce(v_improve, '')) > 2000 or char_length(coalesce(v_keep, '')) > 2000 then
    raise exception 'note_too_long' using errcode = '22001';
  end if;
  select e.starts_at into v_starts from public.events e where e.id = p_event and e.status = 'published';
  if not found then
    raise exception 'unknown_event' using errcode = '22023';
  end if;
  if v_starts > now() then
    raise exception 'feedback_not_open' using errcode = 'P0001';
  end if;
  insert into public.meeting_feedback as f (event_id, member_id, score, improve_note, keep_note)
  values (p_event, v_me, p_score, v_improve, v_keep)
  on conflict (event_id, member_id) do update
    set score = excluded.score, improve_note = excluded.improve_note, keep_note = excluded.keep_note, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback: the results for founders and the site owner. ANONYMOUS: no member id, name, email or time.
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
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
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
-- Photos: the photos job (founders and the owner hold every job)
-- ---------------------------------------------------------------------------
-- List an uploaded object as a photo of a meeting. At most 10 per meeting; the object must already be
-- in the bucket under this meeting's name. Returns the new photo's id.
create or replace function public.photos_register(p_event uuid, p_path text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_n    integer;
  v_id   uuid;
begin
  perform public.assert_photos_job();
  select e.slug into v_slug from public.events e where e.id = p_event;
  if not found then
    raise exception 'unknown_event' using errcode = '22023';
  end if;
  if p_path is null or left(p_path, char_length(v_slug) + 1) <> v_slug || '/' then
    raise exception 'bad_path' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'meeting-photos' and o.name = p_path) then
    raise exception 'no_such_object' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('meeting_photos:' || p_event::text));
  select count(*) into v_n from public.meeting_photos p where p.event_id = p_event;
  if v_n >= 10 then
    raise exception 'too_many_photos' using errcode = '54000';
  end if;
  insert into public.meeting_photos (event_id, path, sort, uploaded_by)
  values (p_event, p_path, (select min(g) from generate_series(1, 10) g
            where not exists (select 1 from public.meeting_photos p where p.event_id = p_event and p.sort = g)), public.current_member_id())
  returning id into v_id;
  return v_id;
end;
$$;

-- Take a photo off the meeting. Returns its object name so the app can remove the file from Storage
-- (a file can't be deleted by SQL). Empty if it was already gone.
create or replace function public.photos_remove(p_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_path  text;
  v_event uuid;
begin
  perform public.assert_photos_job();
  delete from public.meeting_photos p where p.id = p_id returning p.path, p.event_id into v_path, v_event;
  -- Close the gap (1..n again), so the order stays tidy; photos_register also takes the lowest free place.
  if v_event is not null then
    update public.meeting_photos p set sort = o.n
    from (select q.id, (row_number() over (order by q.sort))::smallint as n
          from public.meeting_photos q where q.event_id = v_event) o
    where p.id = o.id and p.sort <> o.n;
  end if;
  return v_path;
end;
$$;

-- Put a meeting's photos in this order (the first is the big one in the collage). The list must be
-- exactly that meeting's photos.
create or replace function public.photos_set_order(p_event uuid, p_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_photos_job();
  if p_ids is null
     or (select count(*) from public.meeting_photos p where p.event_id = p_event) <> coalesce(array_length(p_ids, 1), 0)
     or (select count(distinct x) from unnest(p_ids) as x) <> coalesce(array_length(p_ids, 1), 0)
     or exists (select 1 from unnest(p_ids) as x where not exists (select 1 from public.meeting_photos p where p.id = x and p.event_id = p_event)) then
    raise exception 'bad_order' using errcode = '22023';
  end if;
  update public.meeting_photos p set sort = o.n
  from (select x as id, ord::smallint as n from unnest(p_ids) with ordinality as t(x, ord)) o
  where p.id = o.id;
end;
$$;

-- Set (or, with an empty link, clear) the meeting's Google Drive folder link.
create or replace function public.photos_set_album(p_event uuid, p_url text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.assert_photos_job();
  if not exists (select 1 from public.events e where e.id = p_event) then
    raise exception 'unknown_event' using errcode = '22023';
  end if;
  if v_url is null then
    delete from public.meeting_albums a where a.event_id = p_event;
    return;
  end if;
  if char_length(v_url) > 300 or v_url !~ '^https://drive\.google\.com/[A-Za-z0-9/_?=&.%+:#-]+$' then
    raise exception 'bad_link' using errcode = '23514';
  end if;
  insert into public.meeting_albums as a (event_id, drive_url, updated_by)
  values (p_event, v_url, public.current_member_id())
  on conflict (event_id) do update set drive_url = excluded.drive_url, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: the private bucket (images only, 8 MB each)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meeting-photos', 'meeting-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Members read (and so can sign a URL for) an object only while a photo row of a published meeting points at it.
create policy "members read meeting photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'meeting-photos'
    and (select public.is_member())
    and exists (
      select 1
      from public.meeting_photos p
      join public.events e on e.id = p.event_id
      where p.path = storage.objects.name and e.status = 'published'
    )
  );
create policy "photos job reads meeting photo files"
  on storage.objects for select to authenticated
  using (bucket_id = 'meeting-photos' and (select public.has_photos_job()));
create policy "photos job uploads meeting photo files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'meeting-photos' and (select public.has_photos_job()));
create policy "photos job deletes meeting photo files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'meeting-photos' and (select public.has_photos_job()));

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.has_photos_job(), public.assert_photos_job(), public.my_admin_access(),
  public.save_my_feedback(uuid, integer, text, text), public.admin_feedback_results(),
  public.photos_register(uuid, text), public.photos_remove(uuid), public.photos_set_order(uuid, uuid[]),
  public.photos_set_album(uuid, text)
  from public, anon, authenticated;
-- has_photos_job() only says whether the CALLER holds it (the RLS policies above call it).
grant execute on function
  public.has_photos_job(), public.my_admin_access(),
  public.save_my_feedback(uuid, integer, text, text), public.admin_feedback_results(),
  public.photos_register(uuid, text), public.photos_remove(uuid), public.photos_set_order(uuid, uuid[]),
  public.photos_set_album(uuid, text)
  to authenticated;
