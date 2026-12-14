"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Heart,
  Loader2,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import Link from "next/link";

import { judgeMemePickAction } from "@/app/actions/game/judge-meme-pick-action";
import { rateMemeRoastAction } from "@/app/actions/game/rate-meme-roast-action";
import { fetchCommonUseImagesAction } from "@/app/actions/images";
import { fetchCrackdMemesAction } from "@/app/actions/play/fetch-crackd-memes-action";
import { fetchPlayImageAction } from "@/app/actions/play/fetch-play-image-action";
import { saveImageContextAction } from "@/app/actions/play/save-image-context-action";
import {
  createPlayRoomAction,
  joinPlayRoomAction,
} from "@/app/actions/play/room";
import { savePlayMemeRecordAction } from "@/app/actions/play/save-play-meme-record-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { BOT_PLAYERS, botFinishDelaysMs } from "@/lib/play/bots";
import {
  generateBotCaptionsFromContexts,
  generateBotContexts,
  generateCaptionFromContext,
} from "@/lib/play/context-captions";
import {
  CAH_HAND_SIZE,
  generateCrackdPrompt,
  judgeCrackdMemeFit,
  type CrackdMemeCard,
} from "@/lib/play/crackd-against-humanity";
import type { PlayPlayer, PlayRoundImage } from "@/lib/play/types";
import {
  judgeCaption,
  scoreFromVerdict,
} from "@/lib/meme-caption-judge";
import type { MemeJudgment } from "@/lib/meme-judge";
import { generateMemePrompt, ROUND_SECONDS } from "@/lib/meme-prompts";
import {
  emptyRoastCounts,
  ROAST_REACTIONS,
  type RoastRatingCounts,
  type RoastReaction,
} from "@/lib/meme-roast-ratings";
import { cn } from "@/lib/utils";

import { PlayMultiplayerRoom } from "@/components/play/play-multiplayer-room";
import {
  MemeCard,
  PickRound,
  PlayerAvatar,
  PlayerStatusRow,
  PodiumBoard,
} from "@/components/play/play-shared-ui";

const ROUND_MS = ROUND_SECONDS * 1000;
const REVEAL_SECONDS = 20;
const REVEAL_MS = REVEAL_SECONDS * 1000;
const HUMAN_ID = "you";
const MEMES_PER_ROUND = 24;

function scrollPlayToTop() {
  if (typeof window === "undefined") return;
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

type RoundKind = "caption" | "pick" | "cah";
/** Lobby game the player chose — no more random mix. */
type GameMode = "caption" | "pick" | "cah";
type PlayPhase =
  | "lobby"
  | "loading"
  | "caption"
  | "pick"
  | "cah"
  | "reveal"
  | "results";

type Meme = { id: string; url: string };

type Submission = {
  playerId: string;
  caption: string;
  context?: string;
  imageUrl: string;
  imageId: string | null;
  captionId?: string;
  score: number;
  judgment: MemeJudgment | null;
  hearted: boolean;
};

type Props = {
  displayName: string;
  userId: string | null;
  isSignedIn: boolean;
};

export function PlayPageClient({
  displayName,
  userId,
  isSignedIn,
}: Props) {
  const { toast } = useToast();
  const [phase, setPhase] = useState<PlayPhase>("lobby");
  const [gameMode, setGameMode] = useState<GameMode>("pick");
  const [roundKind, setRoundKind] = useState<RoundKind>("pick");
  const [image, setImage] = useState<PlayRoundImage | null>(null);
  const [prompt, setPrompt] = useState("");
  const [pickMemes, setPickMemes] = useState<Meme[]>([]);
  const [selectedMeme, setSelectedMeme] = useState<Meme | null>(null);
  const [cahHand, setCahHand] = useState<CrackdMemeCard[]>([]);
  const [selectedCahMeme, setSelectedCahMeme] =
    useState<CrackdMemeCard | null>(null);
  const [contextDraft, setContextDraft] = useState("");
  const [timeLeftMs, setTimeLeftMs] = useState(ROUND_MS);
  const [botsReady, setBotsReady] = useState<Record<string, boolean>>({});
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [revealOrder, setRevealOrder] = useState<Submission[]>([]);
  const [revealIndex, setRevealIndex] = useState(0);
  const [judging, setJudging] = useState(false);
  const [roastReaction, setRoastReaction] = useState<RoastReaction | null>(
    null
  );
  const [roastCounts, setRoastCounts] =
    useState<RoastRatingCounts>(emptyRoastCounts());
  const [ratingId, setRatingId] = useState<string | null>(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [revealTimeLeftMs, setRevealTimeLeftMs] = useState(REVEAL_MS);

  const contextDraftRef = useRef("");
  const selectedMemeRef = useRef<Meme | null>(null);
  const selectedCahMemeRef = useRef<CrackdMemeCard | null>(null);
  const humanLockedRef = useRef(false);
  const botContextsRef = useRef<string[]>([]);
  const botCaptionsRef = useRef<string[]>([]);
  const botPicksRef = useRef<Meme[]>([]);
  const botCahPicksRef = useRef<CrackdMemeCard[]>([]);
  const roundStartedAt = useRef<number | null>(null);
  const revealAdvanceRef = useRef<(force?: boolean) => void>(() => {});
  const [entryMode, setEntryMode] = useState<"menu" | "bots" | "party">("menu");
  const [partyRoomId, setPartyRoomId] = useState<string | null>(null);
  const [joinCodeDraft, setJoinCodeDraft] = useState("");
  const [partyBusy, setPartyBusy] = useState(false);

  useEffect(() => {
    contextDraftRef.current = contextDraft;
  }, [contextDraft]);

  useEffect(() => {
    selectedMemeRef.current = selectedMeme;
  }, [selectedMeme]);

  useEffect(() => {
    selectedCahMemeRef.current = selectedCahMeme;
  }, [selectedCahMeme]);

  useEffect(() => {
    if (phase !== "reveal" && phase !== "results" && phase !== "loading") {
      return;
    }
    scrollPlayToTop();
    const raf = requestAnimationFrame(scrollPlayToTop);
    const t = window.setTimeout(scrollPlayToTop, 0);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [phase, revealIndex]);

  const humanPlayer: PlayPlayer = useMemo(
    () => ({
      id: HUMAN_ID,
      name: displayName || "You",
      isBot: false,
      avatarHue: 48,
    }),
    [displayName]
  );

  const players = useMemo(
    () => [humanPlayer, ...BOT_PLAYERS],
    [humanPlayer]
  );

  const playerById = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  // Stable-length deps — HMR/changing dep array size crashes React and
  // leaves Play without click handlers (blank / unresponsive lobby).
  const activeRoundKey = `${phase}|${image?.id ?? ""}|${prompt}|${cahHand
    .map((card) => card.captionId)
    .join(",")}`;

  useEffect(() => {
    if (phase !== "caption" && phase !== "pick" && phase !== "cah") return;

    roundStartedAt.current = Date.now();
    humanLockedRef.current = false;
    setTimeLeftMs(ROUND_MS);
    setBotsReady({});

    const delays = botFinishDelaysMs(BOT_PLAYERS.length, ROUND_MS);
    const botTimers = BOT_PLAYERS.map((bot, index) =>
      window.setTimeout(() => {
        setBotsReady((prev) => ({ ...prev, [bot.id]: true }));
      }, delays[index])
    );

    const tick = window.setInterval(() => {
      const started = roundStartedAt.current ?? Date.now();
      const remaining = Math.max(0, ROUND_MS - (Date.now() - started));
      setTimeLeftMs(remaining);
      if (remaining <= 0) window.clearInterval(tick);
    }, 100);

    const endTimer = window.setTimeout(() => {
      void finishRound();
    }, ROUND_MS);

    return () => {
      botTimers.forEach((id) => window.clearTimeout(id));
      window.clearInterval(tick);
      window.clearTimeout(endTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoundKey]);

  useEffect(() => {
    if (phase !== "reveal") return;
    const current = revealOrder[revealIndex];
    if (!current || current.playerId !== HUMAN_ID) return;
    if (current.judgment) return;

    let cancelled = false;
    setJudging(true);

    const run = async () => {
      let judgment: MemeJudgment;
      if (roundKind === "caption") {
        judgment = judgeCaption(current.caption);
      } else if (roundKind === "cah") {
        judgment = judgeCrackdMemeFit(prompt, current.caption);
      } else if (current.imageId) {
        judgment = await judgeMemePickAction(current.imageId, prompt);
      } else {
        judgment = {
          verdict: "miss",
          comment: "The judge could not read this meme.",
        };
      }

      if (cancelled) return;
      const score = scoreFromVerdict(
        judgment.verdict,
        `${current.playerId}|${current.caption}|${current.imageId}`
      );
      setRevealOrder((prev) =>
        prev.map((item, index) =>
          index === revealIndex ? { ...item, judgment, score } : item
        )
      );
      setSubmissions((prev) =>
        prev.map((item) =>
          item.playerId === current.playerId
            ? { ...item, judgment, score }
            : item
        )
      );
      setJudging(false);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [phase, revealIndex, revealOrder, roundKind, prompt]);

  function resetMatchState() {
    setContextDraft("");
    setSelectedMeme(null);
    setSelectedCahMeme(null);
    setCahHand([]);
    setSubmissions([]);
    setRevealOrder([]);
    setRevealIndex(0);
    setRoastReaction(null);
    setRoastCounts(emptyRoastCounts());
    setRatingId(null);
    setImage(null);
    setPrompt("");
    setPickMemes([]);
    botCahPicksRef.current = [];
  }

  async function beginPickRound(nextPrompt: string) {
    const memes = await loadRoundMemes();
    if (memes.length < 5) {
      throw new Error(
        "Not enough memes in the library yet. Restore course images."
      );
    }
    botPicksRef.current = BOT_PLAYERS.map(
      (_, index) => memes[(index * 3 + 1) % memes.length]
    );
    setRoundKind("pick");
    setPrompt(nextPrompt);
    setPickMemes(memes);
    setPhase("pick");
  }

  async function startCaptionMatch() {
    setGameMode("caption");
    setPhase("loading");
    resetMatchState();
    setRoundKind("caption");

    try {
      const nextImage = await fetchPlayImageAction();
      const botContexts = generateBotContexts(BOT_PLAYERS.length);
      botContextsRef.current = botContexts;
      botCaptionsRef.current = generateBotCaptionsFromContexts(botContexts);
      setImage(nextImage);
      setPhase("caption");
    } catch (error) {
      console.error(error);
      toast({
        title: "Couldn’t start the round",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
      setPhase("lobby");
    }
  }

  async function startPickMatch() {
    setEntryMode("bots");
    setGameMode("pick");
    setPhase("loading");
    resetMatchState();

    try {
      await beginPickRound(generateMemePrompt());
    } catch (error) {
      console.error(error);
      toast({
        title: "Couldn’t start the round",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
      setPhase("lobby");
      setEntryMode("menu");
    }
  }

  async function startCrackdAgainstHumanity() {
    setGameMode("cah");
    setPhase("loading");
    const previousPrompt = prompt;
    resetMatchState();

    try {
      const hand = await fetchCrackdMemesAction(CAH_HAND_SIZE);
      if (hand.length < 5) {
        throw new Error(
          "Not enough Crackd memes yet. Check past month / past year Top-100."
        );
      }
      botCahPicksRef.current = BOT_PLAYERS.map(
        (_, index) => hand[(index * 2 + 1) % hand.length]
      );
      setRoundKind("cah");
      setPrompt(generateCrackdPrompt(previousPrompt || undefined));
      setCahHand(hand);
      setPhase("cah");
    } catch (error) {
      console.error(error);
      toast({
        title: "Couldn’t start the round",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
      setPhase("lobby");
    }
  }

  function playAgain() {
    void startPickMatch();
  }

  async function createPartyRoom() {
    if (!isSignedIn || !userId) return;
    setPartyBusy(true);
    try {
      const result = await createPlayRoomAction(displayName);
      if (!result.ok) {
        toast({
          title: "Could not create room",
          description: result.message,
          variant: "destructive",
        });
        return;
      }
      setPartyRoomId(result.roomId);
      setEntryMode("party");
    } finally {
      setPartyBusy(false);
    }
  }

  async function joinPartyRoom() {
    if (!isSignedIn || !userId) return;
    setPartyBusy(true);
    try {
      const result = await joinPlayRoomAction(joinCodeDraft, displayName);
      if (!result.ok) {
        toast({
          title: "Could not join room",
          description: result.message,
          variant: "destructive",
        });
        return;
      }
      setPartyRoomId(result.roomId);
      setEntryMode("party");
    } finally {
      setPartyBusy(false);
    }
  }

  async function archiveHumanMeme(submission: Submission) {
    if (!submission.imageId || submission.playerId !== HUMAN_ID) return;
    if (!submission.caption.trim()) return;

    const saved = await savePlayMemeRecordAction({
      imageId: submission.imageId,
      imageUrl: submission.imageUrl,
      captionText: submission.caption,
      contextText: roundKind === "caption" ? submission.context : null,
      promptText:
        roundKind === "pick" || roundKind === "cah" ? prompt : null,
      gameMode: roundKind,
    });
    if (!saved.ok) {
      console.warn("Could not archive play meme:", saved.message);
    }
  }

  async function finishRound() {
    if (humanLockedRef.current) return;
    humanLockedRef.current = true;

    let built: Submission[] = [];

    if (roundKind === "caption" && image) {
      const humanContext = contextDraftRef.current.trim();
      const imageId = image.id.startsWith("fallback") ? null : image.id;

      setPhase("loading");

      if (imageId && humanContext) {
        const saved = await saveImageContextAction(imageId, humanContext);
        if (!saved.ok) {
          console.warn("Could not persist school context:", saved.message);
        }
      }

      const humanCaption = generateCaptionFromContext(humanContext);

      const humanJudgment = judgeCaption(humanCaption);
      built = [
        {
          playerId: HUMAN_ID,
          caption: humanCaption || "(blank stare)",
          context: humanContext || undefined,
          imageUrl: image.url,
          imageId,
          score: scoreFromVerdict(humanJudgment.verdict, humanCaption),
          judgment: humanJudgment,
          hearted: false,
        },
        ...BOT_PLAYERS.map((bot, index) => {
          const context = botContextsRef.current[index] ?? "";
          const caption =
            botCaptionsRef.current[index] ??
            generateCaptionFromContext(context);
          const judgment = judgeCaption(caption);
          return {
            playerId: bot.id,
            caption,
            context,
            imageUrl: image.url,
            imageId,
            score: scoreFromVerdict(judgment.verdict, `${bot.id}|${caption}`),
            judgment,
            hearted: false,
          };
        }),
      ];
    } else if (roundKind === "cah") {
      const humanPick = selectedCahMemeRef.current;
      const toSubmission = (
        playerId: string,
        pick: CrackdMemeCard | null | undefined
      ): Submission => {
        const caption = pick?.content?.trim() || "(blank stare)";
        const judgment = pick
          ? judgeCrackdMemeFit(prompt, caption)
          : {
              verdict: "miss" as const,
              comment: "No white card played. the judge is unimpressed!!",
            };
        return {
          playerId,
          caption,
          context: prompt,
          imageUrl: pick?.imageUrl ?? "",
          imageId: pick?.imageId ?? null,
          captionId: pick?.captionId,
          score: scoreFromVerdict(
            judgment.verdict,
            `${playerId}|${pick?.captionId ?? "none"}`
          ),
          judgment,
          hearted: false,
        };
      };

      built = [
        toSubmission(HUMAN_ID, humanPick),
        ...BOT_PLAYERS.map((bot, index) =>
          toSubmission(bot.id, botCahPicksRef.current[index])
        ),
      ];
    } else {
      const humanPick = selectedMemeRef.current;
      const humanBase: Submission = {
        playerId: HUMAN_ID,
        caption: prompt,
        imageUrl: humanPick?.url ?? "",
        imageId: humanPick?.id ?? null,
        score: humanPick ? 5 : 1,
        judgment: null,
        hearted: false,
      };
      built = [
        humanBase,
        ...BOT_PLAYERS.map((bot, index) => {
          const pick = botPicksRef.current[index];
          return {
            playerId: bot.id,
            caption: prompt,
            imageUrl: pick?.url ?? "",
            imageId: pick?.id ?? null,
            score: 4 + ((index * 2) % 5),
            judgment: null,
            hearted: false,
          };
        }),
      ];

      // Score bot picks with the real judge when possible
      const judged = await Promise.all(
        built.map(async (item) => {
          if (!item.imageId) return item;
          try {
            const judgment = await judgeMemePickAction(item.imageId, prompt);
            return {
              ...item,
              judgment,
              score: scoreFromVerdict(
                judgment.verdict,
                `${item.playerId}|${item.imageId}`
              ),
            };
          } catch {
            return item;
          }
        })
      );
      built = judged;
    }

    const humanSubmission = built.find((item) => item.playerId === HUMAN_ID);
    if (humanSubmission) {
      void archiveHumanMeme(humanSubmission);
    }

    setSubmissions(built);
    setRevealOrder(shuffle(built));
    setRevealIndex(0);
    setRatingId(crypto.randomUUID());
    setRoastReaction(null);
    setBotsReady(Object.fromEntries(BOT_PLAYERS.map((b) => [b.id, true])));
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    scrollPlayToTop();
    setPhase("reveal");
  }

  async function rateRoast(reaction: RoastReaction) {
    const current = revealOrder[revealIndex];
    if (!current || current.playerId !== HUMAN_ID || !ratingId || ratingBusy) {
      return;
    }
    setRatingBusy(true);
    setRoastReaction(reaction);
    try {
      if (current.imageId && current.judgment) {
        const result = await rateMemeRoastAction({
          clientRatingId: ratingId,
          imageId: current.imageId,
          prompt:
            roundKind === "pick" || roundKind === "cah"
              ? prompt
              : current.caption,
          reaction,
        });
        if (result.ok) setRoastCounts(result.counts);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setRatingBusy(false);
    }
  }

  function toggleBotHeart() {
    const current = revealOrder[revealIndex];
    if (!current || current.playerId === HUMAN_ID) return;

    const nextHearted = !current.hearted;
    setRevealOrder((prev) =>
      prev.map((item, index) =>
        index === revealIndex ? { ...item, hearted: nextHearted } : item
      )
    );
    setSubmissions((prev) =>
      prev.map((item) =>
        item.playerId === current.playerId
          ? { ...item, hearted: nextHearted }
          : item
      )
    );
  }

  function goNextReveal(force = false) {
    const current = revealOrder[revealIndex];
    if (!current) return;
    if (!force && current.playerId === HUMAN_ID) {
      if (judging || !current.judgment) return;
      if (!roastReaction) return;
    }
    if (revealIndex >= revealOrder.length - 1) {
      scrollPlayToTop();
      setPhase("results");
      return;
    }
    setRevealIndex((i) => i + 1);
    setRoastReaction(null);
  }

  revealAdvanceRef.current = goNextReveal;

  useEffect(() => {
    if (phase !== "reveal") return;

    const startedAt = Date.now();
    setRevealTimeLeftMs(REVEAL_MS);

    const tick = window.setInterval(() => {
      const remaining = Math.max(0, REVEAL_MS - (Date.now() - startedAt));
      setRevealTimeLeftMs(remaining);
      if (remaining <= 0) {
        window.clearInterval(tick);
        revealAdvanceRef.current(true);
      }
    }, 100);

    return () => window.clearInterval(tick);
  }, [phase, revealIndex]);

  const secondsLeft = Math.ceil(timeLeftMs / 1000);
  const timerUrgent = secondsLeft <= 5;
  const revealSecondsLeft = Math.ceil(revealTimeLeftMs / 1000);
  const currentReveal = revealOrder[revealIndex];
  const currentPlayer = currentReveal
    ? playerById[currentReveal.playerId]
    : null;
  const podium = [...submissions]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (entryMode === "party" && partyRoomId && userId) {
    return (
      <PlayMultiplayerRoom
        roomId={partyRoomId}
        userId={userId}
        displayName={displayName}
        onLeave={() => {
          setPartyRoomId(null);
          setEntryMode("menu");
          setJoinCodeDraft("");
        }}
      />
    );
  }

  return (
    <div
      className={cn(
        "w-full max-w-3xl mx-auto",
        phase === "reveal" ? "pb-2" : "pb-16"
      )}
    >
      {phase === "lobby" && entryMode === "menu" && (
          <section className="flex flex-col items-center gap-8 py-12 text-center">
            <header className="space-y-3 max-w-md">
              <p className="text-sm uppercase tracking-[0.2em] text-primary">
                Match the Prompt
              </p>
              <h1
                className="text-3xl sm:text-4xl font-bold
                           font-[family-name:var(--font-poppins)]"
              >
                Pick the meme that fits
              </h1>
              <p className="text-muted-foreground">
                AI deals a caption-style prompt. Choose the blank image that
                matches best.
              </p>
            </header>

            <div className="grid w-full max-w-md gap-4 text-left">
              <div className="border p-5 space-y-3">
                <div className="flex items-center gap-2 font-semibold">
                  <Bot className="w-5 h-5 text-primary" aria-hidden />
                  Play against bots
                </div>
                <p className="text-sm text-muted-foreground">
                  Solo practice — you and four bots, no sign-in required.
                </p>
                <Button className="w-full" onClick={() => void startPickMatch()}>
                  Play against bots
                </Button>
              </div>

              <div className="border p-5 space-y-3">
                <div className="flex items-center gap-2 font-semibold">
                  <Users className="w-5 h-5 text-primary" aria-hidden />
                  Multiplayer
                </div>
                <p className="text-sm text-muted-foreground">
                  Create a room (you can wait alone) or join with a code. Round
                  starts when at least two signed-in players are in the room.
                </p>
                {!isSignedIn ? (
                  <Button variant="secondary" className="w-full" asChild>
                    <Link href="/login?next=/play">Sign in to play together</Link>
                  </Button>
                ) : (
                  <div className="flex flex-col gap-3">
                    <Button
                      className="w-full"
                      disabled={partyBusy}
                      onClick={() => void createPartyRoom()}
                    >
                      {partyBusy ? "Creating…" : "Create room"}
                    </Button>
                    <div className="flex gap-2">
                      <Input
                        placeholder="Room code"
                        value={joinCodeDraft}
                        onChange={(e) => setJoinCodeDraft(e.target.value)}
                        className="uppercase tracking-widest"
                        maxLength={8}
                      />
                      <Button
                        variant="outline"
                        disabled={partyBusy || !joinCodeDraft.trim()}
                        onClick={() => void joinPartyRoom()}
                      >
                        Join
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <Button variant="outline" asChild>
              <Link href="/">Back home</Link>
            </Button>
          </section>
        )}

        {phase === "loading" && (
          <section className="flex flex-col items-center justify-center gap-4 py-24">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
            <p className="text-muted-foreground">Dealing a fresh round…</p>
          </section>
        )}

        {phase === "caption" && image && (
          <ContextRound
            imageUrl={image.url}
            contextDraft={contextDraft}
            setContextDraft={setContextDraft}
            secondsLeft={secondsLeft}
            timerUrgent={timerUrgent}
            botsReady={botsReady}
            onLock={() => void finishRound()}
          />
        )}

        {phase === "pick" && (
          <PickRound
            prompt={prompt}
            memes={pickMemes}
            selected={selectedMeme}
            onSelect={setSelectedMeme}
            secondsLeft={secondsLeft}
            timerUrgent={timerUrgent}
            botsReady={botsReady}
            statusPlayers={players}
            onLock={() => void finishRound()}
          />
        )}

        {phase === "cah" && (
          <CahRound
            prompt={prompt}
            hand={cahHand}
            selected={selectedCahMeme}
            onSelect={setSelectedCahMeme}
            secondsLeft={secondsLeft}
            timerUrgent={timerUrgent}
            botsReady={botsReady}
            onLock={() => void finishRound()}
          />
        )}

        {phase === "reveal" && currentReveal && currentPlayer && (
          <section
            className="flex h-[calc(100dvh-8.5rem)] max-h-[calc(100dvh-8.5rem)]
                       flex-col gap-1.5 max-w-sm mx-auto w-full overflow-hidden"
          >
            <div
              className="flex shrink-0 items-center justify-between text-xs
                         text-muted-foreground"
            >
              <span>
                Meme {revealIndex + 1} of {revealOrder.length}
              </span>
              <span className="flex items-center gap-3">
                <span>Prompt match</span>
                <span
                  className={cn(
                    "font-mono tabular-nums",
                    revealSecondsLeft <= 5
                      ? "text-destructive"
                      : "text-foreground"
                  )}
                >
                  {revealSecondsLeft}s
                </span>
              </span>
            </div>

            <MemeCard
              compactReveal
              currentUserId={HUMAN_ID}
              imageUrl={currentReveal.imageUrl}
              caption={roundKind === "pick" ? prompt : currentReveal.caption}
              context={
                roundKind === "caption" ? currentReveal.context : undefined
              }
              promptLabel={
                roundKind === "cah"
                  ? prompt
                  : roundKind === "pick"
                    ? "Prompt"
                    : undefined
              }
              player={currentPlayer}
              highlight={currentPlayer.id === HUMAN_ID}
              showPromptLabel={roundKind === "pick"}
            />

            {currentPlayer.id === HUMAN_ID ? (
              <div
                className="shrink-0 h-[5.25rem] overflow-hidden flex flex-col
                           justify-center"
              >
                <div
                  className="border border-primary/40 bg-primary/5 p-2 space-y-1.5
                             h-full overflow-hidden"
                >
                  <div
                    className="flex items-center gap-1.5 text-primary text-xs
                               font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    AI judge roast
                  </div>
                  {judging || !currentReveal.judgment ? (
                    <p className="text-xs text-muted-foreground">
                      The judge is writing a roast…
                    </p>
                  ) : (
                    <p className="text-xs leading-snug line-clamp-2">
                      {currentReveal.judgment.comment}
                    </p>
                  )}
                  {currentReveal.judgment && !judging ? (
                    <div className="flex flex-wrap gap-1">
                      {ROAST_REACTIONS.map((option) => (
                        <Button
                          key={option.id}
                          type="button"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          variant={
                            roastReaction === option.id
                              ? "default"
                              : "outline"
                          }
                          disabled={ratingBusy}
                          onClick={() => void rateRoast(option.id)}
                        >
                          {option.label}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div
              className="flex shrink-0 items-end justify-between gap-2
                         border-t border-foreground/10 pt-2 pb-0 mt-auto"
            >
              {currentPlayer.id === HUMAN_ID ? (
                <div className="min-w-[6.5rem]" aria-hidden />
              ) : (
                <div className="flex min-w-[6.5rem] flex-col items-start gap-1">
                  <p
                    className="text-[11px] leading-snug text-muted-foreground
                               max-w-[10.5rem]"
                  >
                    Tap heart if this one made you laugh.
                  </p>
                  <Button
                    type="button"
                    size="default"
                    variant={currentReveal.hearted ? "default" : "outline"}
                    className="gap-1.5 w-full"
                    onClick={toggleBotHeart}
                    aria-pressed={currentReveal.hearted}
                    aria-label={
                      currentReveal.hearted ? "Unheart meme" : "Heart meme"
                    }
                  >
                    <Heart
                      className={cn(
                        "w-5 h-5",
                        currentReveal.hearted && "fill-current"
                      )}
                    />
                    {currentReveal.hearted ? "Hearted" : "Heart"}
                  </Button>
                </div>
              )}
              <Button
                className="min-w-[7.5rem] shrink-0"
                size="default"
                onClick={() => goNextReveal(false)}
                disabled={
                  currentPlayer.id === HUMAN_ID &&
                  (judging || !currentReveal.judgment || !roastReaction)
                }
              >
                {revealIndex >= revealOrder.length - 1
                  ? "See podium"
                  : "Next meme"}
              </Button>
            </div>
          </section>
        )}

        {phase === "results" && (
          <section className="flex flex-col gap-8">
            <header className="text-center space-y-2">
              <h2
                className="text-2xl sm:text-3xl font-bold
                           font-[family-name:var(--font-poppins)]"
              >
                Podium
              </h2>
              <p className="text-muted-foreground">
                Ranked by the AI judge
                {roundKind === "caption"
                  ? " on captions"
                  : roundKind === "cah"
                    ? " on white-card meme fits"
                    : " on prompt matches"}
                .
              </p>
            </header>

            <PodiumBoard
              podium={podium}
              playerById={playerById}
              currentUserId={HUMAN_ID}
            />

            <ul className="space-y-3">
              {[...submissions]
                .sort((a, b) => b.score - a.score)
                .map((submission, index) => {
                  const player = playerById[submission.playerId];
                  return (
                    <li
                      key={submission.playerId}
                      className={cn(
                        "flex items-start gap-3 border p-3",
                        submission.playerId === HUMAN_ID &&
                          "border-primary/50 bg-primary/5"
                      )}
                    >
                      <span
                        className="w-8 shrink-0 text-sm font-bold
                                   text-muted-foreground"
                      >
                        #{index + 1}
                      </span>
                      <PlayerAvatar player={player} />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="font-medium truncate">
                            {player?.name}
                            {submission.playerId === HUMAN_ID
                              ? " (you)"
                              : ""}
                          </span>
                          <span className="flex items-center gap-2 text-sm">
                            {submission.playerId !== HUMAN_ID &&
                            submission.hearted ? (
                              <Heart
                                className="w-4 h-4 text-primary fill-current"
                                aria-label="Hearted"
                              />
                            ) : null}
                            <span className="tabular-nums">
                              {submission.score}/10
                            </span>
                          </span>
                        </div>
                        {roundKind === "caption" || roundKind === "cah" ? (
                          <p className="text-sm text-muted-foreground">
                            {submission.caption}
                          </p>
                        ) : null}
                        {submission.judgment &&
                        submission.playerId === HUMAN_ID ? (
                          <p className="text-xs text-primary">
                            {submission.judgment.comment}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
            </ul>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={playAgain}>Match another prompt</Button>
              <Button variant="outline" asChild>
                <Link href="/">Back home</Link>
              </Button>
            </div>
          </section>
        )}
    </div>
  );
}

function ContextRound({
  imageUrl,
  contextDraft,
  setContextDraft,
  secondsLeft,
  timerUrgent,
  botsReady,
  onLock,
}: {
  imageUrl: string;
  contextDraft: string;
  setContextDraft: (value: string) => void;
  secondsLeft: number;
  timerUrgent: boolean;
  botsReady: Record<string, boolean>;
  onLock: () => void;
}) {
  return (
    <section className="flex flex-col gap-6">
      <RoundHeader
        label="Set the scene"
        secondsLeft={secondsLeft}
        timerUrgent={timerUrgent}
      />
      <div
        className="relative w-full aspect-[4/3] bg-muted/30 border
                   border-foreground/10 overflow-hidden flex items-center
                   justify-center"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt="Round meme image"
          className="max-w-full max-h-full object-contain"
        />
      </div>
      <PlayerStatusRow
        players={BOT_PLAYERS}
        ready={botsReady}
        activityLabel="Setting the scene"
      />
      <div className="space-y-3">
        <label className="text-sm font-medium" htmlFor="play-context">
          Scene context
        </label>
        <p className="text-sm text-muted-foreground">
          Campus, relationships, friendships, mental health — whatever fits.
          We remix it into a meme punchline and save it with the image.
        </p>
        <Textarea
          id="play-context"
          value={contextDraft}
          onChange={(e) => setContextDraft(e.target.value)}
          placeholder="e.g. Seeing your ex at the dining hall"
          maxLength={180}
          className="min-h-[110px] text-base"
          autoFocus
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {contextDraft.length}/180
          </span>
          <Button onClick={onLock} disabled={!contextDraft.trim()}>
            Generate caption
          </Button>
        </div>
      </div>
    </section>
  );
}

function CahRound({
  prompt,
  hand,
  selected,
  onSelect,
  secondsLeft,
  timerUrgent,
  botsReady,
  onLock,
}: {
  prompt: string;
  hand: CrackdMemeCard[];
  selected: CrackdMemeCard | null;
  onSelect: (meme: CrackdMemeCard) => void;
  secondsLeft: number;
  timerUrgent: boolean;
  botsReady: Record<string, boolean>;
  onLock: () => void;
}) {
  const progress = (secondsLeft / ROUND_SECONDS) * 100;
  return (
    <section className="flex flex-col gap-6">
      <div className="sticky top-0 z-20 border-b border-border bg-background/95 py-4 backdrop-blur">
        <p className="mb-2 text-xs uppercase tracking-[0.18em] text-primary">
          Crackd Against Humanity
        </p>
        <div className="flex items-start justify-between gap-4">
          <div
            className="min-w-0 flex-1 border border-foreground bg-foreground
                       text-background p-4"
          >
            <p className="text-[10px] uppercase tracking-[0.2em] opacity-70 mb-2">
              Black card
            </p>
            <p
              className="font-[family-name:var(--font-poppins)] text-xl
                         sm:text-2xl font-bold leading-snug"
            >
              {prompt}
            </p>
          </div>
          <p
            className={cn(
              "w-14 shrink-0 text-right font-mono text-3xl tabular-nums",
              timerUrgent ? "text-destructive" : "text-foreground"
            )}
          >
            {secondsLeft}s
          </p>
        </div>
        <div className="mt-3 h-2 overflow-hidden bg-muted">
          <div
            className={cn(
              "h-full transition-[width] duration-200",
              timerUrgent ? "bg-destructive" : "bg-primary"
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Play a white card — real Crackd memes from past month / past year.
        </p>
      </div>

      <PlayerStatusRow
        players={BOT_PLAYERS}
        ready={botsReady}
        activityLabel="Picking a meme"
      />

      <div className="grid grid-cols-1 gap-4 pb-16 sm:grid-cols-2">
        {hand.map((meme) => {
          const isSelected = selected?.captionId === meme.captionId;
          return (
            <button
              key={meme.captionId}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(meme)}
              className={cn(
                "flex flex-col overflow-hidden border-2 bg-background text-left",
                "transition-transform",
                isSelected
                  ? "border-primary scale-[1.01]"
                  : "border-border hover:border-primary/60"
              )}
            >
              <div className="border-b border-foreground/10 px-3 py-3 space-y-1">
                <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  White card · {meme.likeCount} likes
                </p>
                <p className="text-sm font-medium leading-snug line-clamp-3">
                  {meme.content}
                </p>
              </div>
              <div className="relative aspect-[4/3] bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={meme.imageUrl}
                  alt=""
                  className="h-full w-full object-contain p-2"
                />
                <span
                  className={cn(
                    "absolute bottom-2 right-2 px-2 py-0.5 text-[11px] font-medium",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : "bg-background/90 text-foreground"
                  )}
                >
                  {isSelected ? "Played" : "Play"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="sticky bottom-3 z-20 flex justify-end">
        <Button onClick={onLock} disabled={!selected} size="lg">
          Play white card
        </Button>
      </div>
    </section>
  );
}

function RoundHeader({
  label,
  secondsLeft,
  timerUrgent,
}: {
  label: string;
  secondsLeft: number;
  timerUrgent: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Bot className="w-4 h-4" />
        <span>{label} · Vs 4 bots</span>
      </div>
      <div
        className={cn(
          "flex items-center gap-2 px-3 py-1.5 border font-mono text-lg",
          timerUrgent
            ? "border-destructive text-destructive"
            : "border-primary text-primary"
        )}
      >
        <Timer className="w-4 h-4" />
        <span>{secondsLeft}s</span>
      </div>
    </div>
  );
}

async function loadRoundMemes(): Promise<Meme[]> {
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
      .filter((image): image is Meme => Boolean(image.id && image.url))
      .map((image) => ({ id: image.id, url: image.url }))
  );
}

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
