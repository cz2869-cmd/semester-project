"use server";

import {
  generateMemePrompt,
  ROUND_SECONDS,
} from "@/lib/meme-prompts";
import { loadRoundMemesForServer } from "@/lib/play/round-memes";

import { requireSignedInPlayUser } from "./play-room-auth";

const MIN_PLAYERS = 2;

export async function startPlayRoomRoundAction(
  roomId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = roomId.trim();
  if (!trimmed) return { ok: false, message: "Missing room." };

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) return { ok: false, message: "Sign in required." };

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select("id, host_user_id, phase")
    .eq("id", trimmed)
    .maybeSingle();

  if (roomError || !room) return { ok: false, message: "Room not found." };
  if (room.host_user_id !== user.id) {
    return { ok: false, message: "Only the host can start the round." };
  }
  if (room.phase !== "lobby" && room.phase !== "results") {
    return { ok: false, message: "Round already in progress." };
  }

  const { count } = await supabase
    .from("play_room_members")
    .select("user_id", { count: "exact", head: true })
    .eq("room_id", trimmed);

  if ((count ?? 0) < MIN_PLAYERS) {
    return {
      ok: false,
      message: `Need at least ${MIN_PLAYERS} players to start.`,
    };
  }

  const memes = await loadRoundMemesForServer();
  if (memes.length < 5) {
    return { ok: false, message: "Not enough memes in the library yet." };
  }

  const now = new Date();
  const roundEndsAt = new Date(now.getTime() + ROUND_SECONDS * 1000);

  await supabase.from("play_room_picks").delete().eq("room_id", trimmed);

  const { error: updateError } = await supabase
    .from("play_rooms")
    .update({
      phase: "pick",
      prompt: generateMemePrompt(),
      meme_ids: memes.map((m) => m.id),
      round_ends_at: roundEndsAt.toISOString(),
      reveal_index: 0,
      reveal_deadline_at: null,
      submissions: null,
      reveal_order: null,
      modified_datetime_utc: now.toISOString(),
    })
    .eq("id", trimmed)
    .in("phase", ["lobby", "results"]);

  if (updateError) {
    console.error("startPlayRoomRoundAction:", updateError.message);
    return { ok: false, message: updateError.message };
  }

  return { ok: true };
}