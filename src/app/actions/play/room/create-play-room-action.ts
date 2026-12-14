"use server";

import { generateRoomCode } from "@/lib/play/room-code";

import { requireSignedInPlayUser } from "./play-room-auth";

export async function createPlayRoomAction(displayName: string): Promise<
  | { ok: true; roomId: string; code: string }
  | { ok: false; message: string }
> {
  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) {
    return { ok: false, message: "Sign in to create a room." };
  }

  const name = displayName.trim() || user.email?.split("@")[0] || "Player";

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateRoomCode();
    const { data: room, error: roomError } = await supabase
      .from("play_rooms")
      .insert({
        code,
        host_user_id: user.id,
        phase: "lobby",
        modified_datetime_utc: new Date().toISOString(),
      })
      .select("id, code")
      .maybeSingle();

    if (roomError) {
      if (roomError.code === "23505") continue;
      console.error("createPlayRoomAction room:", roomError.message);
      return { ok: false, message: roomError.message };
    }

    if (!room) {
      return { ok: false, message: "Could not create room." };
    }

    const { error: memberError } = await supabase.from("play_room_members").insert({
      room_id: room.id,
      user_id: user.id,
      display_name: name.slice(0, 80),
    });

    if (memberError) {
      console.error("createPlayRoomAction member:", memberError.message);
      return { ok: false, message: memberError.message };
    }

    return { ok: true, roomId: room.id, code: room.code };
  }

  return { ok: false, message: "Could not generate a unique room code." };
}