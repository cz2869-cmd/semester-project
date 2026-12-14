"use server";

import { requireSignedInPlayUser } from "./play-room-auth";

export async function resetPlayRoomLobbyAction(
  roomId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = roomId.trim();
  if (!trimmed) return { ok: false, message: "Missing room." };

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) return { ok: false, message: "Sign in required." };

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select("host_user_id, phase")
    .eq("id", trimmed)
    .maybeSingle();

  if (roomError || !room) return { ok: false, message: "Room not found." };
  if (room.host_user_id !== user.id) {
    return { ok: false, message: "Only the host can start another round." };
  }

  await supabase.from("play_room_picks").delete().eq("room_id", trimmed);

  const { error: updateError } = await supabase
    .from("play_rooms")
    .update({
      phase: "lobby",
      prompt: null,
      meme_ids: [],
      round_ends_at: null,
      reveal_index: 0,
      reveal_deadline_at: null,
      submissions: null,
      reveal_order: null,
      modified_datetime_utc: new Date().toISOString(),
    })
    .eq("id", trimmed);

  if (updateError) {
    return { ok: false, message: updateError.message };
  }

  return { ok: true };
}