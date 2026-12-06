-- Archive of memes players make/generate in Play.
-- Stored for humor research; not used in product feeds yet.

create table if not exists public.play_meme_records (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id),
  image_id uuid not null references public.images (id) on delete cascade,
  image_url text,
  caption_text text not null,
  context_text text,
  prompt_text text,
  game_mode text not null
    check (game_mode in ('caption', 'pick', 'cah')),
  created_by_user_id uuid not null references public.profiles (id),
  modified_by_user_id uuid not null references public.profiles (id),
  created_datetime_utc timestamptz not null default now(),
  modified_datetime_utc timestamptz not null default now()
);

create index if not exists play_meme_records_profile_id_idx
  on public.play_meme_records (profile_id);

create index if not exists play_meme_records_image_id_idx
  on public.play_meme_records (image_id);

create index if not exists play_meme_records_created_datetime_utc_idx
  on public.play_meme_records (created_datetime_utc desc);

alter table public.play_meme_records enable row level security;

drop policy if exists "Users can insert own play meme records"
  on public.play_meme_records;
create policy "Users can insert own play meme records"
  on public.play_meme_records
  for insert
  to authenticated
  with check (auth.uid() = profile_id);

drop policy if exists "Users can select own play meme records"
  on public.play_meme_records;
create policy "Users can select own play meme records"
  on public.play_meme_records
  for select
  to authenticated
  using (auth.uid() = profile_id);
