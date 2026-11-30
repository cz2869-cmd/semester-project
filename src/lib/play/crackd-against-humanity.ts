/**
 * Crackd Against Humanity: AI deals a black-card prompt; players play a
 * white card from existing Crackd memes (image + caption from Top-100).
 */

import type { MemeJudgment } from "@/lib/meme-judge";

export type CrackdMemeCard = {
  captionId: string;
  imageId: string;
  imageUrl: string;
  content: string;
  likeCount: number;
};

export const CAH_HAND_SIZE = 8;

const CAH_PROMPTS = [
  "How you feel after a final:",
  "How I feel after midterms:",
  "My group project energy right now:",
  "When the group chat goes silent after I send a meme:",
  "Me explaining my major to relatives:",
  "How it feels opening the grade portal:",
  "My face when someone says 'quick question':",
  "Relationship status: emotionally buffering.",
  "Friendship check: who actually shows up.",
  "Mental health day vs guilt spiral:",
  "How I look answering 'how was your weekend?':",
  "Me after saying 'I'm almost done' for the third hour:",
  "The vibe when plans fall through last minute:",
  "What my sleep schedule looks like in week 10:",
  "Me pretending I understood the lecture:",
  "How I feel seeing my ex in the dining hall:",
  "Therapist: and how did that make you feel?",
  "My bank account after a 'casual' night out:",
  "When they leave me on read:",
  "Me as the therapist friend. again.",
  "Sunday scaries loading…",
  "How finals week has me looking:",
  "POV: the professor makes eye contact.",
  "My reaction to 'this will be on the exam':",
  "Campus Wi-Fi vs my last nerve:",
  "How I show up to the 8am:",
  "Me romanticizing chaos:",
  "When the roommate 'forgets' their chores:",
  "The face of someone who drafted 12 texts and sent none:",
  "How it feels doomscrolling instead of sleeping:",
  "Me after defining the relationship:",
];

export function generateCrackdPrompt(
  previous?: string,
  random: () => number = Math.random
): string {
  if (CAH_PROMPTS.length === 0) {
    return "How you feel after a final:";
  }

  const roll = Math.min(Math.max(random(), 0), 0.999999);
  let index = Math.floor(roll * CAH_PROMPTS.length);

  if (previous && CAH_PROMPTS.length > 1 && CAH_PROMPTS[index] === previous) {
    const step =
      1 +
      Math.floor(
        Math.min(Math.max(random(), 0), 0.999999) * (CAH_PROMPTS.length - 1)
      );
    index = (index + step) % CAH_PROMPTS.length;
  }

  return CAH_PROMPTS[index];
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s']/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2)
  );
}

/**
 * Score how well an existing Crackd meme (its caption) fits the black-card prompt.
 */
export function judgeCrackdMemeFit(
  prompt: string,
  memeCaption: string
): MemeJudgment {
  const promptTokens = tokenize(prompt);
  const captionTokens = tokenize(memeCaption);
  if (promptTokens.size === 0 || captionTokens.size === 0) {
    return {
      verdict: "miss",
      comment:
        "yeah no. that white card did not speak to the prompt. 2/10 try again!!",
    };
  }

  let overlap = 0;
  for (const token of promptTokens) {
    if (captionTokens.has(token)) overlap += 1;
  }

  const vibeWords = [
    "feel",
    "feeling",
    "face",
    "energy",
    "vibe",
    "look",
    "reaction",
    "mood",
    "chaos",
    "fine",
    "tired",
    "sleep",
    "final",
    "midterm",
    "exam",
    "text",
    "ex",
    "friend",
  ];
  const promptVibe = vibeWords.some((word) => promptTokens.has(word));
  const captionVibe = vibeWords.some((word) => captionTokens.has(word));
  const ratio = overlap / promptTokens.size;
  const seed = `${prompt}|${memeCaption}`;

  if (ratio >= 0.28 || (promptVibe && captionVibe && overlap >= 1)) {
    return {
      verdict: "good",
      comment: pick(seed, [
        `WOW!! 9/10 that Crackd meme understood the assignment. white card ATE!!`,
        `HELLO?? 8/10 prompt and meme are holding hands. iconic!!`,
        `WAIT. 9/10 the Top-100 card slapped. judge is screaming!!`,
      ]),
    };
  }

  if (ratio >= 0.12 || overlap >= 1 || (promptVibe && captionTokens.size >= 4)) {
    return {
      verdict: "close",
      comment: pick(seed, [
        `okay wait. 6/10 adjacent energy. almost a perfect white card!!`,
        `hmm. 5/10 the meme is funny but only kinda answers the prompt!!`,
        `HELLO?? 7/10 spicy pick. rooms divided!!`,
      ]),
    };
  }

  return {
    verdict: "miss",
    comment: pick(seed, [
      `yeah no. 3/10 that meme wandered in from another party!!`,
      `hmm. 2/10 prompt said one thing, white card said absolute chaos!!`,
      `okay. 4/10 bold. wrong. still kinda funny!!`,
    ]),
  };
}

function pick(seed: string, lines: string[]): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash + seed.charCodeAt(i) * (i + 1)) % 1000003;
  }
  return lines[hash % lines.length];
}
