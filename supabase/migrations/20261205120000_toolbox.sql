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
-- check). The GitHub numbers (stars, licence, last update) are fetched by the site's server from
-- GitHub's public API for a github.com repo link; they are display data (a member could pass other
-- numbers when calling the RPC directly; that only affects their own item).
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
  gh_repo       text check (gh_repo is null or gh_repo ~ '^[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}$'),
  gh_stars      integer check (gh_stars is null or gh_stars >= 0),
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
  check (kind = 'lesson' or install_text is not null or source_url is not null)
);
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

create table public.tool_reports (
  id          uuid primary key default gen_random_uuid(),
  tool_id     uuid not null references public.tools (id) on delete cascade,
  member_id   uuid references public.members (id) on delete set null,
  reason      text not null check (char_length(reason) between 1 and 300),
  created_at  timestamptz not null default now(),
  handled_at  timestamptz
);
-- One report per member per item (a member who left keeps their report, with a null member).
create unique index tool_reports_one_each on public.tool_reports (tool_id, member_id) where member_id is not null;
create index tool_reports_open_idx on public.tool_reports (tool_id) where handled_at is null;

revoke all on public.tools, public.tool_saves, public.tool_votes, public.tool_reports from public, anon, authenticated;
-- Guests read everything about a published item except who it belongs to (member id).
grant select (id, slug, kind, topics, level, title, why, example, install_text, source_url, gh_repo, gh_stars, gh_license,
              gh_pushed_at, gh_checked_at, added_by_name, status, vote_count, created_at, updated_at)
  on public.tools to anon;
grant select on public.tools, public.tool_saves, public.tool_votes, public.tool_reports to authenticated;
alter table public.tools        enable row level security;
alter table public.tool_saves   enable row level security;
alter table public.tool_votes   enable row level security;
alter table public.tool_reports enable row level security;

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
    when array_length(w, 1) is null then 'Member'
    when array_length(w, 1) = 1 then w[1]
    else w[1] || ' ' || left(w[array_length(w, 1)], 1) || '.'
  end, 60)
  from (select regexp_split_to_array(btrim(m.full_name), '\s+') as w from public.members m where m.id = p_member) s
$$;

-- Trims a text field; an empty one is null.
create or replace function public.tool_clean(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$ select nullif(btrim(p_text), '') $$;

create or replace function public.tool_add(
  p_kind text, p_title text, p_why text, p_topics text[], p_level text,
  p_example text, p_install text, p_source_url text,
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
  insert into public.tools (slug, kind, topics, level, title, why, example, install_text, source_url,
                            gh_repo, gh_stars, gh_license, gh_pushed_at, gh_checked_at, added_by, added_by_name)
  values (v_slug, p_kind, p_topics, p_level, public.tool_clean(p_title), public.tool_clean(p_why),
          public.tool_clean(p_example), public.tool_clean(p_install), public.tool_clean(p_source_url),
          public.tool_clean(p_gh_repo), case when p_gh_repo is null then null else p_gh_stars end,
          case when p_gh_repo is null then null else public.tool_clean(p_gh_license) end,
          case when p_gh_repo is null then null else p_gh_pushed_at end,
          case when p_gh_repo is null then null else now() end,
          v_me, public.tool_display_name(v_me));
  return v_slug;
end;
$$;

-- The owner edits their item; the tools job edits any. Status and ownership never change here.
create or replace function public.tool_update(
  p_id uuid, p_kind text, p_title text, p_why text, p_topics text[], p_level text,
  p_example text, p_install text, p_source_url text,
  p_gh_repo text default null, p_gh_stars integer default null, p_gh_license text default null, p_gh_pushed_at timestamptz default null
)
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
  select t.added_by into v_owner from public.tools t where t.id = p_id;
  if not found then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  if v_owner is distinct from v_me and not public.has_tools_job() then
    raise exception 'not yours' using errcode = '42501';
  end if;
  update public.tools set
    kind = p_kind, topics = p_topics, level = p_level,
    title = public.tool_clean(p_title), why = public.tool_clean(p_why),
    example = public.tool_clean(p_example), install_text = public.tool_clean(p_install), source_url = public.tool_clean(p_source_url),
    gh_repo = public.tool_clean(p_gh_repo),
    gh_stars = case when p_gh_repo is null then null else p_gh_stars end,
    gh_license = case when p_gh_repo is null then null else public.tool_clean(p_gh_license) end,
    gh_pushed_at = case when p_gh_repo is null then null else p_gh_pushed_at end,
    gh_checked_at = case when p_gh_repo is null then null else now() end,
    updated_at = now()
  where id = p_id;
end;
$$;

-- Hide or show an item. The tools job does both; the owner may only hide their own.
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
  if not public.has_tools_job() and not (v_owner = v_me and p_status = 'hidden') then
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

create or replace function public.tool_report(p_id uuid, p_reason text)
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
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.tools t where t.id = p_id and t.status = 'published') then
    raise exception 'no such tool' using errcode = '02000';
  end if;
  if (select count(*) from public.tool_reports r where r.member_id = v_me and r.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many reports today' using errcode = '54000';
  end if;
  -- One report each: a second one from the same member replaces the reason and re-opens it.
  insert into public.tool_reports (tool_id, member_id, reason) values (p_id, v_me, v_reason)
  on conflict (tool_id, member_id) where member_id is not null
  do update set reason = excluded.reason, created_at = now(), handled_at = null;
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
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.has_tools_job(), public.assert_tools_job(), public.my_admin_access(),
  public.tool_display_name(uuid), public.tool_clean(text),
  public.tool_add(text, text, text, text[], text, text, text, text, text, integer, text, timestamptz),
  public.tool_update(uuid, text, text, text, text[], text, text, text, text, text, integer, text, timestamptz),
  public.tool_set_status(uuid, text), public.tool_toggle_save(uuid), public.tool_toggle_vote(uuid),
  public.tool_report(uuid, text), public.tool_resolve_reports(uuid)
  from public, anon, authenticated;
-- has_tools_job() only says whether the CALLER holds it (the RLS policies above call it).
-- tool_display_name / tool_clean are internal: only the RPCs (security definer) call them.
grant execute on function
  public.has_tools_job(), public.my_admin_access(),
  public.tool_add(text, text, text, text[], text, text, text, text, text, integer, text, timestamptz),
  public.tool_update(uuid, text, text, text, text[], text, text, text, text, text, integer, text, timestamptz),
  public.tool_set_status(uuid, text), public.tool_toggle_save(uuid), public.tool_toggle_vote(uuid),
  public.tool_report(uuid, text), public.tool_resolve_reports(uuid)
  to authenticated;
