-- Multiplayer pick matches: private rooms with join codes.

create table if not exists public.play_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_user_id uuid not null references public.profiles (id) on delete cascade,
  phase text not null default 'lobby'
    check (phase in ('lobby', 'loading', 'pick', 'reveal', 'results')),
  prompt text,
  meme_ids uuid[] not null default '{}',
  round_ends_at timestamptz,
  reveal_index int not null default 0,
  reveal_deadline_at timestamptz,
  submissions jsonb,
  reveal_order jsonb,
  created_datetime_utc timestamptz not null default now(),
  modified_datetime_utc timestamptz not null default now()
);

create index if not exists play_rooms_code_idx on public.play_rooms (code);

create table if not exists public.play_room_members (
  room_id uuid not null references public.play_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null,
  joined_datetime_utc timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists play_room_members_user_id_idx
  on public.play_room_members (user_id);

create table if not exists public.play_room_picks (
  room_id uuid not null references public.play_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  image_id uuid not null references public.images (id) on delete cascade,
  image_url text not null,
  locked_datetime_utc timestamptz not null default now(),
  primary key (room_id, user_id)
);

alter table public.play_rooms enable row level security;
alter table public.play_room_members enable row level security;
alter table public.play_room_picks enable row level security;

-- Membership checks bypass RLS (see fix migration for full definitions).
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

-- Rooms
drop policy if exists "Authenticated users can create play rooms" on public.play_rooms;
create policy "Authenticated users can create play rooms"
  on public.play_rooms
  for insert
  to authenticated
  with check (auth.uid() = host_user_id);

drop policy if exists "Authenticated can read lobby play rooms" on public.play_rooms;
create policy "Authenticated can read lobby play rooms"
  on public.play_rooms
  for select
  to authenticated
  using (phase = 'lobby');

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

-- Members
drop policy if exists "Users can join play rooms as themselves" on public.play_room_members;
create policy "Users can join play rooms as themselves"
  on public.play_room_members
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.play_rooms r
      where r.id = room_id
        and r.phase = 'lobby'
    )
  );

drop policy if exists "Play room members can read members" on public.play_room_members;
create policy "Play room members can read members"
  on public.play_room_members
  for select
  to authenticated
  using (room_id in (select public.get_my_play_room_ids()));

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

drop policy if exists "Members can update own picks in active rounds"
  on public.play_room_picks;
create policy "Members can update own picks in active rounds"
  on public.play_room_picks
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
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

alter table public.play_rooms replica identity full;
alter table public.play_room_members replica identity full;
alter table public.play_room_picks replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.play_rooms;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.play_room_members;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.play_room_picks;
exception
  when duplicate_object then null;
end $$;