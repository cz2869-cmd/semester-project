-- When a multiplayer round moves pick → reveal, archive every locked pick into
-- play_meme_records (one row per player) for admin / research review.

create or replace function public.archive_play_room_meme_records_on_reveal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.phase = 'reveal'
    and OLD.phase = 'pick'
    and NEW.prompt is not null
    and length(trim(NEW.prompt)) > 0
  then
    insert into public.play_meme_records (
      profile_id,
      image_id,
      image_url,
      caption_text,
      prompt_text,
      game_mode,
      created_by_user_id,
      modified_by_user_id
    )
    select
      p.user_id,
      p.image_id,
      p.image_url,
      left(trim(NEW.prompt), 500),
      left(trim(NEW.prompt), 500),
      'pick',
      p.user_id,
      p.user_id
    from public.play_room_picks p
    where p.room_id = NEW.id;
  end if;

  return NEW;
end;
$$;

drop trigger if exists play_rooms_archive_memes_on_reveal on public.play_rooms;

create trigger play_rooms_archive_memes_on_reveal
  after update of phase on public.play_rooms
  for each row
  execute function public.archive_play_room_meme_records_on_reveal();