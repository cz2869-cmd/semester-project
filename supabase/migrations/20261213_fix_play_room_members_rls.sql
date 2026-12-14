-- Fix infinite recursion on play_room_members RLS.
-- Policies must not SELECT from play_room_members under normal RLS.
-- Use SECURITY DEFINER helpers owned by postgres (bypasses RLS).

create or replace function public.get_my_play_room_ids()
returns setof uuid
language sql
security definer
set search_path = public
stable
as $$
  select room_id
  from public.play_room_members
  where user_id = auth.uid();
$$;

create or replace function public.is_play_room_member(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.get_my_play_room_ids() as room_id
    where room_id = p_room_id
  );
$$;

alter function public.get_my_play_room_ids() owner to postgres;
alter function public.is_play_room_member(uuid) owner to postgres;

revoke all on function public.get_my_play_room_ids() from public;
revoke all on function public.is_play_room_member(uuid) from public;
grant execute on function public.get_my_play_room_ids() to authenticated;
grant execute on function public.is_play_room_member(uuid) to authenticated;

-- Members
drop policy if exists "Play room members can read members" on public.play_room_members;
create policy "Play room members can read members"
  on public.play_room_members
  for select
  to authenticated
  using (room_id in (select public.get_my_play_room_ids()));

-- Rooms (in addition to "lobby" read policy)
drop policy if exists "Play room members can read rooms" on public.play_rooms;
create policy "Play room members can read rooms"
  on public.play_rooms
  for select
  to authenticated
  using (id in (select public.get_my_play_room_ids()));

drop policy if exists "Play room members can update rooms" on public.play_rooms;
create policy "Play room members can update rooms"
  on public.play_rooms
  for update
  to authenticated
  using (id in (select public.get_my_play_room_ids()))
  with check (id in (select public.get_my_play_room_ids()));

-- Picks
drop policy if exists "Members can lock picks in active rounds" on public.play_room_picks;
create policy "Members can lock picks in active rounds"
  on public.play_room_picks
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and room_id in (select public.get_my_play_room_ids())
    and exists (
      select 1
      from public.play_rooms r
      where r.id = play_room_picks.room_id
        and r.phase = 'pick'
    )
  );

drop policy if exists "Play room members can read picks" on public.play_room_picks;
create policy "Play room members can read picks"
  on public.play_room_picks
  for select
  to authenticated
  using (room_id in (select public.get_my_play_room_ids()));

drop policy if exists "Play room members can delete picks" on public.play_room_picks;
create policy "Play room members can delete picks"
  on public.play_room_picks
  for delete
  to authenticated
  using (room_id in (select public.get_my_play_room_ids()));