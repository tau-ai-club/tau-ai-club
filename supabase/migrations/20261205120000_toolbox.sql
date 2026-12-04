-- The Toolbox, "ארגז הכלים" (DECISIONS 04.12): a public place where members share Claude skills, agents,
-- plugins and short lessons. Members add an item and it goes live at once, shown with who added it.
-- Founders, the site owner and a new 'tools' admin job can edit or hide any item and read the reports.
--
-- Who can do what
--   * Everyone (guests too) reads PUBLISHED items: tools (anon gets every column except added_by),
--     with the vote count kept on the row, and "added by" as a short display name ("Maya S.", first
--     name and the initial of the last), never an email, phone or member id.
--   * A signed-in member (is_member) adds an item (tool_add: max 8 a day), edits their own item
--     (tool_update), hides their own item (tool_set_status 'hidden'), saves / un-saves (tool_toggle_save),
--     votes / un-votes "שימושי", one per member (tool_toggle_vote), and reports an item (tool_report: one
--     report per member per item, max 20 a day). Members read only their own saves and votes.
--   * The 'tools' job (founders and the owner hold every job): reads hidden items and every report,
--     edits any item, hides or shows it (tool_set_status), and clears the open reports
--     (tool_resolve_reports). Nothing else.
--   * Nobody writes any table directly: no insert / update / delete grant exists for anon or
--     authenticated. Every write is a security-definer RPC that checks the caller.
--
-- Text is plain text (members' words, shown escaped by the site). Links are http(s) only (a table
-- check). The GitHub numbers (stars, licence, last update) come from the site's server, which asks
-- GitHub's public API for a github.com repo link. Because a member can call the RPC directly, the
-- database holds them to the link: gh_repo must be the very repo that source_url points to (a table
-- check), stars are clamped to 10,000,000 and "last update" can't be in the future.
--
-- The example of an item is a BEFORE / AFTER (DECISIONS 04.12): two screenshots (a public Storage
-- bucket, `tool-images`: jpeg / png / webp, 5 MB each), or two short text boxes. Images:
--   * the site asks tool_upload_start() for a name (a random uuid + extension, recorded against the
--     member, max 12 a day); only that member may upload exactly that name (Storage insert policy), the
--     server then checks the bytes, and tool_add / tool_update accept only names the caller uploaded
--     (or the ones the item already has) that exist in the bucket;
--   * delete: the member who uploaded it, or the tools job. Replaced images are removed by the site;
--   * the bucket is public, so a guest sees the images of published items. File names hold no member id.
--     Anyone who has a file's URL can still open it after the item is hidden (a hidden item's files are
--     not listed, but a public bucket serves a known URL).
--
-- Postgres can't use a new enum value in the transaction that adds it, so the job is checked by
-- has_tools_job() comparing the job as text (same as 'attendance' and 'photos').
-- Every function is `set search_path = ''` and fully qualifies names.

alter type public.admin_job add value if not exists 'tools';

-- ---------------------------------------------------------------------------
-- Identity helpers for the tools job
-- ---------------------------------------------------------------------------
create or replace function public.has_tools_job()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (
        select 1 from public.admin_jobs j
        where j.member_id = public.current_member_id() and j.job::text = 'tools'
      )
$$;

create or replace function public.assert_tools_job()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_tools_job() then
    raise exception 'admins only' using errcode = '42501';
  end if;
end;
$$;

-- What the caller may see in admin: as 20261204120000_feedback_and_photos.sql plus `tools`.
drop function public.my_admin_access();
create function public.my_admin_access()
returns table (full_access boolean, material boolean, pair boolean, founder boolean, board boolean, attendance boolean, photos boolean, tools boolean)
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
         public.has_tools_job()
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.tools (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  kind          text not null check (kind in ('skill', 'agent', 'plugin', 'lesson')),
  -- One to three topics from a fixed list (a new topic is a migration).
  topics        text[] not null
                check (cardinality(topics) between 1 and 3
                       and topics <@ array['ui-ux', 'code-review', 'app-review', 'writing', 'studying', 'research', 'automation', 'other']::text[]),
  level         text not null check (level in ('beginner', 'intermediate', 'advanced')),
  title         text not null check (char_length(title) between 2 and 80),
  why           text not null check (char_length(why) between 10 and 400),
  -- The example: plain text shown in a code-like box (for a lesson: the short how-to itself).
  example       text check (example is null or char_length(example) between 1 and 600),
  -- The install command or the prompt to copy.
  install_text  text check (install_text is null or char_length(install_text) between 1 and 500),
  source_url    text check (source_url is null or (char_length(source_url) <= 300 and source_url ~ '^https?://[^[:space:]<>"'']+$')),
  -- From GitHub's public API, when the member pasted a github.com repo link.
  -- The before / after: two screenshots OR two short texts (never both, never one of a pair).
  before_path   text check (before_path is null or before_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  after_path    text check (after_path is null or after_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  before_text   text check (before_text is null or char_length(before_text) between 1 and 300),
  after_text    text check (after_text is null or char_length(after_text) between 1 and 300),
  gh_repo       text check (gh_repo is null or (gh_repo ~ '^[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}$' and gh_repo !~ '(^|/)\.')),
  gh_stars      integer check (gh_stars is null or gh_stars between 0 and 10000000),
  gh_license    text check (gh_license is null or char_length(gh_license) <= 40),
  gh_pushed_at  timestamptz,
  gh_checked_at timestamptz,
  added_by      uuid references public.members (id) on delete set null,
  added_by_name text not null check (char_length(added_by_name) between 1 and 60),
  status        text not null default 'published' check (status in ('published', 'hidden')),
  vote_count    integer not null default 0 check (vote_count >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- A tool or plugin needs something to copy or somewhere to read; a lesson can stand alone.
  check (kind = 'lesson' or install_text is not null or source_url is not null),
  check ((before_path is null) = (after_path is null) and (before_text is null) = (after_text is null)),
  check (before_path is null or (before_text is null and before_path <> after_path)),
  -- The GitHub numbers belong to the repo the link points to (github.com or www.github.com, any case, .git or a trailing slash).
  check (gh_repo is null or (source_url is not null
         and rtrim(regexp_replace(lower(source_url), '\.git$', ''), '/') in ('https://github.com/' || lower(gh_repo), 'https://www.github.com/' || lower(gh_repo))))
);
create unique index tools_before_path_key on public.tools (before_path) where before_path is not null;
create unique index tools_after_path_key on public.tools (after_path) where after_path is not null;
create index tools_list_idx on public.tools (status, created_at desc);
create index tools_added_by_idx on public.tools (added_by);

create table public.tool_saves (
  member_id  uuid not null references public.members (id) on delete cascade,
  tool_id    uuid not null references public.tools (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, tool_id)
);

create table public.tool_votes (
  member_id  uuid not null references public.members (id) on delete cascade,
  tool_id    uuid not null references public.tools (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, tool_id)
);

-- Names issued for uploads: which member may put which file in the `tool-images` bucket.
create table public.tool_uploads (
  path       text primary key check (path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  member_id  uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index tool_uploads_member_idx on public.tool_uploads (member_id, created_at);

create table public.tool_reports (
  id          uuid primary key default gen_random_uuid(),
  tool_id     uuid not null references public.tools (id) on delete cascade,
  member_id   uuid references public.members (id) on delete set null,
  kind        text not null check (kind in ('broken_link', 'unsafe', 'spam', 'misleading', 'other')),
  reason      text check (reason is null or char_length(reason) between 1 and 300),
  created_at  timestamptz not null default now(),
  handled_at  timestamptz
);
-- One report per member per item (a member who left keeps their report, with a null member).
create unique index tool_reports_one_each on public.tool_reports (tool_id, member_id) where member_id is not null;
create index tool_reports_open_idx on public.tool_reports (tool_id) where handled_at is null;

revoke all on public.tools, public.tool_saves, public.tool_votes, public.tool_reports, public.tool_uploads from public, anon, authenticated;
-- Guests read everything about a published item except who it belongs to (member id).
grant select (id, slug, kind, topics, level, title, why, example, install_text, source_url, before_path, after_path, before_text, after_text, gh_repo, gh_stars, gh_license,
              gh_pushed_at, gh_checked_at, added_by_name, status, vote_count, created_at, updated_at)
  on public.tools to anon;
grant select on public.tools, public.tool_saves, public.tool_votes, public.tool_reports to authenticated;
alter table public.tools        enable row level security;
alter table public.tool_saves   enable row level security;
alter table public.tool_votes   enable row level security;
alter table public.tool_reports enable row level security;
alter table public.tool_uploads enable row level security; -- no policy and no grant: only the definer functions touch it

-- ---------------------------------------------------------------------------
-- Reads (RLS)
-- ---------------------------------------------------------------------------
create policy "everyone reads published tools"
  on public.tools for select to anon, authenticated
  using (status = 'published');
create policy "tools job reads every tool"
  on public.tools for select to authenticated
  using ((select public.has_tools_job()));
-- A member also reads their own hidden items (to see that they are hidden).
create policy "a member reads their own tools"
  on public.tools for select to authenticated
  using (added_by = (select public.current_member_id()));

create policy "a member reads their own saves"
  on public.tool_saves for select to authenticated
  using (member_id = (select public.current_member_id()));
create policy "a member reads their own votes"
  on public.tool_votes for select to authenticated
  using (member_id = (select public.current_member_id()));
create policy "tools job reads reports"
  on public.tool_reports for select to authenticated
  using ((select public.has_tools_job()));

-- ---------------------------------------------------------------------------
-- Writes (RPC only)
-- ---------------------------------------------------------------------------
-- "Maya S.": the first word of the name and the first letter of the last word. Public, so no more.
create or replace function public.tool_display_name(p_member uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select left(case
    when coalesce(w[1], '') = '' then 'Member'
    when array_length(w, 1) = 1 then w[1]
    else w[1] || ' ' || left(w[array_length(w, 1)], 1) || '.'
  end, 60)
  from (select regexp_split_to_array(btrim(coalesce(m.full_name, '')), '\s+') as w from public.members m where m.id = p_member) s
$$;

-- Trims a text field; an empty one is null.
create or replace function public.tool_clean(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$ select nullif(btrim(p_text), '') $$;

-- A new file name for an upload: a random uuid and the extension, recorded against the caller.
create or replace function public.tool_upload_start(p_ext text)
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
  if (select count(*) from public.tool_uploads u where u.member_id = v_me and u.created_at > now() - interval '24 hours') >= 12 then
    raise exception 'too many uploads today' using errcode = '54000';
  end if;
  v_path := gen_random_uuid()::text || '.' || p_ext;
  insert into public.tool_uploads (path, member_id) values (v_path, v_me);
  return v_path;
end;
$$;

-- Used by the Storage policies: may the caller put (or remove) this exact file name?
create or replace function public.tool_upload_mine(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tool_uploads u where u.path = p_path and u.member_id = public.current_member_id())
$$;

-- An image name given to tool_add / tool_update must be one the caller uploaded (and that is in the
-- bucket), or the one the item already has.
create or replace function public.tool_image_ok(p_me uuid, p_path text, p_keep text)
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
  if not exists (select 1 from public.tool_uploads u where u.path = p_path and u.member_id = p_me)
     or not exists (select 1 from storage.objects o where o.bucket_id = 'tool-images' and o.name = p_path) then
    raise exception 'bad image' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.tool_add(
  p_kind text, p_title text, p_why text, p_topics text[], p_level text,
  p_example text, p_install text, p_source_url text,
  p_before_path text default null, p_after_path text default null, p_before_text text default null, p_after_text text default null,
  p_gh_repo text default null, p_gh_stars integer default null, p_gh_license text default null, p_gh_pushed_at timestamptz default null
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.current_member_id();
  v_slug text := 'tool-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if (select count(*) from public.tools t where t.added_by = v_me and t.created_at > now() - interval '24 hours') >= 8 then
    raise exception 'too many tools today' using errcode = '54000';
  end if;
  perform public.tool_image_ok(v_me, p_before_path, null);
  perform public.tool_image_ok(v_me, p_after_path, null);
  insert into public.tools (slug, kind, topics, level, title, why, example, install_text, source_url,
                            before_path, after_path, before_text, after_text,
                            gh_repo, gh_stars, gh_license, gh_pushed_at, gh_checked_at, added_by, added_by_name)
  values (v_slug, p_kind, p_topics, p_level, public.tool_clean(p_title), public.tool_clean(p_why),
          public.tool_clean(p_example), public.tool_clean(p_install), public.tool_clean(p_source_url),
          p_before_path, p_after_path, public.tool_clean(p_before_text), public.tool_clean(p_after_text),
          public.tool_clean(p_gh_repo),
          case when p_gh_repo is null then null else least(p_gh_stars, 10000000) end,
          case when p_gh_repo is null then null else public.tool_clean(p_gh_license) end,
          case when p_gh_repo is null then null else least(p_gh_pushed_at, now()) end,
          case when p_gh_repo is null then null else now() end,
          v_me, public.tool_display_name(v_me));
  return v_slug;
end;
$$;

-- The owner edits their item; the tools job edits any. Status and ownership never change here.
-- Returns the image names the item no longer uses, so the site can remove those files.
create or replace function public.tool_update(
  p_id uuid, p_kind text, p_title text, p_why text, p_topics text[], p_level text,
  p_example text, p_install text, p_source_url text,
  p_before_path text default null, p_after_path text default null, p_before_text text default null, p_after_text text default null,
  p_gh_repo text default null, p_gh_stars integer default null, p_gh_license text default null, p_gh_pushed_at timestamptz default null
)
returns text[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me     uuid := public.current_member_id();
  v_owner  uuid;
  v_before text;
  v_after  text;
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  select t.added_by, t.before_path, t.after_path into v_owner, v_before, v_after from public.tools t where t.id = p_id;
  if not found then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  if v_owner is distinct from v_me and not public.has_tools_job() then
    raise exception 'not yours' using errcode = '42501';
  end if;
  perform public.tool_image_ok(v_me, p_before_path, v_before);
  perform public.tool_image_ok(v_me, p_after_path, v_after);
  update public.tools set
    kind = p_kind, topics = p_topics, level = p_level,
    title = public.tool_clean(p_title), why = public.tool_clean(p_why),
    example = public.tool_clean(p_example), install_text = public.tool_clean(p_install), source_url = public.tool_clean(p_source_url),
    before_path = p_before_path, after_path = p_after_path,
    before_text = public.tool_clean(p_before_text), after_text = public.tool_clean(p_after_text),
    gh_repo = public.tool_clean(p_gh_repo),
    gh_stars = case when p_gh_repo is null then null else least(p_gh_stars, 10000000) end,
    gh_license = case when p_gh_repo is null then null else public.tool_clean(p_gh_license) end,
    gh_pushed_at = case when p_gh_repo is null then null else least(p_gh_pushed_at, now()) end,
    gh_checked_at = case when p_gh_repo is null then null else now() end,
    updated_at = now()
  where id = p_id;
  return array(
    select x from unnest(array[v_before, v_after]) as x
    where x is not null and x is distinct from p_before_path and x is distinct from p_after_path
  );
end;
$$;

-- Hide or show an item. The tools job does both; the owner may only hide their own. An item whose
-- author has left (added_by null) belongs to nobody, so only the job may change it.
create or replace function public.tool_set_status(p_id uuid, p_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
  v_owner uuid;
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if p_status not in ('published', 'hidden') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  select t.added_by into v_owner from public.tools t where t.id = p_id;
  if not found then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  if not public.has_tools_job() and not coalesce(v_owner = v_me and p_status = 'hidden', false) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.tools set status = p_status, updated_at = now() where id = p_id;
end;
$$;

create or replace function public.tool_toggle_save(p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tools t where t.id = p_id and t.status = 'published') then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  insert into public.tool_saves (member_id, tool_id) values (v_me, p_id) on conflict do nothing;
  if found then
    return true;
  end if;
  delete from public.tool_saves where member_id = v_me and tool_id = p_id;
  return false;
end;
$$;

create or replace function public.tool_toggle_vote(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me  uuid := public.current_member_id();
  v_on  boolean;
  v_n   integer;
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tools t where t.id = p_id and t.status = 'published') then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  insert into public.tool_votes (member_id, tool_id) values (v_me, p_id) on conflict do nothing;
  if found then
    v_on := true;
  else
    delete from public.tool_votes where member_id = v_me and tool_id = p_id;
    v_on := false;
  end if;
  update public.tools set vote_count = (select count(*) from public.tool_votes v where v.tool_id = p_id)
   where id = p_id returning vote_count into v_n;
  return jsonb_build_object('voted', v_on, 'count', v_n);
end;
$$;

create or replace function public.tool_report(p_id uuid, p_kind text, p_reason text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
  v_reason text := public.tool_clean(p_reason);
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if p_kind not in ('broken_link', 'unsafe', 'spam', 'misleading', 'other') or (v_reason is not null and char_length(v_reason) > 300) then
    raise exception 'reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.tools t where t.id = p_id and t.status = 'published') then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  if (select count(*) from public.tool_reports r where r.member_id = v_me and r.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many reports today' using errcode = '54000';
  end if;
  -- One report each: a second one from the same member replaces the first and re-opens it.
  insert into public.tool_reports (tool_id, member_id, kind, reason) values (p_id, v_me, p_kind, v_reason)
  on conflict (tool_id, member_id) where member_id is not null
  do update set kind = excluded.kind, reason = excluded.reason, created_at = now(), handled_at = null;
end;
$$;

create or replace function public.tool_resolve_reports(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_tools_job();
  update public.tool_reports set handled_at = now() where tool_id = p_id and handled_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: the public bucket for before / after screenshots (images only, 5 MB each)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tool-images', 'tool-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Listing / reading through the API: a file a published item uses (everyone), or the caller's own
-- upload, or the tools job. (A public bucket also serves a known URL without this.)
create policy "everyone reads tool images of published items"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'tool-images'
    and exists (select 1 from public.tools t where t.status = 'published' and (t.before_path = storage.objects.name or t.after_path = storage.objects.name))
  );
create policy "a member reads their own tool uploads"
  on storage.objects for select to authenticated
  using (bucket_id = 'tool-images' and (select public.tool_upload_mine(name)));
create policy "tools job reads every tool image"
  on storage.objects for select to authenticated
  using (bucket_id = 'tool-images' and (select public.has_tools_job()));
-- Only the exact name the member was issued.
create policy "a member uploads the tool image name they were issued"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'tool-images' and (select public.tool_upload_mine(name)));
create policy "a member or the tools job deletes tool images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'tool-images' and ((select public.tool_upload_mine(name)) or (select public.has_tools_job())));

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.has_tools_job(), public.assert_tools_job(), public.my_admin_access(),
  public.tool_display_name(uuid), public.tool_clean(text), public.tool_image_ok(uuid, text, text),
  public.tool_upload_start(text), public.tool_upload_mine(text),
  public.tool_add(text, text, text, text[], text, text, text, text, text, text, text, text, text, integer, text, timestamptz),
  public.tool_update(uuid, text, text, text, text[], text, text, text, text, text, text, text, text, text, integer, text, timestamptz),
  public.tool_set_status(uuid, text), public.tool_toggle_save(uuid), public.tool_toggle_vote(uuid),
  public.tool_report(uuid, text, text), public.tool_resolve_reports(uuid)
  from public, anon, authenticated;
-- has_tools_job() and tool_upload_mine() only answer for the CALLER (the RLS and Storage policies call them).
-- tool_display_name / tool_clean / tool_image_ok are internal: only the RPCs (security definer) call them.
grant execute on function
  public.has_tools_job(), public.my_admin_access(), public.tool_upload_mine(text), public.tool_upload_start(text),
  public.tool_add(text, text, text, text[], text, text, text, text, text, text, text, text, text, integer, text, timestamptz),
  public.tool_update(uuid, text, text, text, text[], text, text, text, text, text, text, text, text, text, integer, text, timestamptz),
  public.tool_set_status(uuid, text), public.tool_toggle_save(uuid), public.tool_toggle_vote(uuid),
  public.tool_report(uuid, text, text), public.tool_resolve_reports(uuid)
  to authenticated;
