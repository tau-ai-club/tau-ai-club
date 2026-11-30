-- Founders' tasks (DECISIONS 30.11): a separate tab where the club's founders work on their tasks
-- together: who does what, and where each task stands.
--
-- Who (DECISIONS 30.11, second row, final):
--   * A founder is a member with a row in public.founders. It is a separate mark, NOT "every admin":
--     an admin who isn't a founder (an "editor") keeps every admin power except this tab, and sees
--     neither the tab nor any of its data, the marks included. Members, guests and people off the club
--     list see nothing.
--   * Only a founder adds or removes a founder, from inside the tab (founder_set_founder). Admins
--     can't, in the database too: there are no write grants on founders, and a non-founder can't
--     delete a founder's member row or change the emails a founder signs in with (that would let an
--     admin take over a founder's account). The last founder can't be removed.
--   * Every mark change is written to the founders' history (founder_added / founder_removed, with
--     who did it).
--   * The first founders are set once by SQL at launch (by member id, as the table owner), never
--     seeded or committed.
--
-- What:
--   * A task has a name, one or more owners (founders only), a status (todo / doing / done), an
--     optional due date, an optional link to an event, and a comments thread.
--   * Every founder can add, edit, assign, change the status of and delete any task. Every change is
--     written to founder_activity (who, what, when); a comment's author can delete their own comment.
--
-- How it's enforced:
--   * RLS: founders (is_founder()) read the founders' tables. Nobody else reads anything.
--   * Nobody writes these tables directly: no insert/update/delete grants at all. Every write is a
--     security-definer RPC below that checks the caller and writes the history in the same step.
--   * Names and photos of the people involved come from founder_people(), founders only, never an
--     email. No personal data beyond names; nothing real is seeded.
-- Every function is `set search_path = ''` and fully qualifies names.

create type public.founder_task_status as enum ('todo', 'doing', 'done');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.founders (
  member_id  uuid primary key references public.members (id) on delete cascade,
  added_by   uuid references public.members (id) on delete set null,
  added_at   timestamptz not null default now()
);

create table public.founder_tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  status      public.founder_task_status not null default 'todo',
  due_on      date,
  event_id    uuid references public.events (id) on delete set null,
  created_by  uuid references public.members (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references public.members (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create index founder_tasks_status_idx on public.founder_tasks (status);
create index founder_tasks_event_idx on public.founder_tasks (event_id);

create table public.founder_task_owners (
  task_id    uuid not null references public.founder_tasks (id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  primary key (task_id, member_id)
);
create index founder_task_owners_member_idx on public.founder_task_owners (member_id);

create table public.founder_task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.founder_tasks (id) on delete cascade,
  author_id   uuid references public.members (id) on delete set null,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index founder_task_comments_task_idx on public.founder_task_comments (task_id, created_at);

-- Who changed what, and when. task_title is a copy, so "deleted <name>" still reads after the task is
-- gone (task_id then becomes null). detail holds the before/after values, member ids for owners.
create table public.founder_activity (
  id          bigint generated always as identity primary key,
  task_id     uuid references public.founder_tasks (id) on delete set null,
  task_title  text check (task_title is null or char_length(task_title) <= 200),
  actor_id    uuid references public.members (id) on delete set null,
  action      text not null check (action in (
                'created', 'renamed', 'status', 'due', 'owners', 'event', 'deleted',
                'founder_added', 'founder_removed')),
  detail      jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  at          timestamptz not null default now()
);
create index founder_activity_task_idx on public.founder_activity (task_id, at desc);
create index founder_activity_at_idx on public.founder_activity (at desc);

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
-- current_member_id() is already only an ACTIVE member with a verified email on the list.
create or replace function public.is_founder()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.founders f where f.member_id = public.current_member_id()
  )
$$;

create or replace function public.assert_founder()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
begin
  if v_me is null or not exists (select 1 from public.founders f where f.member_id = v_me) then
    raise exception 'founders only' using errcode = '42501';
  end if;
  return v_me;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and RLS (start from nothing; reads only)
-- ---------------------------------------------------------------------------
revoke all on public.founders, public.founder_tasks, public.founder_task_owners,
              public.founder_task_comments, public.founder_activity
  from public, anon, authenticated;
grant select on public.founders, public.founder_tasks, public.founder_task_owners,
                public.founder_task_comments, public.founder_activity
  to authenticated;

alter table public.founders              enable row level security;
alter table public.founder_tasks         enable row level security;
alter table public.founder_task_owners   enable row level security;
alter table public.founder_task_comments enable row level security;
alter table public.founder_activity      enable row level security;

create policy "founders read founders" on public.founders for select to authenticated
  using ((select public.is_founder()));
create policy "founders read tasks" on public.founder_tasks for select to authenticated
  using ((select public.is_founder()));
create policy "founders read owners" on public.founder_task_owners for select to authenticated
  using ((select public.is_founder()));
create policy "founders read comments" on public.founder_task_comments for select to authenticated
  using ((select public.is_founder()));
create policy "founders read activity" on public.founder_activity for select to authenticated
  using ((select public.is_founder()));

-- ---------------------------------------------------------------------------
-- Founder RPCs
-- ---------------------------------------------------------------------------

-- Owner ids, checked: de-duplicated, 1 to 10 of them, every one a founder.
create or replace function public.founder_owner_ids(p_owner_ids uuid[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := array(select distinct x from unnest(coalesce(p_owner_ids, '{}'::uuid[])) x where x is not null order by 1);
begin
  if cardinality(v_ids) = 0 then
    raise exception 'a task needs at least one owner' using errcode = '23514';
  end if;
  if cardinality(v_ids) > 10 then
    raise exception 'at most 10 owners' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(v_ids) x where not exists (select 1 from public.founders f where f.member_id = x)) then
    raise exception 'owners must be founders' using errcode = '23514';
  end if;
  return v_ids;
end;
$$;

create or replace function public.founder_check_event(p_event uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_event is not null and not exists (select 1 from public.events e where e.id = p_event) then
    raise exception 'no such event' using errcode = '23503';
  end if;
end;
$$;

create or replace function public.founder_create_task(
  p_title text,
  p_owner_ids uuid[],
  p_due date default null,
  p_event uuid default null,
  p_status public.founder_task_status default 'todo'
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me     uuid := public.assert_founder();
  v_title  text := nullif(btrim(p_title), '');
  v_owners uuid[] := public.founder_owner_ids(p_owner_ids);
  v_id     uuid;
begin
  if v_title is null then
    raise exception 'a task needs a name' using errcode = '23514';
  end if;
  perform public.founder_check_event(p_event);
  -- Spam guard, generous for a handful of people: 100 new tasks a day per founder.
  if (select count(*) from public.founder_tasks t where t.created_by = v_me and t.created_at > now() - interval '24 hours') >= 100 then
    raise exception 'too many new tasks today' using errcode = '54000';
  end if;

  -- "New" in a column starts in that column's status.
  insert into public.founder_tasks (title, status, due_on, event_id, created_by, updated_by)
  values (v_title, coalesce(p_status, 'todo'), p_due, p_event, v_me, v_me)
  returning id into v_id;
  insert into public.founder_task_owners (task_id, member_id) select v_id, x from unnest(v_owners) x;
  insert into public.founder_activity (task_id, task_title, actor_id, action, detail)
  values (v_id, v_title, v_me, 'created', jsonb_build_object('owners', to_jsonb(v_owners), 'status', coalesce(p_status, 'todo')));
  return v_id;
end;
$$;

-- Edit a task's name, owners, due date and event (the whole form). Only what changed is logged.
create or replace function public.founder_update_task(
  p_id uuid,
  p_title text,
  p_owner_ids uuid[],
  p_due date default null,
  p_event uuid default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me      uuid := public.assert_founder();
  v_title   text := nullif(btrim(p_title), '');
  v_owners  uuid[] := public.founder_owner_ids(p_owner_ids);
  v_old     public.founder_tasks;
  v_before  uuid[];
  v_added   uuid[];
  v_removed uuid[];
  v_changed boolean := false;
begin
  if v_title is null then
    raise exception 'a task needs a name' using errcode = '23514';
  end if;
  perform public.founder_check_event(p_event);
  select * into v_old from public.founder_tasks t where t.id = p_id for update;
  if not found then
    raise exception 'no such task' using errcode = 'P0002';
  end if;

  v_before := array(select o.member_id from public.founder_task_owners o where o.task_id = p_id order by 1);
  v_added := array(select x from unnest(v_owners) x except select y from unnest(v_before) y);
  v_removed := array(select y from unnest(v_before) y except select x from unnest(v_owners) x);

  if v_title is distinct from v_old.title then
    insert into public.founder_activity (task_id, task_title, actor_id, action, detail)
    values (p_id, v_title, v_me, 'renamed', jsonb_build_object('from', v_old.title, 'to', v_title));
    v_changed := true;
  end if;
  if p_due is distinct from v_old.due_on then
    insert into public.founder_activity (task_id, task_title, actor_id, action, detail)
    values (p_id, v_title, v_me, 'due', jsonb_build_object('from', v_old.due_on, 'to', p_due));
    v_changed := true;
  end if;
  if p_event is distinct from v_old.event_id then
    insert into public.founder_activity (task_id, task_title, actor_id, action, detail)
    values (p_id, v_title, v_me, 'event', jsonb_build_object('from', v_old.event_id, 'to', p_event));
    v_changed := true;
  end if;
  if cardinality(v_added) > 0 or cardinality(v_removed) > 0 then
    delete from public.founder_task_owners o where o.task_id = p_id and o.member_id = any (v_removed);
    insert into public.founder_task_owners (task_id, member_id) select p_id, x from unnest(v_added) x;
    insert into public.founder_activity (task_id, task_title, actor_id, action, detail)
    values (p_id, v_title, v_me, 'owners', jsonb_build_object('added', to_jsonb(v_added), 'removed', to_jsonb(v_removed)));
    v_changed := true;
  end if;

  if v_changed then
    update public.founder_tasks t
      set title = v_title, due_on = p_due, event_id = p_event, updated_by = v_me, updated_at = now()
      where t.id = p_id;
  end if;
end;
$$;

create or replace function public.founder_set_status(p_id uuid, p_status public.founder_task_status)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me  uuid := public.assert_founder();
  v_old public.founder_tasks;
begin
  if p_status is null then
    raise exception 'a status is required' using errcode = '23514';
  end if;
  select * into v_old from public.founder_tasks t where t.id = p_id for update;
  if not found then
    raise exception 'no such task' using errcode = 'P0002';
  end if;
  if v_old.status = p_status then
    return;
  end if;
  update public.founder_tasks t set status = p_status, updated_by = v_me, updated_at = now() where t.id = p_id;
  insert into public.founder_activity (task_id, task_title, actor_id, action, detail)
  values (p_id, v_old.title, v_me, 'status', jsonb_build_object('from', v_old.status, 'to', p_status));
end;
$$;

-- Any founder can delete any task. Its comments go with it; the history keeps "deleted <name>".
create or replace function public.founder_delete_task(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me    uuid := public.assert_founder();
  v_title text;
begin
  select t.title into v_title from public.founder_tasks t where t.id = p_id for update;
  if not found then
    raise exception 'no such task' using errcode = 'P0002';
  end if;
  insert into public.founder_activity (task_id, task_title, actor_id, action)
  values (p_id, v_title, v_me, 'deleted');
  delete from public.founder_tasks t where t.id = p_id;
end;
$$;

create or replace function public.founder_add_comment(p_task uuid, p_body text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := public.assert_founder();
  v_body text := nullif(btrim(p_body), '');
  v_id   uuid;
begin
  if v_body is null then
    raise exception 'a comment needs text' using errcode = '23514';
  end if;
  if not exists (select 1 from public.founder_tasks t where t.id = p_task) then
    raise exception 'no such task' using errcode = 'P0002';
  end if;
  if (select count(*) from public.founder_task_comments c where c.author_id = v_me and c.created_at > now() - interval '24 hours') >= 300 then
    raise exception 'too many comments today' using errcode = '54000';
  end if;
  insert into public.founder_task_comments (task_id, author_id, body) values (p_task, v_me, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

-- Only the comment's author deletes it.
create or replace function public.founder_delete_comment(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.assert_founder();
begin
  delete from public.founder_task_comments c where c.id = p_id and c.author_id = v_me;
  if not found then
    raise exception 'not your comment' using errcode = '42501';
  end if;
end;
$$;

-- Names and photos of everyone the board mentions: the founders, and anyone named in an owner,
-- comment or history row (a past founder still reads by name). Founders only; never an email.
create or replace function public.founder_people()
returns table (member_id uuid, full_name text, photo_url text, is_founder boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_founder();
  return query
    with ids as (
      select f.member_id as id from public.founders f
      union select o.member_id from public.founder_task_owners o
      union select c.author_id from public.founder_task_comments c where c.author_id is not null
      union select a.actor_id from public.founder_activity a where a.actor_id is not null
      union select (a.detail ->> 'member')::uuid from public.founder_activity a
        where a.action in ('founder_added', 'founder_removed') and a.detail ? 'member'
      union select jsonb_array_elements_text(a.detail -> k)::uuid
        from public.founder_activity a, unnest(array['owners', 'added', 'removed']) k
        where jsonb_typeof(a.detail -> k) = 'array'
    )
    select m.id, m.full_name, p.photo_url, exists (select 1 from public.founders f where f.member_id = m.id)
    from ids
    join public.members m on m.id = ids.id
    left join public.profiles p on p.member_id = m.id
    order by m.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- The founder mark: founders only, from inside the tab. Logged for the founders to see.
-- ---------------------------------------------------------------------------
-- Members a founder can add: active members who aren't founders. Names only, never an email.
create or replace function public.founder_member_choices()
returns table (member_id uuid, full_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_founder();
  return query
    select m.id, m.full_name from public.members m
    where m.status = 'active' and not exists (select 1 from public.founders f where f.member_id = m.id)
    order by m.full_name;
end;
$$;

create or replace function public.founder_set_founder(p_member uuid, p_on boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.assert_founder();
begin
  if p_on is null then
    raise exception 'on or off' using errcode = '22023';
  end if;
  if p_on then
    if not exists (select 1 from public.members m where m.id = p_member and m.status = 'active') then
      raise exception 'no such member' using errcode = 'P0002';
    end if;
    insert into public.founders (member_id, added_by) values (p_member, v_me) on conflict (member_id) do nothing;
    if found then
      insert into public.founder_activity (actor_id, action, detail)
      values (v_me, 'founder_added', jsonb_build_object('member', p_member));
    end if;
  else
    -- keep_one_founder (below) refuses removing the last one.
    delete from public.founders f where f.member_id = p_member;
    if found then
      -- A past founder no longer owns tasks (the history keeps who did what).
      delete from public.founder_task_owners o where o.member_id = p_member;
      insert into public.founder_activity (actor_id, action, detail)
      values (v_me, 'founder_removed', jsonb_build_object('member', p_member));
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guards (triggers): whoever does it, through whatever path
-- ---------------------------------------------------------------------------
-- Never leave the club without a founder (the RPC, a member's removal, or SQL). Rows are locked
-- first, so two removals at once can't both pass the count.
create or replace function public.keep_one_founder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.founders f for update;
  if (select count(*) from public.founders f where f.member_id <> old.member_id) = 0 then
    raise exception 'cannot remove the last founder' using errcode = 'P0001';
  end if;
  return old;
end;
$$;
create trigger founders_keep_one
  before delete on public.founders
  for each row execute function public.keep_one_founder();

-- Through the API (roles anon / authenticated), only a founder may remove a founder's member row or
-- change the emails a founder signs in with. Otherwise an admin who isn't a founder could add their
-- own address to a founder's row and sign in as them, or drop a founder by removing the member.
-- F3 (tau-security): it also covers a founder's members.status (today 'active' only; a second value would let an admin
-- lock a founder out, since current_member_id() requires 'active'; tau-security F3).
-- Only SQL run as the owner, supabase_admin or the service role (the launch set-up) passes without
-- the check: an allow-list, so a future API role is checked too (tau-security F2). The role GUC is
-- what PostgREST sets with SET LOCAL ROLE; SECURITY DEFINER changes the user, not this setting.
create or replace function public.protect_founder_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_api boolean := coalesce(nullif(current_setting('role', true), ''), 'none')
                     not in ('none', 'postgres', 'supabase_admin', 'service_role');
  v_ids uuid[];
begin
  if not v_api or public.is_founder() then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'members' then
    v_ids := array[old.id];
  elsif tg_op = 'INSERT' then
    v_ids := array[new.member_id];
  elsif tg_op = 'DELETE' then
    v_ids := array[old.member_id];
  else
    v_ids := array[old.member_id, new.member_id];
  end if;
  if exists (select 1 from public.founders f where f.member_id = any (v_ids)) then
    -- A generic refusal, worded like any permission error (tau-security F1): it names no founder
    -- and no reason. An editor can still tell refused from allowed for a given member. That is
    -- accepted (the manager, 30.11): who the founders are isn't secret, only their board is.
    raise exception 'permission denied for table %', tg_table_name using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger members_protect_founders
  before delete or update of status on public.members
  for each row execute function public.protect_founder_identity();
create trigger member_emails_protect_founders
  before insert or update or delete on public.member_emails
  for each row execute function public.protect_founder_identity();

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  public.is_founder(), public.assert_founder(),
  public.founder_owner_ids(uuid[]), public.founder_check_event(uuid),
  public.founder_create_task(text, uuid[], date, uuid, public.founder_task_status),
  public.founder_update_task(uuid, text, uuid[], date, uuid),
  public.founder_set_status(uuid, public.founder_task_status),
  public.founder_delete_task(uuid),
  public.founder_add_comment(uuid, text), public.founder_delete_comment(uuid),
  public.founder_people(),
  public.founder_member_choices(), public.founder_set_founder(uuid, boolean),
  public.keep_one_founder(), public.protect_founder_identity()
  from public, anon, authenticated;

-- is_founder() only says whether the CALLER is a founder (the header's link and the page guard).
grant execute on function
  public.is_founder(),
  public.founder_create_task(text, uuid[], date, uuid, public.founder_task_status),
  public.founder_update_task(uuid, text, uuid[], date, uuid),
  public.founder_set_status(uuid, public.founder_task_status),
  public.founder_delete_task(uuid),
  public.founder_add_comment(uuid, text), public.founder_delete_comment(uuid),
  public.founder_people(),
  public.founder_member_choices(), public.founder_set_founder(uuid, boolean)
  to authenticated;
