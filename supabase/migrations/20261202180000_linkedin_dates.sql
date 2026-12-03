-- "Connect on LinkedIn": tell new links from old (DECISIONS 02.12).
--
-- What:
--   * The site records the day (Israel time) a member's LinkedIn link was added, or changed to a
--     different address. Links that were already there have no date: they count as old (no fake dates).
--   * The list reads it through member_linkedin_dates(): member id + day, only for active members who
--     have a LinkedIn link now, i.e. the people the list already shows. Members only. Nothing else
--     about anyone: no time of day, no history, no other profile field.
--   * member_linkedin_new_count(): how many of those are new (last 30 days), for a marker. Members only.
--
-- How:
--   * member_linkedin_dates is a table with no grants at all (nobody reads or writes it directly).
--   * A trigger on profiles keeps it right, whoever saves the profile (the member, an admin, an
--     import): a new or different address sets today's date; the same address (ignoring case,
--     https://, a country subdomain such as il., and a trailing slash) keeps the old date; no link
--     removes the row. The date can't be set by hand through the API.
-- Every function is `set search_path = ''` and fully qualifies names.

create table public.member_linkedin_dates (
  member_id  uuid primary key references public.members (id) on delete cascade,
  added_on   date not null
);

revoke all on public.member_linkedin_dates from public, anon, authenticated;
alter table public.member_linkedin_dates enable row level security;
-- No policies: with no grants and RLS on, only the security-definer functions below touch it.

-- The address without the parts that don't make it a different link.
create or replace function public.linkedin_key(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    regexp_replace(regexp_replace(lower(btrim(coalesce(p_url, ''))), '^https?://([a-z]{2,3}\.)?', ''), '/+$', ''),
    '')
$$;

create or replace function public.profiles_linkedin_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new text := public.linkedin_key(new.links ->> 'linkedin');
  v_old text := case when tg_op = 'UPDATE' then public.linkedin_key(old.links ->> 'linkedin') end;
begin
  if v_new is null then
    delete from public.member_linkedin_dates d where d.member_id = new.member_id;
  elsif v_new is distinct from v_old then
    insert into public.member_linkedin_dates (member_id, added_on)
    values (new.member_id, (now() at time zone 'Asia/Jerusalem')::date)
    on conflict (member_id) do update set added_on = excluded.added_on;
  end if;
  return null;
end;
$$;

create trigger profiles_linkedin_date
  after insert or update of links on public.profiles
  for each row execute function public.profiles_linkedin_date();

-- For the list: the day each active member's current LinkedIn link was added. Members only.
create or replace function public.member_linkedin_dates()
returns table (member_id uuid, added_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_member() then
    raise exception 'members only' using errcode = '42501';
  end if;
  return query
  select d.member_id, d.added_on
  from public.member_linkedin_dates d
  join public.members m on m.id = d.member_id and m.status = 'active'
  join public.profiles p on p.member_id = d.member_id
  where public.linkedin_key(p.links ->> 'linkedin') is not null;
end;
$$;

-- For a marker in the members area: how many links are new (DECISIONS 02.12: added in the last 30
-- days, today included, Israel time; the same for every viewer). Counts the people the list shows
-- the caller: active members with a link, not the caller. Members only; a number, nothing else.
create or replace function public.member_linkedin_new_count()
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id();
begin
  if not public.is_member() then
    raise exception 'members only' using errcode = '42501';
  end if;
  return (
    select count(*)::int
    from public.member_linkedin_dates d
    join public.members m on m.id = d.member_id and m.status = 'active'
    join public.profiles p on p.member_id = d.member_id
    where d.member_id <> v_me
      and public.linkedin_key(p.links ->> 'linkedin') is not null
      and d.added_on > (now() at time zone 'Asia/Jerusalem')::date - 30
  );
end;
$$;

revoke all on function public.linkedin_key(text), public.profiles_linkedin_date(), public.member_linkedin_dates(),
  public.member_linkedin_new_count()
  from public, anon, authenticated;
grant execute on function public.member_linkedin_dates(), public.member_linkedin_new_count() to authenticated;
