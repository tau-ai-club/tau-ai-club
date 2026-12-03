-- "What's new on the site" (DECISIONS 03.12): short update entries, a one-time popup on login with
-- what a member hasn't seen yet (look C), and the archive page /whats-new.
--
-- What:
--   * site_updates: a title, one line and a button word, each in Hebrew (required) and English
--     (optional, the Hebrew shows without it), a link to a page of the site (required: every tile has
--     a button), an audience ('members' or 'founders'), and published_at (null = a draft). Writers:
--     founders and the site owner (is_admin()), from /admin/whats-new, through the RPCs below only.
--   * member_updates_seen: one "last seen" moment per member, in the database so the popup shows once
--     on every device. A member moves only their own mark, and only forward, to now.
--
-- Who reads what:
--   * members: published entries for their audience ('members'; 'founders' entries only for founders
--     and the site owner). Drafts never.
--   * founders and the site owner: every entry, drafts included, and per-entry counts of how many
--     active members have seen it (numbers only, no names).
--   * each member: their own seen mark only. Guests, outsiders and anyone off the list: nothing.
--
-- Unseen (my_unseen_updates()) = published entries the caller can read, published after their seen
-- mark, or, with no mark yet, after they were added to the club list (members.created_at): a new
-- member doesn't get every old entry. Editing a published entry doesn't make it new again;
-- un-publishing and publishing again does.
-- Every function is `set search_path = ''` and fully qualifies names.

create table public.site_updates (
  id            uuid primary key default gen_random_uuid(),
  title_he      text not null check (char_length(title_he) between 1 and 40 and title_he = btrim(title_he)),
  title_en      text check (title_en is null or (char_length(title_en) between 1 and 40 and title_en = btrim(title_en))),
  line_he       text not null check (char_length(line_he) between 1 and 120 and line_he = btrim(line_he)),
  line_en       text check (line_en is null or (char_length(line_en) between 1 and 120 and line_en = btrim(line_en))),
  button_he     text not null check (char_length(button_he) between 1 and 24 and button_he = btrim(button_he)),
  button_en     text check (button_en is null or (char_length(button_en) between 1 and 24 and button_en = btrim(button_en))),
  -- A page of this site: a path, never a full URL (no other site, no javascript:).
  link          text not null check (char_length(link) <= 200 and link ~ '^/[A-Za-z0-9/_-]*$' and link !~ '//'),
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
-- Members
-- ---------------------------------------------------------------------------
-- What the popup shows: published entries for the caller, after their seen mark (or, with none,
-- after they joined the club list), newest first.
create or replace function public.my_unseen_updates()
returns table (
  id uuid, title_he text, title_en text, line_he text, line_en text,
  button_he text, button_en text, link text, published_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me    uuid := public.current_member_id();
  v_since timestamptz;
  v_admin boolean;
begin
  if v_me is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  v_admin := public.is_admin();
  v_since := coalesce(
    (select s.seen_at from public.member_updates_seen s where s.member_id = v_me),
    (select m.created_at from public.members m where m.id = v_me));
  return query
  select u.id, u.title_he, u.title_en, u.line_he, u.line_en, u.button_he, u.button_en, u.link, u.published_at
  from public.site_updates u
  where u.published_at is not null
    and u.published_at > v_since
    and (u.audience = 'members' or v_admin)
  order by u.published_at desc;
end;
$$;

-- Move my own "last seen" mark to now (pressing "הבנתי"). Never backward.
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
  p_id uuid,
  p_title_he text, p_title_en text,
  p_line_he text, p_line_en text,
  p_button_he text, p_button_en text,
  p_link text, p_audience text, p_publish boolean
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me  uuid := public.current_member_id();
  v_th  text := nullif(btrim(coalesce(p_title_he, '')), '');
  v_te  text := nullif(btrim(coalesce(p_title_en, '')), '');
  v_lh  text := nullif(btrim(coalesce(p_line_he, '')), '');
  v_le  text := nullif(btrim(coalesce(p_line_en, '')), '');
  v_bh  text := nullif(btrim(coalesce(p_button_he, '')), '');
  v_be  text := nullif(btrim(coalesce(p_button_en, '')), '');
  v_ln  text := nullif(btrim(coalesce(p_link, '')), '');
  v_aud text := coalesce(p_audience, 'members');
  v_id  uuid;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if v_th is null or v_lh is null or v_bh is null or v_ln is null then
    raise exception 'an update needs a Hebrew title, line and button, and a link' using errcode = '23514';
  end if;
  if p_publish is null then
    raise exception 'publish must be true or false' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.site_updates u where u.author_id = v_me and u.created_at > now() - interval '24 hours') >= 50 then
      raise exception 'too many new updates today' using errcode = '54000';
    end if;
    insert into public.site_updates
      (title_he, title_en, line_he, line_en, button_he, button_en, link, audience, published_at, author_id, updated_by)
    values (v_th, v_te, v_lh, v_le, v_bh, v_be, v_ln, v_aud, case when p_publish then now() end, v_me, v_me)
    returning site_updates.id into v_id;
    return v_id;
  end if;
  update public.site_updates u set
    title_he = v_th, title_en = v_te, line_he = v_lh, line_en = v_le, button_he = v_bh, button_en = v_be,
    link = v_ln, audience = v_aud,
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

-- For the admin list ("seen by X of N"): per published entry, how many active members have seen it
-- (their mark is at or after it was published) out of all active members. Numbers only, no names.
create or replace function public.admin_update_stats()
returns table (update_id uuid, seen int, total int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_total int;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  v_total := (select count(*)::int from public.members m where m.status = 'active');
  return query
  select u.id,
         (select count(*)::int
            from public.member_updates_seen s
            join public.members m on m.id = s.member_id and m.status = 'active'
           where s.seen_at >= u.published_at),
         v_total
  from public.site_updates u
  where u.published_at is not null;
end;
$$;

revoke all on function public.my_unseen_updates(), public.mark_updates_seen(),
  public.admin_save_update(uuid, text, text, text, text, text, text, text, text, boolean),
  public.admin_delete_update(uuid), public.admin_update_stats()
  from public, anon, authenticated;
grant execute on function public.my_unseen_updates(), public.mark_updates_seen(),
  public.admin_save_update(uuid, text, text, text, text, text, text, text, text, boolean),
  public.admin_delete_update(uuid), public.admin_update_stats()
  to authenticated;
