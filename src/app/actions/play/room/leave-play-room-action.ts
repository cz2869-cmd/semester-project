"use server";

import { requireSignedInPlayUser } from "./play-room-auth";

export async function leavePlayRoomAction(
  roomId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = roomId.trim();
  if (!trimmed) {
    return { ok: false, message: "Missing room." };
  }

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) {
    return { ok: false, message: "Sign in required." };
  }

  const { error } = await supabase.rpc("leave_play_room", {
    p_room_id: trimmed,
  });

  if (error) {
    console.error("leavePlayRoomAction:", error.message);
    return { ok: false, message: error.message };
  }

  return { ok: true };
}