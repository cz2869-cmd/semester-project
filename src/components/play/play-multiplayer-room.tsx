"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Heart, Loader2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { rateMemeRoastAction } from "@/app/actions/game/rate-meme-roast-action";
import {
  advancePlayRoomRevealAction,
  fetchPlayMemesByIdsAction,
  finalizePlayRoomRoundAction,
  getPlayRoomSnapshotAction,
  leavePlayRoomAction,
  resetPlayRoomLobbyAction,
  startPlayRoomRoundAction,
  submitPlayRoomPickAction,
} from "@/app/actions/play/room";
import type { PlayRoomSnapshot } from "@/app/actions/play/room/get-play-room-snapshot-action";
import {
  MemeCard,
  PickRound,
  PlayerAvatar,
  PodiumBoard,
} from "@/components/play/play-shared-ui";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { REVEAL_SECONDS } from "@/lib/play/multiplayer-constants";
import { avatarHueFromUserId } from "@/lib/play/room-state";
import type { PlayPlayer } from "@/lib/play/types";
import { ROUND_SECONDS } from "@/lib/meme-prompts";
import {
  emptyRoastCounts,
  ROAST_REACTIONS,
  type RoastRatingCounts,
  type RoastReaction,
} from "@/lib/meme-roast-ratings";
import { createClient } from "@/utils/supabase/client";
import { cn } from "@/lib/utils";

type Meme = { id: string; url: string };

type Submission = {
  playerId: string;
  caption: string;
  imageUrl: string;
  imageId: string | null;
  score: number;
  judgment: { verdict: string; comment: string } | null;
  hearted: boolean;
};

type Props = {
  roomId: string;
  userId: string;
  displayName: string;
  onLeave: () => void;
};

function scrollPlayToTop() {
  if (typeof window === "undefined") return;
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
}

export function PlayMultiplayerRoom({
  roomId,
  userId,
  displayName,
  onLeave,
}: Props) {
  const { toast } = useToast();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<PlayRoomSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickMemes, setPickMemes] = useState<Meme[]>([]);
  const [selectedMeme, setSelectedMeme] = useState<Meme | null>(null);
  const [timeLeftMs, setTimeLeftMs] = useState(ROUND_SECONDS * 1000);
  const [revealTimeLeftMs, setRevealTimeLeftMs] = useState(
    REVEAL_SECONDS * 1000
  );
  const [localSubmissions, setLocalSubmissions] = useState<Submission[]>([]);
  const [revealOrder, setRevealOrder] = useState<Submission[]>([]);
  const [revealIndex, setRevealIndex] = useState(0);
  const [roastReaction, setRoastReaction] = useState<RoastReaction | null>(
    null
  );
  const [roastCounts, setRoastCounts] =
    useState<RoastRatingCounts>(emptyRoastCounts());
  const [ratingId, setRatingId] = useState<string | null>(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const lockedRef = useRef(false);
  const finalizeAttemptRef = useRef(false);
  const leavingRef = useRef(false);

  async function handleLeave() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const result = await leavePlayRoomAction(roomId);
    if (!result.ok) {
      leavingRef.current = false;
      toast({
        title: "Could not leave room",
        description: result.message,
        variant: "destructive",
      });
      return;
    }
    onLeave();
  }

  async function handleLeaveToHome() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const result = await leavePlayRoomAction(roomId);
    if (!result.ok) {
      leavingRef.current = false;
      toast({
        title: "Could not leave room",
        description: result.message,
        variant: "destructive",
      });
      return;
    }
    onLeave();
    router.push("/");
  }

  const applySnapshot = useCallback((next: PlayRoomSnapshot) => {
    setSnapshot(next);
    setLoadError(null);
  }, []);

  const refreshSnapshot = useCallback(async () => {
    const result = await getPlayRoomSnapshotAction(roomId);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    applySnapshot(result.snapshot);
  }, [applySnapshot, roomId]);

  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`play-room:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "play_rooms",
          filter: `id=eq.${roomId}`,
        },
        () => {
          void refreshSnapshot();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "play_room_members",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          void refreshSnapshot();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "play_room_picks",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          void refreshSnapshot();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomId, refreshSnapshot]);

  const room = snapshot?.room;
  const members = snapshot?.members ?? [];
  const picks = snapshot?.picks ?? [];

  const players: PlayPlayer[] = useMemo(
    () =>
      members.map((member) => ({
        id: member.user_id,
        name:
          member.user_id === userId
            ? displayName || member.display_name
            : member.display_name,
        isBot: false,
        avatarHue: avatarHueFromUserId(member.user_id),
      })),
    [members, userId, displayName]
  );

  const playerById = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const playersReady = useMemo(() => {
    const ready: Record<string, boolean> = {};
    for (const member of members) {
      ready[member.user_id] = picks.some((p) => p.user_id === member.user_id);
    }
    return ready;
  }, [members, picks]);

  const isHost = room?.host_user_id === userId;
  const prompt = room?.prompt ?? "";

  useEffect(() => {
    if (!room || room.phase !== "pick" || !room.meme_ids?.length) return;
    let cancelled = false;
    void fetchPlayMemesByIdsAction(room.meme_ids).then((memes) => {
      if (!cancelled) setPickMemes(memes);
    });
    return () => {
      cancelled = true;
    };
  }, [room?.phase, room?.meme_ids, room?.id]);

  useEffect(() => {
    if (room?.phase === "pick") {
      lockedRef.current = false;
      finalizeAttemptRef.current = false;
      setSelectedMeme(null);
    }
  }, [room?.phase, room?.prompt]);

  useEffect(() => {
    if (room?.phase !== "pick" || !room.round_ends_at) return;

    const tick = window.setInterval(() => {
      const remaining = Math.max(
        0,
        new Date(room.round_ends_at!).getTime() - Date.now()
      );
      setTimeLeftMs(remaining);
    }, 100);

    return () => window.clearInterval(tick);
  }, [room?.phase, room?.round_ends_at]);

  useEffect(() => {
    if (room?.phase !== "pick" || !room.round_ends_at) return;
    const remaining = Math.max(
      0,
      new Date(room.round_ends_at).getTime() - Date.now()
    );
    if (remaining > 0) return;
    if (finalizeAttemptRef.current) return;
    finalizeAttemptRef.current = true;
    void finalizePlayRoomRoundAction(roomId);
  }, [room?.phase, room?.round_ends_at, roomId, picks.length, members.length]);

  useEffect(() => {
    if (room?.phase !== "pick") return;
    const allLocked =
      members.length > 0 &&
      members.every((m) => picks.some((p) => p.user_id === m.user_id));
    if (!allLocked) return;
    if (finalizeAttemptRef.current) return;
    finalizeAttemptRef.current = true;
    void finalizePlayRoomRoundAction(roomId);
  }, [room?.phase, members, picks, roomId]);

  useEffect(() => {
    if (!room || room.phase !== "reveal" && room.phase !== "results") return;
  const stored = (room.submissions ?? []) as Submission[];
    const orderIds = (room.reveal_order ?? []) as string[];
    const byPlayer = Object.fromEntries(stored.map((s) => [s.playerId, s]));
    const ordered = orderIds
      .map((id) => byPlayer[id])
      .filter((s): s is Submission => Boolean(s));
    setLocalSubmissions(stored);
    setRevealOrder(ordered.length ? ordered : stored);
    setRevealIndex(room.reveal_index ?? 0);
    if (room.phase === "reveal" && ratingId === null) {
      setRatingId(crypto.randomUUID());
    }
  }, [
    room?.phase,
    room?.submissions,
    room?.reveal_order,
    room?.reveal_index,
    ratingId,
  ]);

  useEffect(() => {
    if (room?.phase !== "reveal" || !room.reveal_deadline_at) return;

    const tick = window.setInterval(() => {
      const remaining = Math.max(
        0,
        new Date(room.reveal_deadline_at!).getTime() - Date.now()
      );
      setRevealTimeLeftMs(remaining);
      if (remaining <= 0) {
        void advancePlayRoomRevealAction(roomId);
      }
    }, 200);

    return () => window.clearInterval(tick);
  }, [room?.phase, room?.reveal_deadline_at, room?.reveal_index, roomId]);

  useEffect(() => {
    if (room?.phase === "reveal" || room?.phase === "results") {
      scrollPlayToTop();
    }
  }, [room?.phase, revealIndex]);

  async function lockPick() {
    if (!selectedMeme || lockedRef.current || room?.phase !== "pick") return;
    lockedRef.current = true;
    const result = await submitPlayRoomPickAction({
      roomId,
      imageId: selectedMeme.id,
      imageUrl: selectedMeme.url,
    });
    if (!result.ok) {
      lockedRef.current = false;
      toast({
        title: "Could not lock in",
        description: result.message,
        variant: "destructive",
      });
    }
  }

  async function startRound() {
    setBusy(true);
    try {
      const result = await startPlayRoomRoundAction(roomId);
      if (!result.ok) {
        toast({
          title: "Could not start",
          description: result.message,
          variant: "destructive",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function playAgainInRoom() {
    setBusy(true);
    try {
      const result = await resetPlayRoomLobbyAction(roomId);
      if (!result.ok) {
        toast({
          title: "Could not reset room",
          description: result.message,
          variant: "destructive",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function rateRoast(reaction: RoastReaction) {
    const current = revealOrder[revealIndex];
    if (
      !current ||
      current.playerId !== userId ||
      !ratingId ||
      ratingBusy
    ) {
      return;
    }
    setRatingBusy(true);
    setRoastReaction(reaction);
    try {
      if (current.imageId && current.judgment) {
        const result = await rateMemeRoastAction({
          clientRatingId: ratingId,
          imageId: current.imageId,
          prompt,
          reaction,
        });
        if (result.ok) setRoastCounts(result.counts);
      }
    } finally {
      setRatingBusy(false);
    }
  }

  function toggleHeart() {
    const current = revealOrder[revealIndex];
    if (!current || current.playerId === userId) return;
    const nextHearted = !current.hearted;
    setRevealOrder((prev) =>
      prev.map((item, index) =>
        index === revealIndex ? { ...item, hearted: nextHearted } : item
      )
    );
    setLocalSubmissions((prev) =>
      prev.map((item) =>
        item.playerId === current.playerId
          ? { ...item, hearted: nextHearted }
          : item
      )
    );
  }

  if (loadError && !snapshot) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <p className="text-destructive">{loadError}</p>
        <Button variant="outline" onClick={() => void handleLeave()}>
          Back to play menu
        </Button>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex flex-col items-center gap-4 py-24">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground">Joining room…</p>
      </div>
    );
  }

  const secondsLeft = Math.ceil(timeLeftMs / 1000);
  const timerUrgent = secondsLeft <= 5;
  const revealSecondsLeft = Math.ceil(revealTimeLeftMs / 1000);
  const currentReveal = revealOrder[revealIndex];
  const currentPlayer = currentReveal
    ? playerById[currentReveal.playerId]
    : null;
  const podium = [...localSubmissions]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      toast({ title: "Room code copied" });
    } catch {
      toast({
        title: "Copy failed",
        description: room.code,
      });
    }
  };

  return (
    <div
      className={cn(
        "w-full max-w-3xl mx-auto pb-16",
        room.phase === "reveal" ? "pb-2" : "pb-16"
      )}
    >
      {room.phase === "lobby" && (
        <section className="flex flex-col gap-6 py-8">
          <header className="text-center space-y-2">
            <p className="text-sm uppercase tracking-[0.2em] text-primary">
              Multiplayer room
            </p>
            <h1
              className="text-2xl font-bold
                         font-[family-name:var(--font-poppins)]"
            >
              Waiting for players
            </h1>
            <div className="flex items-center justify-center gap-2">
              <span className="font-mono text-2xl tracking-[0.25em]">
                {room.code}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => void copyCode()}
                aria-label="Copy room code"
              >
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {players.length === 1
                ? "You’re in the room alone for now — share the code so someone can join from Play → Multiplayer."
                : "Share the code so more friends can join from Play → Multiplayer."}
            </p>
          </header>

          <ul className="border divide-y max-w-md mx-auto w-full">
            {players.map((player) => (
              <li
                key={player.id}
                className="flex items-center gap-3 px-4 py-3 text-sm"
              >
                <PlayerAvatar player={player} size="sm" />
                <span className="font-medium flex-1 truncate">
                  {player.name}
                  {player.id === userId ? " (you)" : ""}
                </span>
                {player.id === room.host_user_id ? (
                  <span className="text-xs text-muted-foreground">Host</span>
                ) : null}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-3 justify-center max-w-md mx-auto w-full">
            {isHost && members.length < 2 ? (
              <p className="text-sm text-muted-foreground text-center">
                Start round unlocks when a second player joins.
              </p>
            ) : null}
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {isHost ? (
              <Button
                disabled={busy || members.length < 2}
                onClick={() => void startRound()}
              >
                {busy ? "Starting…" : "Start round"}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground text-center sm:flex-1">
                Waiting for the host to start…
              </p>
            )}
            <Button variant="outline" onClick={() => void handleLeave()}>
              Leave room
            </Button>
            </div>
          </div>
        </section>
      )}

      {room.phase === "pick" && pickMemes.length > 0 && (
        <PickRound
          prompt={prompt}
          memes={pickMemes}
          selected={selectedMeme}
          onSelect={setSelectedMeme}
          secondsLeft={secondsLeft}
          timerUrgent={timerUrgent}
          botsReady={playersReady}
          statusPlayers={players}
          onLock={() => void lockPick()}
        />
      )}

      {room.phase === "pick" && pickMemes.length === 0 && (
        <div className="py-24 text-center">
          <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />
          <p className="text-muted-foreground mt-4">Loading memes…</p>
        </div>
      )}

      {room.phase === "reveal" && currentReveal && currentPlayer && (
        <section
          className="flex max-h-[calc(100dvh-8.5rem)] min-h-0
                     flex-col gap-1.5 max-w-sm mx-auto w-full overflow-y-auto"
        >
          <div
            className="flex shrink-0 items-center justify-between text-xs
                       text-muted-foreground"
          >
            <span>
              Meme {revealIndex + 1} of {revealOrder.length}
            </span>
            <span className="font-mono tabular-nums">{revealSecondsLeft}s</span>
          </div>

          <MemeCard
            compactReveal
            currentUserId={userId}
            imageUrl={currentReveal.imageUrl}
            caption={prompt}
            player={currentPlayer}
            highlight={currentPlayer.id === userId}
            showPromptLabel
          />

          {currentPlayer.id === userId ? (
            <div className="shrink-0 border border-primary/40 bg-primary/5 p-2.5 space-y-2">
              <div className="flex items-center gap-1.5 text-primary text-xs font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                AI judge roast
              </div>
              <p className="text-xs leading-snug line-clamp-3">
                {currentReveal.judgment?.comment ?? "…"}
              </p>
              {currentReveal.judgment ? (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {ROAST_REACTIONS.map((option) => (
                    <Button
                      key={option.id}
                      type="button"
                      size="sm"
                      className="h-8 px-2.5 text-xs"
                      variant={
                        roastReaction === option.id ? "default" : "outline"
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
          ) : (
            <div className="flex justify-end shrink-0">
              <Button type="button" variant="outline" onClick={toggleHeart}>
                <Heart
                  className={cn(
                    "w-4 h-4 mr-2",
                    currentReveal.hearted && "fill-current text-primary"
                  )}
                />
                Heart
              </Button>
            </div>
          )}
        </section>
      )}

      {room.phase === "results" && (
        <section className="flex flex-col gap-8">
          <header className="text-center space-y-2">
            <h2
              className="text-2xl sm:text-3xl font-bold
                         font-[family-name:var(--font-poppins)]"
            >
              Podium
            </h2>
            <p className="text-muted-foreground">
              Ranked by the AI judge on prompt matches.
            </p>
          </header>

          <PodiumBoard
            podium={podium}
            playerById={playerById}
            currentUserId={userId}
          />

          <ul className="space-y-3">
            {[...localSubmissions]
              .sort((a, b) => b.score - a.score)
              .map((submission, index) => {
                const player = playerById[submission.playerId];
                return (
                  <li
                    key={submission.playerId}
                    className={cn(
                      "flex items-start gap-3 border p-3",
                      submission.playerId === userId &&
                        "border-primary/50 bg-primary/5"
                    )}
                  >
                    <span className="w-8 shrink-0 text-sm font-bold text-muted-foreground">
                      #{index + 1}
                    </span>
                    <PlayerAvatar player={player} size="sm" />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium truncate">
                          {player?.name}
                          {submission.playerId === userId ? " (you)" : ""}
                        </span>
                        <span className="tabular-nums text-sm">
                          {submission.score}/10
                        </span>
                      </div>
                      {submission.playerId === userId &&
                      submission.judgment ? (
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
            {isHost ? (
              <Button disabled={busy} onClick={() => void playAgainInRoom()}>
                {busy ? "Resetting…" : "Play again in this room"}
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => void handleLeave()}>
              Leave room
            </Button>
            <Button
              variant="outline"
              onClick={() => void handleLeaveToHome()}
            >
              Back home
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}