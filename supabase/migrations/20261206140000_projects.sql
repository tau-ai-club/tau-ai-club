-- Projects in the shared area, "פרויקטים" (DECISIONS 06.12): members post what they built and members see it.
-- Live at once, with a "שימושי" like (one per member) and a report flag, the same as the Toolbox. No comments.
--
-- Who can do what
--   * Guests see NOTHING: no table or column is granted to anon, no policy lets anon in, and the cover
--     bucket is private. The pages are members-only; the database says the same.
--   * A signed-in member (is_member) reads published projects, adds one (project_add: max 6 a day), and
--     is then a builder of it. A builder adds or removes co-builders (other active members, max 6 builders in
--     all) and edits the project (project_update); any builder may hide it (project_set_status 'hidden').
--     Members like / un-like ("שימושי", project_toggle_vote, one each) and report (project_report: one report
--     per member per project, max 20 a day).
--   * The 'tools' job (founders and the owner hold every job) reads hidden projects and every report, edits or
--     hides / shows any project and clears the open reports. Nothing else. (Same job as the Toolbox: both are
--     the club's "shared things"; no new job.)
--   * Nobody writes any table directly. Every write is a security-definer RPC that checks the caller.
--   * Reading is through project_cards(): members only, and it returns each builder as id, display name and
--     photo path only. No member email, phone or contact detail is in any column of these tables.
--
-- Text is plain text (shown escaped by the site). Links: the live site is http(s), GitHub must be a github.com
-- user or repo link (table checks, so a direct RPC call can't store "javascript:"). Tools used: up to 8 short tags.
--
-- The cover picture is optional: Storage bucket `project-covers`, PRIVATE (members read it with a signed URL),
-- jpeg / png / webp, 3 MB. The site asks project_upload_start() for a name (a random uuid + extension, recorded
-- against the member, max 6 a day); only that member may upload exactly that name, the server then checks the
-- bytes, and project_add / project_update accept only names the caller uploaded (or the one the project already
-- has) that exist in the bucket. File names hold no member id.
--
-- The 'tools' job already exists (20261205120000_toolbox.sql); this migration adds no enum value.
-- Every function is `set search_path = ''` and fully qualifies names.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create or replace function public.project_tools_ok(p_tools text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(p_tools) <= 8
     and not exists (select 1 from unnest(p_tools) x where x is null or char_length(x) not between 1 and 30)
$$;

create table public.projects (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^project-[a-z0-9]{10}$'),
  title        text not null check (char_length(title) between 2 and 80),
  tagline      text not null check (char_length(tagline) between 10 and 140),
  description  text check (description is null or char_length(description) between 1 and 2000),
  cover_path   text check (cover_path is null or cover_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  tools        text[] not null default '{}' check (public.project_tools_ok(tools)),
  live_url     text check (live_url is null or (char_length(live_url) <= 300 and live_url ~ '^https?://[^[:space:]<>"'']+$')),
  github_url   text check (github_url is null or (char_length(github_url) <= 200 and github_url ~ '^https://(www\.)?github\.com/[A-Za-z0-9_.-]{1,100}(/[A-Za-z0-9_.-]{1,100})?/?$')),
  status       text not null default 'published' check (status in ('published', 'hidden')),
  vote_count   integer not null default 0 check (vote_count >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index projects_cover_path_key on public.projects (cover_path) where cover_path is not null;
create index projects_list_idx on public.projects (status, created_at desc);

-- Who built it. The member who posted is the owner row; co-builders are added by any builder.
create table public.project_builders (
  project_id uuid not null references public.projects (id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  is_owner   boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (project_id, member_id)
);
create index project_builders_member_idx on public.project_builders (member_id);
create unique index project_builders_one_owner on public.project_builders (project_id) where is_owner;

create table public.project_votes (
  member_id  uuid not null references public.members (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, project_id)
);

create table public.project_uploads (
  path       text primary key check (path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  member_id  uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index project_uploads_member_idx on public.project_uploads (member_id, created_at);

create table public.project_reports (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  member_id   uuid references public.members (id) on delete set null,
  kind        text not null check (kind in ('broken_link', 'unsafe', 'spam', 'misleading', 'other')),
  reason      text check (reason is null or char_length(reason) between 1 and 300),
  created_at  timestamptz not null default now(),
  handled_at  timestamptz
);
create unique index project_reports_one_each on public.project_reports (project_id, member_id) where member_id is not null;
create index project_reports_open_idx on public.project_reports (project_id) where handled_at is null;

-- No grant to anon or authenticated on any of these: members read through project_cards(), the reports
-- through the one policy below, and every write goes through an RPC.
revoke all on public.projects, public.project_builders, public.project_votes, public.project_uploads, public.project_reports
  from public, anon, authenticated;
grant select on public.project_reports to authenticated;
alter table public.projects         enable row level security; -- no policy, no grant: denied to everyone but the definer functions
alter table public.project_builders enable row level security; -- same
alter table public.project_votes    enable row level security; -- same
alter table public.project_uploads  enable row level security; -- same
alter table public.project_reports  enable row level security;

create policy "tools job reads project reports"
  on public.project_reports for select to authenticated
  using ((select public.has_tools_job()));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.project_clean(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$ select nullif(btrim(p_text), '') $$;

-- Is the caller a builder of this project? (Used by the Storage policy and the RPCs; answers only for the caller.)
create or replace function public.is_project_builder(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.project_builders b where b.project_id = p_id and b.member_id = public.current_member_id())
$$;

-- Tidies a tag list: trimmed, empty ones dropped, duplicates (any case) dropped, order kept.
create or replace function public.project_clean_tools(p_tools text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(t order by n), '{}'::text[])
  from (
    select distinct on (lower(btrim(x))) btrim(x) as t, n
    from unnest(coalesce(p_tools, '{}'::text[])) with ordinality as u(x, n)
    where btrim(x) <> ''
    order by lower(btrim(x)), n
  ) s
$$;

-- Checks the co-builders given with a project: other, active members, at most 5 (6 builders with the owner).
-- Returns the clean list (no duplicates, never the owner).
create or replace function public.project_builders_ok(p_owner uuid, p_ids uuid[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := coalesce(array(select distinct x from unnest(coalesce(p_ids, '{}'::uuid[])) x where x is not null and x <> p_owner), '{}'::uuid[]);
begin
  if cardinality(v_ids) > 5 then
    raise exception 'too many builders' using errcode = '22023';
  end if;
  if (select count(*) from public.members m where m.id = any (v_ids) and m.status = 'active') <> cardinality(v_ids) then
    raise exception 'unknown builder' using errcode = '22023';
  end if;
  return v_ids;
end;
$$;

create or replace function public.project_image_ok(p_me uuid, p_path text, p_keep text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_path is null or p_path = p_keep then
    return;
  end if;
  if not exists (select 1 from public.project_uploads u where u.path = p_path and u.member_id = p_me)
     or not exists (select 1 from storage.objects o where o.bucket_id = 'project-covers' and o.name = p_path) then
    raise exception 'bad image' using errcode = '22023';
  end if;
end;
$$;

-- Is the caller a builder of a project that uses this cover file? (Storage delete policy; a function, so the
-- policy needs no grant on the projects table.)
create or replace function public.project_cover_builder(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    join public.project_builders b on b.project_id = p.id
    where p.cover_path = p_path and b.member_id = public.current_member_id()
  )
$$;

create or replace function public.project_upload_start(p_ext text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.current_member_id();
  v_path text;
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if p_ext not in ('jpg', 'png', 'webp') then
    raise exception 'bad type' using errcode = '22023';
  end if;
  if (select count(*) from public.project_uploads u where u.member_id = v_me and u.created_at > now() - interval '24 hours') >= 6 then
    raise exception 'too many uploads today' using errcode = '54000';
  end if;
  v_path := gen_random_uuid()::text || '.' || p_ext;
  insert into public.project_uploads (path, member_id) values (v_path, v_me);
  return v_path;
end;
$$;

create or replace function public.project_upload_mine(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.project_uploads u where u.path = p_path and u.member_id = public.current_member_id())
$$;

-- ---------------------------------------------------------------------------
-- Read: members only
-- ---------------------------------------------------------------------------
-- One project (p_slug) or the list. p_member limits it to the projects a member built (their profile, "mine").
-- Hidden projects: only their builders and the tools job. Builders come as id, name and photo path only.
create or replace function public.project_cards(p_slug text default null, p_member uuid default null)
returns table (
  id uuid, slug text, title text, tagline text, description text, cover_path text, tools text[], live_url text, github_url text,
  status text, vote_count integer, created_at timestamptz, updated_at timestamptz,
  builders jsonb, i_voted boolean, i_builder boolean, open_reports integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.title, p.tagline, p.description, p.cover_path, p.tools, p.live_url, p.github_url,
         p.status, p.vote_count, p.created_at, p.updated_at,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', m.id, 'full_name', m.full_name, 'photo_url', pr.photo_url) order by b.is_owner desc, b.created_at, m.full_name)
           from public.project_builders b
           join public.members m on m.id = b.member_id
           left join public.profiles pr on pr.member_id = m.id
           where b.project_id = p.id
         ), '[]'::jsonb),
         exists (select 1 from public.project_votes v where v.project_id = p.id and v.member_id = public.current_member_id()),
         exists (select 1 from public.project_builders b where b.project_id = p.id and b.member_id = public.current_member_id()),
         case when public.has_tools_job()
              then (select count(*)::integer from public.project_reports r where r.project_id = p.id and r.handled_at is null)
              else 0 end
  from public.projects p
  where public.is_member()
    and (p_slug is null or p.slug = p_slug)
    and (p_member is null or exists (select 1 from public.project_builders b where b.project_id = p.id and b.member_id = p_member))
    and (p.status = 'published'
         or public.has_tools_job()
         or exists (select 1 from public.project_builders b where b.project_id = p.id and b.member_id = public.current_member_id()))
  order by p.created_at desc
  limit 500
$$;

-- ---------------------------------------------------------------------------
-- Writes (RPC only)
-- ---------------------------------------------------------------------------
create or replace function public.project_add(
  p_title text, p_tagline text, p_description text, p_tools text[], p_live_url text, p_github_url text,
  p_cover_path text default null, p_builders uuid[] default '{}'
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.current_member_id();
  v_slug text := 'project-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  v_id   uuid;
  v_ids  uuid[];
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if (select count(*) from public.project_builders b join public.projects p on p.id = b.project_id
      where b.member_id = v_me and b.is_owner and p.created_at > now() - interval '24 hours') >= 6 then
    raise exception 'too many projects today' using errcode = '54000';
  end if;
  perform public.project_image_ok(v_me, p_cover_path, null);
  v_ids := public.project_builders_ok(v_me, p_builders);
  insert into public.projects (slug, title, tagline, description, cover_path, tools, live_url, github_url)
  values (v_slug, public.project_clean(p_title), public.project_clean(p_tagline), public.project_clean(p_description), p_cover_path,
          public.project_clean_tools(p_tools), public.project_clean(p_live_url), public.project_clean(p_github_url))
  returning id into v_id;
  insert into public.project_builders (project_id, member_id, is_owner) values (v_id, v_me, true);
  insert into public.project_builders (project_id, member_id) select v_id, x from unnest(v_ids) x;
  return v_slug;
end;
$$;

-- Any builder (or the tools job) edits the project and its builder list; the owner row never changes.
-- Returns the cover name the project no longer uses, so the site can remove that file.
create or replace function public.project_update(
  p_id uuid, p_title text, p_tagline text, p_description text, p_tools text[], p_live_url text, p_github_url text,
  p_cover_path text default null, p_builders uuid[] default '{}'
)
returns text[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me    uuid := public.current_member_id();
  v_cover text;
  v_owner uuid;
  v_ids   uuid[];
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  select p.cover_path into v_cover from public.projects p where p.id = p_id;
  if not found then
    raise exception 'no such project' using errcode = '02000';
  end if;
  if not public.is_project_builder(p_id) and not public.has_tools_job() then
    raise exception 'not yours' using errcode = '42501';
  end if;
  select b.member_id into v_owner from public.project_builders b where b.project_id = p_id and b.is_owner;
  perform public.project_image_ok(v_me, p_cover_path, v_cover);
  v_ids := public.project_builders_ok(v_owner, p_builders);
  update public.projects set
    title = public.project_clean(p_title), tagline = public.project_clean(p_tagline), description = public.project_clean(p_description),
    cover_path = p_cover_path, tools = public.project_clean_tools(p_tools),
    live_url = public.project_clean(p_live_url), github_url = public.project_clean(p_github_url),
    updated_at = now()
  where id = p_id;
  delete from public.project_builders b where b.project_id = p_id and not b.is_owner and b.member_id <> all (v_ids);
  insert into public.project_builders (project_id, member_id) select p_id, x from unnest(v_ids) x on conflict do nothing;
  return array(select x from unnest(array[v_cover]) as x where x is not null and x is distinct from p_cover_path);
end;
$$;

create or replace function public.project_set_status(p_id uuid, p_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if public.current_member_id() is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if p_status not in ('published', 'hidden') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  if not exists (select 1 from public.projects p where p.id = p_id) then
    raise exception 'no such project' using errcode = '02000';
  end if;
  -- A builder may hide their own; showing it again (after a report) is for the job.
  if not public.has_tools_job() and not (p_status = 'hidden' and public.is_project_builder(p_id)) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.projects set status = p_status, updated_at = now() where id = p_id;
end;
$$;

create or replace function public.project_toggle_vote(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
  v_on boolean;
  v_n  integer;
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.projects p where p.id = p_id and p.status = 'published') then
    raise exception 'no such project' using errcode = '02000';
  end if;
  insert into public.project_votes (member_id, project_id) values (v_me, p_id) on conflict do nothing;
  if found then
    v_on := true;
  else
    delete from public.project_votes where member_id = v_me and project_id = p_id;
    v_on := false;
  end if;
  update public.projects set vote_count = (select count(*) from public.project_votes v where v.project_id = p_id)
   where id = p_id returning vote_count into v_n;
  return jsonb_build_object('voted', v_on, 'count', v_n);
end;
$$;

create or replace function public.project_report(p_id uuid, p_kind text, p_reason text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me     uuid := public.current_member_id();
  v_reason text := public.project_clean(p_reason);
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if p_kind not in ('broken_link', 'unsafe', 'spam', 'misleading', 'other') or (v_reason is not null and char_length(v_reason) > 300) then
    raise exception 'reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.projects p where p.id = p_id and p.status = 'published') then
    raise exception 'no such project' using errcode = '02000';
  end if;
  if (select count(*) from public.project_reports r where r.member_id = v_me and r.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many reports today' using errcode = '54000';
  end if;
  insert into public.project_reports (project_id, member_id, kind, reason) values (p_id, v_me, p_kind, v_reason)
  on conflict (project_id, member_id) where member_id is not null
  do update set kind = excluded.kind, reason = excluded.reason, created_at = now(), handled_at = null;
end;
$$;

create or replace function public.project_resolve_reports(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_tools_job();
  update public.project_reports set handled_at = now() where project_id = p_id and handled_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: the PRIVATE bucket for cover pictures (images only, 3 MB)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-covers', 'project-covers', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Reading (and listing, and signing a URL, which all go through this select policy): a member reads a cover only if a
-- PUBLISHED project uses it; the builders of a project read its cover even when the project is hidden; the member who
-- uploaded a file reads their own upload; the tools job reads everything. Guests read nothing. (A function, so the
-- policy needs no grant on the projects table.)
create or replace function public.project_cover_readable(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member()
     and (public.has_tools_job()
          or public.project_upload_mine(p_path)
          or exists (
            select 1 from public.projects p
            where p.cover_path = p_path
              and (p.status = 'published' or public.is_project_builder(p.id))
          ))
$$;
revoke all on function public.project_cover_readable(text) from public, anon, authenticated;
grant execute on function public.project_cover_readable(text) to authenticated;

create policy "members read the project covers they may see"
  on storage.objects for select to authenticated
  using (bucket_id = 'project-covers' and (select public.project_cover_readable(name)));
create policy "a member uploads the project cover name they were issued"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'project-covers' and (select public.project_upload_mine(name)));
-- Delete: whoever uploaded it, a builder of a project using it, or the tools job.
create policy "uploader, builder or tools job deletes project covers"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'project-covers'
    and ((select public.project_upload_mine(name))
         or (select public.has_tools_job())
         or (select public.project_cover_builder(name)))
  );

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.project_tools_ok(text[]), public.project_clean(text), public.is_project_builder(uuid), public.project_clean_tools(text[]),
  public.project_builders_ok(uuid, uuid[]), public.project_image_ok(uuid, text, text),
  public.project_upload_start(text), public.project_upload_mine(text), public.project_cover_builder(text), public.project_cards(text, uuid),
  public.project_add(text, text, text, text[], text, text, text, uuid[]),
  public.project_update(uuid, text, text, text, text[], text, text, text, uuid[]),
  public.project_set_status(uuid, text), public.project_toggle_vote(uuid),
  public.project_report(uuid, text, text), public.project_resolve_reports(uuid)
  from public, anon, authenticated;
-- The helpers answer only for the caller (Storage policies and RPCs call them); the rest are internal.
grant execute on function
  public.is_project_builder(uuid), public.project_upload_mine(text), public.project_cover_builder(text), public.project_upload_start(text), public.project_cards(text, uuid),
  public.project_add(text, text, text, text[], text, text, text, uuid[]),
  public.project_update(uuid, text, text, text, text[], text, text, text, uuid[]),
  public.project_set_status(uuid, text), public.project_toggle_vote(uuid),
  public.project_report(uuid, text, text), public.project_resolve_reports(uuid)
  to authenticated;
