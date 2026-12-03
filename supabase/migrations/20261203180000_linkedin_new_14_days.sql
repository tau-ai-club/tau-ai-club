-- LinkedIn "new" = the last 14 days (DECISIONS 03.12, replacing the 30 days set earlier that day).
-- member_linkedin_new_count() from 20261202180000_linkedin_dates.sql (already live) with 14 instead of
-- 30. Same body otherwise: members only, active members with a link, not the caller, today included,
-- Israel time; a number, nothing else. create or replace keeps its grants; they're restated below.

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
      and d.added_on > (now() at time zone 'Asia/Jerusalem')::date - 14
  );
end;
$$;

revoke all on function public.member_linkedin_new_count() from public, anon, authenticated;
grant execute on function public.member_linkedin_new_count() to authenticated;
