"use server";

import { requireSignedInPlayUser } from "./play-room-auth";

export async function submitPlayRoomPickAction(input: {
  roomId: string;
  imageId: string;
  imageUrl: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const roomId = input.roomId?.trim();
  const imageId = input.imageId?.trim();
  const imageUrl = input.imageUrl?.trim();

  if (!roomId || !imageId || !imageUrl) {
    return { ok: false, message: "Missing pick." };
  }

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) return { ok: false, message: "Sign in required." };

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select("phase, round_ends_at")
    .eq("id", roomId)
    .maybeSingle();

  if (roomError || !room || room.phase !== "pick") {
    return { ok: false, message: "Round is not accepting picks." };
  }

  if (room.round_ends_at && new Date(room.round_ends_at).getTime() < Date.now()) {
    return { ok: false, message: "Time is up." };
  }

  const { error: upsertError } = await supabase.from("play_room_picks").upsert(
    {
      room_id: roomId,
      user_id: user.id,
      image_id: imageId,
      image_url: imageUrl,
      locked_datetime_utc: new Date().toISOString(),
    },
    { onConflict: "room_id,user_id" }
  );

  if (upsertError) {
    console.error("submitPlayRoomPickAction:", upsertError.message);
    return { ok: false, message: upsertError.message };
  }

  return { ok: true };
}