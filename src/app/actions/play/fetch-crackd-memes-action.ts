"use server";

import { fetchPopularCaptionsAction } from "@/app/actions/captions/fetch-popular-captions-action";
import type { CrackdMemeCard } from "@/lib/play/crackd-against-humanity";

/**
 * Loads real Crackd memes (caption + image) from past month / past year
 * Top-100 pools for Crackd Against Humanity hands.
 */
export async function fetchCrackdMemesAction(
  handSize = 8
): Promise<CrackdMemeCard[]> {
  const size = Math.max(4, Math.min(handSize, 16));

  const [pastMonth, pastYear] = await Promise.all([
    fetchPopularCaptionsAction(100, "past30").catch((error) => {
      console.error("CAH past-month fetch failed:", error);
      return [];
    }),
    fetchPopularCaptionsAction(100, "year").catch((error) => {
      console.error("CAH past-year fetch failed:", error);
      return [];
    }),
  ]);

  const byId = new Map<string, CrackdMemeCard>();
  for (const row of [...pastMonth, ...pastYear]) {
    if (!row.id || !row.image_url || !row.content?.trim()) continue;
    if (byId.has(row.id)) continue;
    byId.set(row.id, {
      captionId: row.id,
      imageId: row.image_id,
      imageUrl: row.image_url,
      content: row.content.trim(),
      likeCount: row.like_count,
    });
  }

  const pool = [...byId.values()];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = pool[i];
    pool[i] = pool[j];
    pool[j] = temp;
  }

  return pool.slice(0, Math.min(size, pool.length));
}
