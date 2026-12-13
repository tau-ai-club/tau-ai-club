-- Profile interests (Yair, 10.12; replaces "no interests field" of 22.11 once approved).
-- A member picks up to 5 from a fixed list kept in code (src/lib/members/interests.ts).
-- Stored as keys ("travel"), never as free text; the database refuses anything outside the fixed list
-- (security M1, 13.12). Keep the list below in step with src/lib/members/interests.ts. Written only through save_my_profile();
-- read through member_profile() and the existing "members read profiles" policy.

alter table public.profiles
  add column interests text[] not null default '{}'
    check (
      cardinality(interests) <= 5
      -- Every element must be one of the keys in src/lib/members/interests.ts. Containment
      -- is per element: a NULL, '', 'a,b' or a long string is not in the list, so it fails.
      and interests <@ array[
        'ai', 'coding', 'startups', 'data-science', 'cyber', 'robotics',
        'ux-ui', 'crypto', 'gadgets', 'product', 'football', 'basketball',
        'running', 'gym', 'yoga', 'swimming', 'cycling', 'tennis',
        'surfing', 'martial-arts', 'instrument', 'singing', 'concerts', 'electronic',
        'rock', 'hip-hop', 'jazz', 'israeli-music', 'classical', 'music-production',
        'photography', 'drawing', 'writing', 'graphic-design', 'film', 'theater',
        'dance', 'fashion', 'diy', 'content', 'cooking', 'baking',
        'coffee', 'wine', 'beer', 'restaurants', 'parties', 'vegan',
        'standup', 'street-food', 'hiking', 'camping', 'travel', 'beach',
        'diving', 'climbing', 'skiing', 'gardening', 'animals', 'sustainability',
        'video-games', 'board-games', 'chess', 'cards', 'escape-rooms', 'mobile-games',
        'rpg', 'puzzles', 'esports', 'trivia', 'books', 'podcasts',
        'history', 'philosophy', 'psychology', 'space', 'investing', 'languages',
        'volunteering', 'tv-series'
      ]::text[]
    );

-- save_my_profile() gains p_interests. It has a default (null = keep what is saved), so the
-- current code keeps working between the migration and the deploy.
drop function public.save_my_profile(text, smallint, text, text, text, text, jsonb, text, text, boolean, boolean);
create function public.save_my_profile(
  p_full_name text, p_year smallint, p_faculty text, p_program text,
  p_bio_he text, p_bio_en text, p_links jsonb,
  p_phone text, p_contact_email text, p_share_phone boolean, p_share_email boolean,
  p_interests text[] default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member uuid := public.current_member_id();
  v_name   text := btrim(coalesce(p_full_name, ''));
begin
  if v_member is null then
    raise exception 'members only' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'name must be 1-120 characters' using errcode = '22023';
  end if;

  update public.members m set full_name = v_name
    where m.id = v_member and m.full_name is distinct from v_name;

  insert into public.profiles (member_id) values (v_member) on conflict (member_id) do nothing;
  update public.profiles p set
    year      = p_year,
    faculty   = nullif(btrim(coalesce(p_faculty, '')), ''),
    program   = nullif(btrim(coalesce(p_program, '')), ''),
    bio_he    = nullif(btrim(coalesce(p_bio_he, '')), ''),
    bio_en    = nullif(btrim(coalesce(p_bio_en, '')), ''),
    links     = coalesce(p_links, '{}'::jsonb),
    -- Duplicates dropped, first pick wins; the check constraint enforces the limit and format.
    interests = case when p_interests is null then p.interests
                     else array(select k from unnest(p_interests) with ordinality u(k, i)
                                group by k order by min(i)) end
  where p.member_id = v_member;

  perform public.update_my_contact(p_phone, p_contact_email, p_share_phone, p_share_email);
end;
$$;

-- member_profile() gains `interests` (return type changes, so drop and recreate).
drop function public.member_profile(uuid);
create function public.member_profile(p_member_id uuid)
returns table (
  id uuid, full_name text, photo_url text, year smallint, faculty text, program text,
  bio_he text, bio_en text, links jsonb, is_self boolean, interests text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.full_name, p.photo_url, p.year, p.faculty, p.program, p.bio_he, p.bio_en,
         coalesce(p.links, '{}'::jsonb), m.id = public.current_member_id(),
         coalesce(p.interests, '{}')
  from public.members m
  left join public.profiles p on p.member_id = m.id
  where public.is_member() and m.status = 'active' and m.id = p_member_id
$$;

revoke all on function
  public.member_profile(uuid),
  public.save_my_profile(text, smallint, text, text, text, text, jsonb, text, text, boolean, boolean, text[])
  from public, anon, authenticated;
grant execute on function
  public.member_profile(uuid),
  public.save_my_profile(text, smallint, text, text, text, text, jsonb, text, text, boolean, boolean, text[])
  to authenticated;
