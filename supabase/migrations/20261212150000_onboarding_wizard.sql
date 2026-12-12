-- Onboarding wizard fields. Not applied to production by the app.
-- Phone and email stay in private.user_private. They are not columns on
-- public.profiles, because a public profile row is readable by other users.
-- A child has no login. Only the parent who entered the row can read or write it.

alter table public.profiles
  add column if not exists first_name text not null default '',
  add column if not exists last_name text not null default '',
  add column if not exists gender text,
  add column if not exists is_parent boolean not null default false,
  add column if not exists region text,
  add column if not exists city text not null default '',
  add column if not exists sports text[] not null default '{}',
  add column if not exists gender_pref text,
  add column if not exists times text[] not null default '{}',
  add column if not exists levels text[] not null default '{}';

alter table private.user_private
  add column if not exists email text;

do $$
begin
  alter table public.profiles
    add constraint profiles_first_name_len check (char_length(first_name) <= 40);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_last_name_len check (char_length(last_name) <= 40);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_city_len check (char_length(city) <= 80);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_gender_check check (gender is null or gender in ('woman', 'man', 'other'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_region_check check (region is null or region in ('north', 'center', 'shfela', 'south'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_gender_pref_check check (gender_pref is null or gender_pref in ('women', 'men', 'any'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table private.user_private
    add constraint user_private_email_len check (email is null or char_length(email) <= 200);
exception when duplicate_object then null;
end $$;

create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles (user_id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 40),
  age int not null check (age between 4 and 17),
  gender text not null check (gender in ('boy', 'girl')),
  sports text[] not null default '{}',
  levels text[] not null default '{}',
  gender_pref text check (gender_pref is null or gender_pref in ('women', 'men', 'any')),
  created_at timestamptz not null default now()
);

create index if not exists children_parent_idx on public.children (parent_id);

alter table public.children enable row level security;
alter table public.children force row level security;

revoke all on table public.children from public, anon;
grant select, insert, update, delete on table public.children to authenticated;
revoke truncate, references, trigger, maintain on table public.children from anon, authenticated;

drop policy if exists children_own on public.children;
create policy children_own on public.children
  for all to authenticated
  using ((select auth.uid()) = parent_id)
  with check ((select auth.uid()) = parent_id);

-- New profile columns are writable by the signed-in user. phone and email are not among them.
grant update (
  first_name, last_name, gender, is_parent, region, city, sports, gender_pref, times, levels
) on table public.profiles to authenticated;

-- Owner-only contact details. Other roles keep the existing revoke.
create or replace function public.my_contact()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'phone', row.phone,
    'email', row.email,
    'birth_date', row.birth_date
  )
  from private.user_private as row
  where row.user_id = (select auth.uid());
$$;

create or replace function public.save_my_contact(p_phone text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  digits text;
begin
  if uid is null then
    raise exception 'sign-in required';
  end if;
  digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if char_length(digits) < 9 or char_length(coalesce(p_phone, '')) > 30 then
    raise exception 'invalid phone';
  end if;
  if p_email is not null and char_length(trim(p_email)) > 200 then
    raise exception 'invalid email';
  end if;
  update private.user_private
  set phone = trim(p_phone),
      email = nullif(trim(coalesce(p_email, '')), ''),
      updated_at = now()
  where user_id = uid;
  if not found then
    raise exception 'profile missing';
  end if;
end;
$$;

revoke all on function public.my_contact() from public, anon;
revoke all on function public.save_my_contact(text, text) from public, anon;
grant execute on function public.my_contact() to authenticated;
grant execute on function public.save_my_contact(text, text) to authenticated;

comment on table public.children is
  'Children entered by a logged-in parent. No auth user, no login, visible only to that parent.';
comment on function public.my_contact() is
  'Phone, email, and birth date of the signed-in user only.';
