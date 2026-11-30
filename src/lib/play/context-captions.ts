/**
 * Scene contexts bots invent, plus a local meme-caption writer that remixes a
 * short description into a punchline (not a "When …" wrapper around the same text).
 */

export const BOT_CONTEXTS = [
  // Campus / school
  "Butler all-nighter before finals",
  "Lerner lunch line at 12:05",
  "Millstein printer jam mid-essay",
  "John Jay brunch when they ran out of eggs",
  "NoCo study room booked for 'group project'",
  "Low Library steps after a midterm",
  "Barnard Quad between back-to-back classes",
  "Dodge gym at 11pm pretending it's self-care",
  "Carman elevator with too many people",
  "Avery studio critique day",
  "Opening the grade portal at 11:59pm",
  "Group project where only two people show up",

  // Relationships
  "Seeing your ex at the dining hall",
  "Texting 'hey' and watching them type for 20 minutes",
  "Defining the relationship on a park bench",
  "Third date when they bring up their ex",
  "Leaving on read after a soft launch",
  "Meeting the parents over FaceTime",

  // Friendships
  "Your friend group when plans fall through last minute",
  "Being the therapist friend again",
  "Roommate who 'forgot' it was their turn to clean",
  "That one friend who only texts when they need notes",
  "Reuniting after a semester apart",
  "Inside joke nobody else understands",

  // Mental health / vibe
  "Saying I'm fine with 47 tabs open",
  "Sunday scaries hitting at 4pm",
  "Doomscrolling instead of sleeping",
  "Therapy homework I said I'd do",
  "Overthinking a 3-word text",
  "Taking a mental health day and feeling guilty",
];

type SceneParts = {
  raw: string;
  hook: string;
  place: string | null;
  action: string | null;
};

type CaptionWriter = (parts: SceneParts, seed: number) => string;

const FILLER =
  /^(the|a|an|my|your|our|their|me|i|im|i'm|when|during|after|before|at|in|on|to|for|with|of)\s+/i;

function clip(text: string, max: number): string {
  const cleaned = text.trim().replace(/\s+/g, " ");
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function normalizeScene(context: string): string {
  return context
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/g, "");
}

/**
 * Pull meme-usable pieces out of a freeform scene so captions can remix
 * instead of reprinting the whole sentence.
 */
export function parseScene(context: string): SceneParts {
  const raw = normalizeScene(context);

  let place: string | null = null;
  const placeMatch = raw.match(
    /\b(?:at|in|on|from|across)\s+((?:the\s+)?[A-Za-z][\w\s'-]{1,40})$/i
  );
  if (placeMatch) {
    const candidate = placeMatch[1].trim();
    // Skip times / bare numbers ("at 4pm", "at 11:59pm").
    if (!/^\d/.test(candidate) && !/\d+\s*(am|pm)\b/i.test(candidate)) {
      place = candidate;
    }
  }

  let action: string | null = null;
  if (
    /^(seeing|texting|opening|meeting|being|taking|saying|leaving|overthinking|doomscrolling|defining|reuniting)\b/i.test(
      raw
    )
  ) {
    action = raw.split(/\s+/)[0]?.toLowerCase() ?? null;
  }

  // Hook = core phrase after stripping leading gerunds / filler, minus place.
  let hook = raw
    .replace(
      /^(seeing|texting|opening|meeting|being|taking|saying|leaving|overthinking|doomscrolling|defining|reuniting|watching)\s+/i,
      ""
    )
    .replace(FILLER, "")
    .replace(FILLER, "");

  // "hey and watching them type…" → keep the punchy front bit
  if (/\band\b/i.test(hook)) {
    const front = hook.split(/\band\b/i)[0]?.trim();
    if (front && front.length >= 2 && front.length <= 28) {
      hook = front.replace(/^['"]|['"]$/g, "");
    }
  }

  if (place && hook.toLowerCase().includes(place.toLowerCase())) {
    hook = hook
      .replace(
        new RegExp(
          `\\s*(?:at|in|on|from|across)\\s+${escapeRegExp(place)}\\s*$`,
          "i"
        ),
        ""
      )
      .trim();
  }

  // Keep a little possessive color: "your ex" > "ex"
  if (/^(ex|crush|roommate|parents)\b/i.test(hook)) {
    const owned = raw.match(
      /\b((?:my|your|our|their)\s+(?:ex|crush|roommate|parents))\b/i
    );
    if (owned) hook = owned[1];
  }

  if (!hook) {
    hook = raw;
  }

  // Tighten common long-tail patterns.
  const before = hook.split(/\bbefore\b/i)[0]?.trim();
  if (before && before.length >= 6 && before.length < hook.length) {
    hook = before;
  }
  const when = hook.split(/\bwhen\b/i)[0]?.trim();
  if (when && when.length >= 6 && when.length < hook.length) {
    hook = when;
  }
  hook = hook
    .replace(/\s+hitting(\s+at\s+\d.*)?$/i, "")
    .replace(/\s+again$/i, "")
    .trim();

  if (!hook) {
    hook = raw;
  }

  return { raw, hook: clip(hook, 48), place, action };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const RELATIONSHIP_WRITERS: CaptionWriter[] = [
  (p) =>
    p.place
      ? `me spotting ${p.hook} at ${p.place} and instantly aging 10 years`
      : `me clocking ${p.hook} like it's a side quest I didn't accept`,
  (p) =>
    p.place
      ? `${p.place}: exists\nme: locks eyes with ${p.hook}`
      : `the universe said "watch this" and queued ${p.hook}`,
  (p) => `trying to look busy while ${p.hook} ruins my whole day`,
  (p) => `soft launching my composure. hard launching ${p.hook}`,
  (p) => `main character walk interrupted by ${p.hook}`,
  (p) => `nobody:\n${p.hook}: showing up anyway`,
  (p) =>
    p.place
      ? `act natural challenge at ${p.place} (difficulty: ${p.hook})`
      : `emotional support airpods because of ${p.hook}`,
];

const FRIENDSHIP_WRITERS: CaptionWriter[] = [
  (p) => `friendship lore unlocked: ${p.hook}`,
  (p) => `the group chat after ${p.hook}`,
  (p) => `"we're fine"\nalso dealing with ${p.hook}`,
  (p) => `me vs the friend who always starts ${p.hook}`,
  (p) => `found family until ${p.hook} hits`,
  (p) => `telling myself it's chill. evidence: ${p.hook}`,
];

const SCHOOL_WRITERS: CaptionWriter[] = [
  (p) => `my gpa watching me choose ${p.hook}`,
  (p) => `sleep? cute.\ni'm booked for ${p.hook}`,
  (p) => `professor: any questions?\nme, mid-${p.hook}: …`,
  (p) => `roman empire? no. currently ${p.hook}`,
  (p) =>
    p.place
      ? `${p.place} at 2am knows too much about ${p.hook}`
      : `academia as a personality: ${p.hook}`,
  (p) => `normalized ${p.hook} and called it productivity`,
  (p) => `me romanticizing ${p.hook} like it's character development`,
  (p) => `the syllabus never prepared me for ${p.hook}`,
];

const MENTAL_WRITERS: CaptionWriter[] = [
  (p) => `brain at 2am casting ${p.hook} on loop`,
  (p) => `"i'm healing"\nalso: ${p.hook}`,
  (p) => `therapist: how did that feel?\nme: ${p.hook}`,
  (p) => `the spiral starter pack featuring ${p.hook}`,
  (p) => `gaslighting myself through ${p.hook}`,
  (p) => `unironically surviving on ${p.hook}`,
];

const TEXTING_WRITERS: CaptionWriter[] = [
  (p) => `drafted 12 replies. sent none. cause: ${p.hook}`,
  (p) => `notification sound = fight or flight\n(re: ${p.hook})`,
  (p) => `phone face-down. still living in ${p.hook}`,
  (p) => `delivered. seen. emotional damage.\nthemed: ${p.hook}`,
  (p) => `me refreshing like "${p.hook}" is an olympic sport`,
  (p) => `them: ${p.hook}\nme: writing a novel in notes app`,
];

const GENERIC_WRITERS: CaptionWriter[] = [
  (p) => `that face you make mid-${p.hook}`,
  (p) => `plot twist: it's just ${p.hook}`,
  (p) => `absolutely nobody:\nme, deep in ${p.hook}`,
  (p) => `currently buffering through ${p.hook}`,
  (p) => `side quest activated: ${p.hook}`,
  (p) => `how it feels when ${p.hook} chooses violence`,
  (p) => `expectations: peace\nreality: ${p.hook}`,
  (p) => `me narrating ${p.hook} like a nature documentary`,
  (p) => `this one's for anyone who's survived ${p.hook}`,
  (p) => `my last brain cell during ${p.hook}`,
  (p) =>
    p.place
      ? `${p.place} really said "behold ${p.hook}"`
      : `the vibe when ${p.hook} hits different`,
  (p) => `me explaining ${p.hook} like it's a normal Tuesday`,
];

const THEME_WRITERS: Array<{ test: RegExp; writers: CaptionWriter[] }> = [
  {
    test: /\b(ex|soft launch|situationship|dtr|defining the relationship|date|crush|left on read|parents)\b/i,
    writers: RELATIONSHIP_WRITERS,
  },
  {
    test: /\b(friend|roommate|group chat|inside joke|plans fall|therapist friend)\b/i,
    writers: FRIENDSHIP_WRITERS,
  },
  {
    test: /\b(finals?|midterm|butler|lerner|grade|essay|lecture|study|printer|group project|class|millstein|john jay|noco|carman|avery)\b/i,
    writers: SCHOOL_WRITERS,
  },
  {
    test: /\b(anxiety|overthink|doomscroll|therapy|mental health|i'?m fine|sunday scaries|tabs open|guilty)\b/i,
    writers: MENTAL_WRITERS,
  },
  {
    test: /\b(text|texts|texting|typing|read|facetime|phone)\b/i,
    writers: TEXTING_WRITERS,
  },
];

function hashSeed(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash + text.charCodeAt(i) * (i + 1)) % 1000003;
  }
  return hash;
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = items[i];
    items[i] = items[j];
    items[j] = temp;
  }
  return items;
}

/**
 * Turn a short scene description into a meme caption.
 * Remixes the player's words into a punchline instead of wrapping them.
 */
export function generateCaptionFromContext(context: string): string {
  const scene = normalizeScene(context);
  if (!scene) {
    return "when the vibe is unexplained and the meme still ate";
  }

  // Already caption-shaped — keep their punchline.
  if (/^(when |pov:|me |nobody|absolutely nobody)/i.test(scene)) {
    return scene.slice(0, 160);
  }

  const parts = parseScene(scene);
  const seed = hashSeed(scene);
  const theme = THEME_WRITERS.find((entry) => entry.test.test(scene));
  const writers = theme?.writers ?? GENERIC_WRITERS;
  const writer = writers[seed % writers.length];
  return writer(parts, seed).slice(0, 160);
}

export function generateBotContexts(botCount: number): string[] {
  const pool = shuffleInPlace([...BOT_CONTEXTS]);
  return pool.slice(0, Math.min(botCount, pool.length));
}

export function generateBotCaptionsFromContexts(
  contexts: string[]
): string[] {
  return contexts.map((context, index) => {
    const scene = normalizeScene(context);
    const parts = parseScene(scene);
    const seed = hashSeed(`${context}|${index}`);
    const theme = THEME_WRITERS.find((entry) => entry.test.test(scene));
    const writers = theme?.writers ?? GENERIC_WRITERS;
    const writer = writers[(seed + index) % writers.length];
    return writer(parts, seed + index).slice(0, 160);
  });
}
