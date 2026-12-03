-- "What's new on the site" (DECISIONS 03.12): short update entries, a one-time popup on login with
-- what a member hasn't seen yet, and the archive page /whats-new.
--
-- What:
--   * site_updates: one short line in Hebrew (required) and English (optional, the Hebrew shows
--     without it), an optional link to a page of the site, an audience ('members' or 'founders'), and
--     published_at (null = a draft). Writers: founders and the site owner (is_admin()), from
--     /admin/whats-new, through the RPCs below only.
--   * member_updates_seen: one "last seen" moment per member, in the database so the popup shows once
--     on every device. A member moves only their own mark, and only to now.
--
-- Who reads what:
--   * members: published entries for their audience ('members'; 'founders' entries only for founders
--     and the site owner). Drafts never.
--   * founders and the site owner: every entry, drafts included.
--   * each member: their own seen mark only. Guests, outsiders and anyone off the list: nothing.
--
-- Unseen = published_at later than the member's seen_at (all of them when there is no mark yet:
-- what a first visit shows instead is the app's call). Editing a published entry doesn't make it new
-- again; un-publishing and publishing again does.
-- Every function is `set search_path = ''` and fully qualifies names.

create table public.site_updates (
  id            uuid primary key default gen_random_uuid(),
  text_he       text not null check (char_length(text_he) between 1 and 120 and text_he = btrim(text_he)),
  text_en       text check (text_en is null or (char_length(text_en) between 1 and 120 and text_en = btrim(text_en))),
  -- A page of this site: a path, never a full URL (no other site, no javascript:).
  link          text check (link is null or (char_length(link) <= 200 and link ~ '^/[A-Za-z0-9/_-]*$' and link !~ '//')),
  audience      text not null default 'members' check (audience in ('members', 'founders')),
  published_at  timestamptz,
  author_id     uuid references public.members (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.members (id) on delete set null,
  updated_at    timestamptz not null default now()
);
create index site_updates_published_idx on public.site_updates (published_at desc) where published_at is not null;

create table public.member_updates_seen (
  member_id  uuid primary key references public.members (id) on delete cascade,
  seen_at    timestamptz not null
);

revoke all on public.site_updates, public.member_updates_seen from public, anon, authenticated;
grant select on public.site_updates, public.member_updates_seen to authenticated;
alter table public.site_updates        enable row level security;
alter table public.member_updates_seen enable row level security;

create policy "members read published updates for them" on public.site_updates
  for select to authenticated
  using (
    published_at is not null
    and (select public.is_member())
    and (audience = 'members' or (select public.is_admin()))
  );
create policy "founders and owner read every update" on public.site_updates
  for select to authenticated
  using ((select public.is_admin()));
create policy "a member reads their own seen mark" on public.member_updates_seen
  for select to authenticated
  using (member_id = (select public.current_member_id()));

-- ---------------------------------------------------------------------------
-- Members: move my own "last seen" mark to now (pressing "הבנתי", or opening the archive)
-- ---------------------------------------------------------------------------
create or replace function public.mark_updates_seen()
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me  uuid := public.current_member_id();
  v_now timestamptz := now();
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  insert into public.member_updates_seen (member_id, seen_at) values (v_me, v_now)
  on conflict (member_id) do update set seen_at = greatest(public.member_updates_seen.seen_at, excluded.seen_at);
  return v_now;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writers: founders and the site owner
-- ---------------------------------------------------------------------------
-- Create (p_id null) or edit an entry. p_publish: true publishes it (an entry already published keeps
-- its moment, so an edit doesn't pop up again), false makes it a draft. Returns the id.
create or replace function public.admin_save_update(
  p_id uuid, p_text_he text, p_text_en text, p_link text, p_audience text, p_publish boolean
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me  uuid := public.current_member_id();
  v_he  text := nullif(btrim(coalesce(p_text_he, '')), '');
  v_en  text := nullif(btrim(coalesce(p_text_en, '')), '');
  v_ln  text := nullif(btrim(coalesce(p_link, '')), '');
  v_aud text := coalesce(p_audience, 'members');
  v_id  uuid;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if v_he is null then
    raise exception 'an update needs a Hebrew line' using errcode = '23514';
  end if;
  if p_publish is null then
    raise exception 'publish must be true or false' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.site_updates u where u.author_id = v_me and u.created_at > now() - interval '24 hours') >= 50 then
      raise exception 'too many new updates today' using errcode = '54000';
    end if;
    insert into public.site_updates (text_he, text_en, link, audience, published_at, author_id, updated_by)
    values (v_he, v_en, v_ln, v_aud, case when p_publish then now() end, v_me, v_me)
    returning id into v_id;
    return v_id;
  end if;
  update public.site_updates u set
    text_he = v_he, text_en = v_en, link = v_ln, audience = v_aud,
    published_at = case when p_publish then coalesce(u.published_at, now()) end,
    updated_by = v_me, updated_at = now()
  where u.id = p_id
  returning u.id into v_id;
  if v_id is null then
    raise exception 'no such update' using errcode = 'P0002';
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_delete_update(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  delete from public.site_updates u where u.id = p_id;
end;
$$;

revoke all on function public.mark_updates_seen(),
  public.admin_save_update(uuid, text, text, text, text, boolean), public.admin_delete_update(uuid)
  from public, anon, authenticated;
grant execute on function public.mark_updates_seen(),
  public.admin_save_update(uuid, text, text, text, text, boolean), public.admin_delete_update(uuid)
  to authenticated;
