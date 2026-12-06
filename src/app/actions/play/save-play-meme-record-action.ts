"use server";

import { createClient } from "@/utils/supabase/server";

export type PlayMemeGameMode = "caption" | "pick" | "cah";

type SavePlayMemeRecordInput = {
  imageId: string;
  imageUrl?: string | null;
  captionText: string;
  contextText?: string | null;
  promptText?: string | null;
  gameMode: PlayMemeGameMode;
};

/**
 * Archives a Play-made meme (image + caption pairing) for research.
 * Does not publish to Top-100 / public caption feeds.
 */
export async function savePlayMemeRecordAction(
  input: SavePlayMemeRecordInput
): Promise<{ ok: boolean; id?: string; message?: string }> {
  const imageId = input.imageId?.trim() ?? "";
  const captionText = input.captionText?.trim().replace(/\s+/g, " ") ?? "";
  const gameMode = input.gameMode;

  if (
    !imageId ||
    imageId.startsWith("fallback") ||
    !captionText ||
    !["caption", "pick", "cah"].includes(gameMode)
  ) {
    return { ok: false, message: "Missing meme fields." };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || user.app_metadata?.provider === "anonymous") {
      return { ok: false, message: "Sign in to archive play memes." };
    }

    const { data, error } = await supabase
      .from("play_meme_records")
      .insert({
        profile_id: user.id,
        image_id: imageId,
        image_url: input.imageUrl?.trim() || null,
        caption_text: captionText.slice(0, 500),
        context_text: input.contextText?.trim().slice(0, 500) || null,
        prompt_text: input.promptText?.trim().slice(0, 500) || null,
        game_mode: gameMode,
        created_by_user_id: user.id,
        modified_by_user_id: user.id,
      })
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Could not save play meme record:", error.message);
      return { ok: false, message: error.message };
    }

    return { ok: true, id: data?.id };
  } catch (error) {
    console.error("savePlayMemeRecordAction failed:", error);
    return { ok: false, message: "Could not archive meme." };
  }
}
