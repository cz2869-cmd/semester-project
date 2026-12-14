"use server";

import { REVEAL_SECONDS } from "@/lib/play/multiplayer-constants";

import { requireSignedInPlayUser } from "./play-room-auth";

export async function advancePlayRoomRevealAction(
  roomId: string
): Promise<{ ok: true; phase: string } | { ok: false; message: string }> {
  const trimmed = roomId.trim();
  if (!trimmed) return { ok: false, message: "Missing room." };

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) return { ok: false, message: "Sign in required." };

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select(
      "phase, reveal_index, reveal_order, reveal_deadline_at, submissions"
    )
    .eq("id", trimmed)
    .maybeSingle();

  if (roomError || !room) return { ok: false, message: "Room not found." };
  if (room.phase !== "reveal") {
    return { ok: false, message: "Not in reveal phase." };
  }

  const order = (room.reveal_order ?? []) as string[];
  const deadline = room.reveal_deadline_at
    ? new Date(room.reveal_deadline_at).getTime()
    : 0;

  if (deadline > Date.now() + 500) {
    return { ok: false, message: "Reveal timer has not finished." };
  }

  const nextIndex = (room.reveal_index ?? 0) + 1;
  const now = new Date();

  if (nextIndex >= order.length) {
    const { error: resultsError } = await supabase
      .from("play_rooms")
      .update({
        phase: "results",
        reveal_index: nextIndex,
        reveal_deadline_at: null,
        modified_datetime_utc: now.toISOString(),
      })
      .eq("id", trimmed)
      .eq("phase", "reveal")
      .eq("reveal_index", room.reveal_index);

    if (resultsError) {
      return { ok: false, message: resultsError.message };
    }
    return { ok: true, phase: "results" };
  }

  const revealDeadline = new Date(now.getTime() + REVEAL_SECONDS * 1000);

  const { error: advanceError } = await supabase
    .from("play_rooms")
    .update({
      reveal_index: nextIndex,
      reveal_deadline_at: revealDeadline.toISOString(),
      modified_datetime_utc: now.toISOString(),
    })
    .eq("id", trimmed)
    .eq("phase", "reveal")
    .eq("reveal_index", room.reveal_index);

  if (advanceError) {
    return { ok: false, message: advanceError.message };
  }

  return { ok: true, phase: "reveal" };
}