-- Leave a room: remove membership; delete room when empty; reassign host if needed.

create or replace function public.leave_play_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_was_host boolean := false;
begin
  if v_user is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1
    from public.play_room_members
    where room_id = p_room_id
      and user_id = v_user
  ) then
    return;
  end if;

  select (host_user_id = v_user)
  into v_was_host
  from public.play_rooms
  where id = p_room_id;

  delete from public.play_room_members
  where room_id = p_room_id
    and user_id = v_user;

  if not exists (
    select 1 from public.play_room_members where room_id = p_room_id
  ) then
    delete from public.play_rooms where id = p_room_id;
    return;
  end if;

  if v_was_host then
    update public.play_rooms
    set
      host_user_id = (
        select m.user_id
        from public.play_room_members m
        where m.room_id = p_room_id
        order by m.joined_datetime_utc asc
        limit 1
      ),
      modified_datetime_utc = now()
    where id = p_room_id;
  end if;
end;
$$;

alter function public.leave_play_room(uuid) owner to postgres;
revoke all on function public.leave_play_room(uuid) from public;
grant execute on function public.leave_play_room(uuid) to authenticated;