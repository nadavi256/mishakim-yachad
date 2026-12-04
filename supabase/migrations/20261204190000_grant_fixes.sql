-- Applied on the hosted project mjehhxcgjqdwamoutdlt before this file was added.
-- Kept so a fresh database matches production: anon may read the sport list only,
-- and private birth-date / phone / address data stays unreachable.

revoke truncate, references, trigger, maintain on table public.sports, public.profiles, public.profile_public, public.user_sports, public.activities, public.meeting_locations, public.participants, public.messages, public.reports, public.blocks, public.parent_consents from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on table public.sports to anon;
drop policy if exists sports_read_anon on public.sports;
create policy sports_read_anon on public.sports for select to anon using (true);
revoke all on schema private from anon;
revoke all on table private.user_private from public, anon, authenticated;
