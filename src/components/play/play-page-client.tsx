"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Bot,
  Dices,
  Heart,
  ImageIcon,
  Loader2,
  MessageSquareQuote,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";

import { judgeMemePickAction } from "@/app/actions/game/judge-meme-pick-action";
import { rateMemeRoastAction } from "@/app/actions/game/rate-meme-roast-action";
import { fetchCommonUseImagesAction } from "@/app/actions/images";
import { fetchCrackdMemesAction } from "@/app/actions/play/fetch-crackd-memes-action";
import { fetchPlayImageAction } from "@/app/actions/play/fetch-play-image-action";
import { saveImageContextAction } from "@/app/actions/play/save-image-context-action";
import { savePlayMemeRecordAction } from "@/app/actions/play/save-play-meme-record-action";
import { Button } from "@/components/ui/button";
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

const ROUND_MS = ROUND_SECONDS * 1000;
const REVEAL_SECONDS = 15;
const REVEAL_MS = REVEAL_SECONDS * 1000;
const HUMAN_ID = "you";
const MEMES_PER_ROUND = 24;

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

type Props = { displayName: string };

export function PlayPageClient({ displayName }: Props) {
  const { toast } = useToast();
  const [phase, setPhase] = useState<PlayPhase>("lobby");
  const [gameMode, setGameMode] = useState<GameMode>("caption");
  const [roundKind, setRoundKind] = useState<RoundKind>("caption");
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

  useEffect(() => {
    contextDraftRef.current = contextDraft;
  }, [contextDraft]);

  useEffect(() => {
    selectedMemeRef.current = selectedMeme;
  }, [selectedMeme]);

  useEffect(() => {
    selectedCahMemeRef.current = selectedCahMeme;
  }, [selectedCahMeme]);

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
    if (gameMode === "cah") {
      void startCrackdAgainstHumanity();
      return;
    }
    if (gameMode === "pick") {
      void startPickMatch();
      return;
    }
    void startCaptionMatch();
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

  return (
    <div className="w-full max-w-3xl mx-auto pb-16">
      {phase === "lobby" && (
          <section className="flex flex-col gap-8">
            <header className="text-center space-y-3 pt-4">
              <p className="text-sm uppercase tracking-[0.2em] text-primary">
                Play
              </p>
              <h1
                className="text-3xl sm:text-4xl font-bold
                           font-[family-name:var(--font-poppins)]"
              >
                Choose a game mode
              </h1>
              <p className="text-muted-foreground max-w-md mx-auto">
                Pick the activity you want — scene captions, prompt matches, or
                Crackd Against Humanity.
              </p>
            </header>

            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="text-sm uppercase tracking-[0.18em] text-muted-foreground">
                  Vs bots
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <ModeCard
                    title="Set the Scene"
                    description={
                      "Describe a scene (campus, relationships, vibes). AI turns it " +
                      "into a caption for the image. Face 4 bots."
                    }
                    icon={<MessageSquareQuote className="w-7 h-7" />}
                    onClick={() => void startCaptionMatch()}
                    cta="Start captioning"
                  />
                  <ModeCard
                    title="Match the Prompt"
                    description={
                      "AI deals a caption-style prompt. Pick which blank image fits " +
                      "best. Face 4 bots."
                    }
                    icon={<ImageIcon className="w-7 h-7" />}
                    onClick={() => void startPickMatch()}
                    cta="Start matching"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-sm uppercase tracking-[0.18em] text-muted-foreground">
                  Card games
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <ModeCard
                    title="Crackd Against Humanity"
                    description={
                      "Black card prompt like “How you feel after a final:” — then play " +
                      "a white card from real Crackd memes (image + caption from past " +
                      "month / past year). Face 4 bots."
                    }
                    icon={<Dices className="w-7 h-7" />}
                    onClick={() => void startCrackdAgainstHumanity()}
                    cta="Deal a prompt"
                  />
                  <ModeCard
                    title="Party"
                    description="Play with other signed-up users in a live party."
                    icon={<Users className="w-7 h-7" />}
                    disabled
                    badge="Coming soon"
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {phase === "loading" && (
          <section className="flex flex-col items-center justify-center gap-4 py-24">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
            <p className="text-muted-foreground">
              {humanLockedRef.current && roundKind === "caption"
                ? "Turning your context into a caption…"
                : "Dealing a fresh round…"}
            </p>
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
          <section key={`reveal-${revealIndex}`} className="flex flex-col gap-6">
            <div
              className="flex items-center justify-between text-sm
                         text-muted-foreground"
            >
              <span>
                Meme {revealIndex + 1} of {revealOrder.length}
              </span>
              <span className="flex items-center gap-3">
                <span>
                  {roundKind === "caption"
                    ? "Context → caption"
                    : roundKind === "cah"
                      ? "Crackd Against Humanity"
                      : "Prompt match"}
                </span>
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
              imageUrl={currentReveal.imageUrl}
              caption={
                roundKind === "pick" ? prompt : currentReveal.caption
              }
              context={
                roundKind === "caption"
                  ? currentReveal.context
                  : undefined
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
              <div className="border border-primary/40 bg-primary/5 p-4 space-y-3">
                <div
                  className="flex items-center gap-2 text-primary text-sm
                             font-medium"
                >
                  <Sparkles className="w-4 h-4" />
                  AI judge roast
                </div>
                {judging || !currentReveal.judgment ? (
                  <p className="text-sm text-muted-foreground">
                    The judge is writing a roast…
                  </p>
                ) : (
                  <p className="text-sm leading-relaxed">
                    {currentReveal.judgment.comment}
                  </p>
                )}
                {currentReveal.judgment && !judging ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      How was this roast?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ROAST_REACTIONS.map((option) => (
                        <Button
                          key={option.id}
                          type="button"
                          size="sm"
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
                    {roastReaction ? (
                      <p className="text-xs text-muted-foreground">
                        So Funny {roastCounts.so_funny} · Boring{" "}
                        {roastCounts.boring} · Offended{" "}
                        {roastCounts.offended}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <p className="text-sm text-muted-foreground">
                  Leave a heart if you laughed
                </p>
                <Button
                  type="button"
                  size="lg"
                  variant={currentReveal.hearted ? "default" : "outline"}
                  className="gap-2"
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

            <div className="flex justify-end">
              <Button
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

            <PodiumBoard podium={podium} playerById={playerById} />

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
              <Button onClick={playAgain}>
                {gameMode === "cah"
                  ? "Play Crackd Against Humanity again"
                  : gameMode === "pick"
                    ? "Match another prompt"
                    : "Set another scene"}
              </Button>
              <Button variant="outline" onClick={() => setPhase("lobby")}>
                Back to modes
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
      <BotStatusRow botsReady={botsReady} activityLabel="Setting the scene" />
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

function PickRound({
  prompt,
  memes,
  selected,
  onSelect,
  secondsLeft,
  timerUrgent,
  botsReady,
  onLock,
}: {
  prompt: string;
  memes: Meme[];
  selected: Meme | null;
  onSelect: (meme: Meme) => void;
  secondsLeft: number;
  timerUrgent: boolean;
  botsReady: Record<string, boolean>;
  onLock: () => void;
}) {
  const progress = (secondsLeft / ROUND_SECONDS) * 100;
  return (
    <section className="flex flex-col gap-6">
      <div className="sticky top-0 z-20 border-b border-border bg-background/95 py-4 backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <p
            className="min-w-0 flex-1 font-[family-name:var(--font-poppins)]
                       text-xl sm:text-2xl font-bold"
          >
            {prompt}
          </p>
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
      </div>

      <BotStatusRow botsReady={botsReady} />

      <div className="grid grid-cols-2 gap-3 pb-16 sm:grid-cols-3">
        {memes.map((meme) => (
          <button
            key={meme.id}
            type="button"
            aria-pressed={selected?.id === meme.id}
            onClick={() => onSelect(meme)}
            className={cn(
              "relative aspect-[4/3] overflow-hidden border-2 bg-muted",
              "text-left transition-transform",
              selected?.id === meme.id
                ? "border-primary scale-[1.02]"
                : "border-border hover:border-primary/60"
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={meme.url}
              alt="Meme choice"
              className="h-full w-full object-contain p-2"
            />
            <span
              className={cn(
                "absolute bottom-2 right-2 px-2 py-0.5 text-[11px] font-medium",
                selected?.id === meme.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-background/90 text-foreground"
              )}
            >
              {selected?.id === meme.id ? "Picked" : "Pick"}
            </span>
          </button>
        ))}
      </div>

      <div className="sticky bottom-3 z-20 flex justify-end">
        <Button onClick={onLock} disabled={!selected} size="lg">
          Lock it in
        </Button>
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

      <BotStatusRow botsReady={botsReady} activityLabel="Picking a meme" />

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

function BotStatusRow({
  botsReady,
  activityLabel = "Typing",
}: {
  botsReady: Record<string, boolean>;
  activityLabel?: string;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {BOT_PLAYERS.map((bot) => (
        <div
          key={bot.id}
          className={cn(
            "flex items-center gap-2 border px-2 py-2 text-xs",
            botsReady[bot.id]
              ? "border-primary/60 bg-primary/5"
              : "border-foreground/10"
          )}
        >
          <PlayerAvatar player={bot} size="sm" />
          <div className="min-w-0">
            <div className="truncate font-medium">{bot.name}</div>
            <div className="text-muted-foreground">
              {botsReady[bot.id] ? "Locked in" : `${activityLabel}…`}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ModeCard({
  title,
  description,
  icon,
  onClick,
  cta,
  disabled,
  badge,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  onClick?: () => void;
  cta?: string;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "text-left border p-5 space-y-4 transition-colors",
        disabled
          ? "opacity-60 cursor-not-allowed border-foreground/10"
          : "border-foreground/15 hover:border-primary hover:bg-primary/5"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="text-primary">{icon}</div>
        {badge && (
          <span
            className="text-[10px] uppercase tracking-wider text-muted-foreground
                       border border-foreground/15 px-2 py-0.5"
          >
            {badge}
          </span>
        )}
      </div>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {cta && !disabled && (
        <span className="inline-block text-sm font-medium text-primary">
          {cta} →
        </span>
      )}
    </button>
  );
}

function MemeCard({
  imageUrl,
  caption,
  context,
  promptLabel,
  player,
  highlight,
  showPromptLabel,
}: {
  imageUrl: string;
  caption: string;
  context?: string;
  promptLabel?: string;
  player: PlayPlayer;
  highlight?: boolean;
  showPromptLabel?: boolean;
}) {
  return (
    <div
      className={cn(
        "border overflow-hidden",
        highlight ? "border-primary" : "border-foreground/10"
      )}
    >
      {promptLabel && !showPromptLabel ? (
        <div className="border-b border-foreground bg-foreground px-4 py-3
                        text-background">
          <p className="text-[10px] uppercase tracking-[0.18em] opacity-70 mb-1">
            Black card
          </p>
          <p className="text-sm font-medium leading-snug">{promptLabel}</p>
        </div>
      ) : null}
      <div
        className="relative w-full aspect-[4/3] bg-muted/30 flex items-center
                   justify-center"
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt="Meme"
            className="max-w-full max-h-full object-contain"
          />
        ) : (
          <p className="text-sm text-muted-foreground">No meme locked in</p>
        )}
      </div>
      <div className="p-4 space-y-3 border-t border-foreground/10">
        <div className="flex items-center gap-2">
          <PlayerAvatar player={player} size="sm" />
          <span className="text-sm font-medium">
            {player.name}
            {!player.isBot ? " (you)" : ""}
          </span>
        </div>
        {context ? (
          <p className="text-xs text-muted-foreground text-center">
            Context: {context}
          </p>
        ) : null}
        <p className="text-lg sm:text-xl font-medium leading-snug text-center">
          {showPromptLabel ? (
            <span className="block text-xs uppercase tracking-wide
                             text-muted-foreground mb-2">
              Prompt
            </span>
          ) : promptLabel ? (
            <span className="block text-xs uppercase tracking-wide
                             text-muted-foreground mb-2">
              White card
            </span>
          ) : null}
          {caption || "(blank stare)"}
        </p>
      </div>
    </div>
  );
}

function PodiumBoard({
  podium,
  playerById,
}: {
  podium: Submission[];
  playerById: Record<string, PlayPlayer>;
}) {
  const first = podium[0];
  const second = podium[1];
  const third = podium[2];
  const slots = [
    { place: 2, entry: second, height: "h-24", label: "2nd" },
    { place: 1, entry: first, height: "h-36", label: "1st" },
    { place: 3, entry: third, height: "h-16", label: "3rd" },
  ];

  return (
    <div className="flex items-end justify-center gap-3 sm:gap-6 px-2">
      {slots.map(({ place, entry, height, label }) => {
        const player = entry ? playerById[entry.playerId] : undefined;
        return (
          <div
            key={place}
            className="flex w-28 sm:w-36 flex-col items-center gap-2"
          >
            <div className="text-center min-h-[3rem]">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                {label}
              </p>
              <p className="text-sm font-semibold truncate max-w-full">
                {player?.name ?? "—"}
                {entry?.playerId === HUMAN_ID ? " (you)" : ""}
              </p>
              <p className="text-xs tabular-nums text-muted-foreground">
                {entry ? `${entry.score}/10` : ""}
              </p>
            </div>
            <div
              className={cn(
                "w-full border border-foreground/15 flex items-end justify-center pb-3",
                height,
                place === 1
                  ? "bg-primary/20 border-primary"
                  : "bg-muted/40"
              )}
            >
              <span
                className={cn(
                  "font-[family-name:var(--font-poppins)] font-bold",
                  place === 1 ? "text-3xl text-primary" : "text-2xl"
                )}
              >
                {place}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PlayerAvatar({
  player,
  size = "md",
}: {
  player?: PlayPlayer;
  size?: "sm" | "md";
}) {
  if (!player) return null;
  const dim = size === "sm" ? "w-7 h-7 text-[10px]" : "w-9 h-9 text-xs";
  return (
    <div
      className={cn(
        "shrink-0 flex items-center justify-center font-bold text-black",
        dim
      )}
      style={{ backgroundColor: `hsl(${player.avatarHue} 90% 55%)` }}
      aria-hidden
    >
      {player.name.slice(0, 2).toUpperCase()}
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
