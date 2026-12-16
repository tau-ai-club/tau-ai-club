-- Certificate verification (tauaiclub.com/verify). Each printed certificate carries a code
-- (TAUAI-XXXX-XXXX); anyone with the code can see the name, course and date on it.
-- The table itself is closed: no policy, so anon/authenticated cannot list or read rows.
-- The only public door is verify_certificate(code), which returns at most the one matching row,
-- so the list of holders can't be enumerated. Rows are added by the manager with the SQL editor
-- (real names never go in git).

create table if not exists public.certificates (
  code         text primary key check (code ~ '^TAUAI-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  full_name    text not null check (length(full_name) between 1 and 120),
  course_title text not null check (length(course_title) between 1 and 200),
  issuer       text not null default 'TAU AI Club',
  issued_on    date not null,
  revoked      boolean not null default false,
  created_at   timestamptz not null default now()
);

alter table public.certificates enable row level security;
revoke all on table public.certificates from public, anon, authenticated;

create or replace function public.verify_certificate(p_code text)
returns table (code text, full_name text, course_title text, issuer text, issued_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select c.code, c.full_name, c.course_title, c.issuer, c.issued_on
  from public.certificates c
  where c.code = upper(btrim(p_code))
    and not c.revoked
  limit 1;
$$;

revoke all on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;
