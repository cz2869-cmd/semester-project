"use server";

import { createClient } from "@/utils/supabase/server";

const MAX_CONTEXT_LEN = 180;

/**
 * Saves a short school/scene context onto an image so caption generation
 * (and later school-context work) can use it.
 */
export async function saveImageContextAction(
  imageId: string,
  context: string
): Promise<{ ok: boolean; message?: string }> {
  const cleaned = context.trim().replace(/\s+/g, " ").slice(0, MAX_CONTEXT_LEN);
  if (!imageId || imageId.startsWith("fallback") || !cleaned) {
    return { ok: false, message: "Missing image or context." };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || user.app_metadata?.provider === "anonymous") {
      return { ok: false, message: "Sign in to save school context." };
    }

    const { data: image, error: loadError } = await supabase
      .from("images")
      .select("id, additional_context")
      .eq("id", imageId)
      .maybeSingle();

    if (loadError || !image) {
      return {
        ok: false,
        message: loadError?.message ?? "Image not found.",
      };
    }

    const existing = image.additional_context?.trim() ?? "";
    // Append unique contexts; keep recent school flavor without exploding length.
    const existingLines = existing
      .split(/\n+/)
      .map((line: string) => line.trim())
      .filter(Boolean);
    const nextContext = existingLines.includes(cleaned)
      ? existing
      : [...existingLines, cleaned].join("\n").slice(0, 1000);

    const { error: updateError } = await supabase
      .from("images")
      .update({
        additional_context: nextContext,
        modified_by_user_id: user.id,
      })
      .eq("id", imageId);

    if (updateError) {
      console.error("Could not save image context:", updateError.message);
      return { ok: false, message: updateError.message };
    }

    return { ok: true };
  } catch (error) {
    console.error("saveImageContextAction failed:", error);
    return { ok: false, message: "Could not save context." };
  }
}
