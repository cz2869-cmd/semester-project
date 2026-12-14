import type { MemeJudgment } from "@/lib/meme-judge";

export type PlayRoomPhase =
  | "lobby"
  | "loading"
  | "pick"
  | "reveal"
  | "results";

export type PlayRoomStoredSubmission = {
  playerId: string;
  caption: string;
  imageUrl: string;
  imageId: string | null;
  score: number;
  judgment: MemeJudgment | null;
  hearted: boolean;
};

export type PlayRoomRow = {
  id: string;
  code: string;
  host_user_id: string;
  phase: PlayRoomPhase;
  prompt: string | null;
  meme_ids: string[];
  round_ends_at: string | null;
  reveal_index: number;
  reveal_deadline_at: string | null;
  submissions: PlayRoomStoredSubmission[] | null;
  reveal_order: string[] | null;
};

export type PlayRoomMemberRow = {
  room_id: string;
  user_id: string;
  display_name: string;
};

export type PlayRoomPickRow = {
  room_id: string;
  user_id: string;
  image_id: string;
  image_url: string;
};

export function avatarHueFromUserId(userId: string): number {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) % 360;
  }
  return Math.abs(hash) % 360;
}