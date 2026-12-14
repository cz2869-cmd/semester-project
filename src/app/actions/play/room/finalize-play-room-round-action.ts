"use server";

import { judgeMemePickAction } from "@/app/actions/game/judge-meme-pick-action";
import { scoreFromVerdict } from "@/lib/meme-caption-judge";
import type { PlayRoomStoredSubmission } from "@/lib/play/room-state";
import { REVEAL_SECONDS } from "@/lib/play/multiplayer-constants";

import { requireSignedInPlayUser } from "./play-room-auth";

function shuffleIds(ids: string[]): string[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function finalizePlayRoomRoundAction(
  roomId: string
): Promise<
  | { ok: true; alreadyDone?: boolean }
  | { ok: false; message: string }
> {
  const trimmed = roomId.trim();
  if (!trimmed) return { ok: false, message: "Missing room." };

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) return { ok: false, message: "Sign in required." };

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select("id, phase, prompt, round_ends_at, meme_ids")
    .eq("id", trimmed)
    .maybeSingle();

  if (roomError || !room) return { ok: false, message: "Room not found." };

  if (room.phase === "reveal" || room.phase === "results") {
    return { ok: true, alreadyDone: true };
  }

  if (room.phase !== "pick") {
    return { ok: false, message: "Nothing to finalize." };
  }

  const prompt = room.prompt?.trim() ?? "";
  if (!prompt) return { ok: false, message: "Missing prompt." };

  const { data: members, error: membersError } = await supabase
    .from("play_room_members")
    .select("user_id")
    .eq("room_id", trimmed);

  if (membersError) {
    return { ok: false, message: membersError.message };
  }

  const memberIds = (members ?? []).map((m) => m.user_id);
  if (memberIds.length === 0) {
    return { ok: false, message: "No players in room." };
  }

  const { data: picks, error: picksError } = await supabase
    .from("play_room_picks")
    .select("user_id, image_id, image_url")
    .eq("room_id", trimmed);

  if (picksError) {
    return { ok: false, message: picksError.message };
  }

  const pickByUser = Object.fromEntries(
    (picks ?? []).map((p) => [p.user_id, p] as const)
  );

  const roundEnded =
    room.round_ends_at &&
    new Date(room.round_ends_at).getTime() <= Date.now();
  const allLocked = memberIds.every((id) => pickByUser[id]);

  if (!roundEnded && !allLocked) {
    return { ok: false, message: "Waiting for players." };
  }

  const submissions: PlayRoomStoredSubmission[] = [];

  for (const playerId of memberIds) {
    const pick = pickByUser[playerId];
    if (!pick) {
      submissions.push({
        playerId,
        caption: prompt,
        imageUrl: "",
        imageId: null,
        score: 1,
        judgment: {
          verdict: "miss",
          comment: "No meme locked in. the judge is unimpressed!!",
        },
        hearted: false,
      });
      continue;
    }

    let judgment = null;
    let score = pick ? 5 : 1;
    try {
      judgment = await judgeMemePickAction(pick.image_id, prompt);
      score = scoreFromVerdict(
        judgment.verdict,
        `${playerId}|${pick.image_id}`
      );
    } catch {
      judgment = {
        verdict: "close" as const,
        comment: "The judge glitched, but the meme stands.",
      };
      score = 5;
    }

    submissions.push({
      playerId,
      caption: prompt,
      imageUrl: pick.image_url,
      imageId: pick.image_id,
      score,
      judgment,
      hearted: false,
    });
  }

  const revealOrder = shuffleIds(memberIds);
  const now = new Date();
  const revealDeadline = new Date(now.getTime() + REVEAL_SECONDS * 1000);

  const { error: updateError } = await supabase
    .from("play_rooms")
    .update({
      phase: "reveal",
      submissions,
      reveal_order: revealOrder,
      reveal_index: 0,
      reveal_deadline_at: revealDeadline.toISOString(),
      modified_datetime_utc: now.toISOString(),
    })
    .eq("id", trimmed)
    .eq("phase", "pick");

  if (updateError) {
    if (updateError.code === "PGRST116") {
      return { ok: true, alreadyDone: true };
    }
    console.error("finalizePlayRoomRoundAction:", updateError.message);
    return { ok: false, message: updateError.message };
  }

  return { ok: true };
}