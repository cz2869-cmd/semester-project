"use server";

import { normalizeRoomCode } from "@/lib/play/room-code";

import { requireSignedInPlayUser } from "./play-room-auth";

const MAX_ROOM_PLAYERS = 8;

export async function joinPlayRoomAction(
  rawCode: string,
  displayName: string
): Promise<
  | { ok: true; roomId: string; code: string }
  | { ok: false; message: string }
> {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) {
    return { ok: false, message: "Enter a valid room code." };
  }

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) {
    return { ok: false, message: "Sign in to join a room." };
  }

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select("id, code, phase")
    .eq("code", code)
    .maybeSingle();

  if (roomError || !room) {
    return { ok: false, message: "Room not found." };
  }

  if (room.phase !== "lobby") {
    return { ok: false, message: "That round already started." };
  }

  const { data: existing } = await supabase
    .from("play_room_members")
    .select("user_id")
    .eq("room_id", room.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing) {
    return { ok: true, roomId: room.id, code: room.code };
  }

  const { count } = await supabase
    .from("play_room_members")
    .select("user_id", { count: "exact", head: true })
    .eq("room_id", room.id);

  if ((count ?? 0) >= MAX_ROOM_PLAYERS) {
    return { ok: false, message: "Room is full." };
  }

  const name = displayName.trim() || user.email?.split("@")[0] || "Player";
  const { error: memberError } = await supabase.from("play_room_members").insert({
    room_id: room.id,
    user_id: user.id,
    display_name: name.slice(0, 80),
  });

  if (memberError) {
    console.error("joinPlayRoomAction:", memberError.message);
    return { ok: false, message: memberError.message };
  }

  return { ok: true, roomId: room.id, code: room.code };
}