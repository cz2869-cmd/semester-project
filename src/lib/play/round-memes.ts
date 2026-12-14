import { fetchCommonUseImagesAction } from "@/app/actions/images";

const MEMES_PER_ROUND = 24;

export type RoundMeme = { id: string; url: string };

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy;
}

/** Loads a shuffled page of common-use memes for a pick round. */
export async function loadRoundMemesForServer(): Promise<RoundMeme[]> {
  const firstPage = await fetchCommonUseImagesAction(
    undefined,
    "",
    1,
    MEMES_PER_ROUND
  );
  const pageCount = Math.max(
    1,
    Math.ceil(firstPage.totalCount / MEMES_PER_ROUND)
  );
  const page =
    pageCount === 1 ? 1 : 1 + Math.floor(Math.random() * pageCount);
  let round = firstPage;
  if (page !== 1) {
    try {
      round = await fetchCommonUseImagesAction(
        undefined,
        "",
        page,
        MEMES_PER_ROUND
      );
    } catch (error) {
      console.error("Failed to load a later meme page:", error);
    }
  }

  return shuffle(
    round.images
      .filter((image): image is RoundMeme => Boolean(image.id && image.url))
      .map((image) => ({ id: image.id, url: image.url }))
  );
}