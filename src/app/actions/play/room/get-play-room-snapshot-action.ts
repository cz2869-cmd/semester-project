"use server";

import type {
  PlayRoomMemberRow,
  PlayRoomPickRow,
  PlayRoomRow,
} from "@/lib/play/room-state";

import { requireSignedInPlayUser } from "./play-room-auth";

export type PlayRoomSnapshot = {
  room: PlayRoomRow;
  members: PlayRoomMemberRow[];
  picks: PlayRoomPickRow[];
};

export async function getPlayRoomSnapshotAction(
  roomId: string
): Promise<{ ok: true; snapshot: PlayRoomSnapshot } | { ok: false; message: string }> {
  const trimmed = roomId.trim();
  if (!trimmed) {
    return { ok: false, message: "Missing room." };
  }

  const { supabase, user } = await requireSignedInPlayUser();
  if (!user) {
    return { ok: false, message: "Sign in required." };
  }

  const { data: room, error: roomError } = await supabase
    .from("play_rooms")
    .select(
      "id, code, host_user_id, phase, prompt, meme_ids, round_ends_at, reveal_index, reveal_deadline_at, submissions, reveal_order"
    )
    .eq("id", trimmed)
    .maybeSingle();

  if (roomError || !room) {
    return { ok: false, message: "Room not found." };
  }

  const { data: members, error: membersError } = await supabase
    .from("play_room_members")
    .select("room_id, user_id, display_name")
    .eq("room_id", trimmed)
    .order("joined_datetime_utc", { ascending: true });

  if (membersError) {
    return { ok: false, message: membersError.message };
  }

  const { data: picks, error: picksError } = await supabase
    .from("play_room_picks")
    .select("room_id, user_id, image_id, image_url")
    .eq("room_id", trimmed);

  if (picksError) {
    return { ok: false, message: picksError.message };
  }

  return {
    ok: true,
    snapshot: {
      room: room as PlayRoomRow,
      members: (members ?? []) as PlayRoomMemberRow[],
      picks: (picks ?? []) as PlayRoomPickRow[],
    },
  };
}