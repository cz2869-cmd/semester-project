import { Button } from "@/components/ui/button";
import { BOT_PLAYERS } from "@/lib/play/bots";
import type { PlayPlayer } from "@/lib/play/types";
import { ROUND_SECONDS } from "@/lib/meme-prompts";
import { cn } from "@/lib/utils";

export type PickMeme = { id: string; url: string };

export type PodiumSubmission = {
  playerId: string;
  score: number;
};

export function PlayerAvatar({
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

export function PlayerStatusRow({
  players,
  ready,
  activityLabel = "Picking",
}: {
  players: PlayPlayer[];
  ready: Record<string, boolean>;
  activityLabel?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-2",
        players.length <= 4
          ? "grid-cols-2 sm:grid-cols-4"
          : "grid-cols-2 sm:grid-cols-3"
      )}
    >
      {players.map((player) => (
        <div
          key={player.id}
          className={cn(
            "flex items-center gap-2 border px-2 py-2 text-xs",
            ready[player.id]
              ? "border-primary/60 bg-primary/5"
              : "border-foreground/10"
          )}
        >
          <PlayerAvatar player={player} size="sm" />
          <div className="min-w-0">
            <div className="truncate font-medium">{player.name}</div>
            <div className="text-muted-foreground">
              {ready[player.id] ? "Locked in" : `${activityLabel}…`}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function PickRound({
  prompt,
  memes,
  selected,
  onSelect,
  secondsLeft,
  timerUrgent,
  botsReady,
  statusPlayers = BOT_PLAYERS,
  onLock,
}: {
  prompt: string;
  memes: PickMeme[];
  selected: PickMeme | null;
  onSelect: (meme: PickMeme) => void;
  secondsLeft: number;
  timerUrgent: boolean;
  botsReady: Record<string, boolean>;
  statusPlayers?: PlayPlayer[];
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

      <PlayerStatusRow players={statusPlayers} ready={botsReady} />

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

export function MemeCard({
  imageUrl,
  caption,
  context,
  promptLabel,
  player,
  highlight,
  showPromptLabel,
  compactReveal = false,
  currentUserId,
}: {
  imageUrl: string;
  caption: string;
  context?: string;
  promptLabel?: string;
  player: PlayPlayer;
  highlight?: boolean;
  showPromptLabel?: boolean;
  compactReveal?: boolean;
  currentUserId?: string;
}) {
  return (
    <div
      className={cn(
        "border overflow-hidden shrink-0",
        highlight ? "border-primary" : "border-foreground/10"
      )}
    >
      {promptLabel && !showPromptLabel ? (
        <div
          className="border-b border-foreground bg-foreground px-4 py-3
                        text-background"
        >
          <p className="text-[10px] uppercase tracking-[0.18em] opacity-70 mb-1">
            Black card
          </p>
          <p className="text-sm font-medium leading-snug">{promptLabel}</p>
        </div>
      ) : null}
      <div
        className={cn(
          "relative w-full bg-muted/30 flex items-center justify-center",
          compactReveal ? "h-[13.8rem] sm:h-[15.6rem]" : "aspect-[4/3]"
        )}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt="Meme"
            className="h-full w-full object-contain p-2"
          />
        ) : (
          <p className="text-sm text-muted-foreground">No meme locked in</p>
        )}
      </div>
      <div
        className={cn(
          "border-t border-foreground/10",
          compactReveal ? "p-2.5 space-y-1.5" : "p-4 space-y-3"
        )}
      >
        <div className="flex items-center gap-2">
          <PlayerAvatar player={player} size="sm" />
          <span className="text-sm font-medium">
            {player.name}
            {currentUserId === player.id || (!currentUserId && !player.isBot)
              ? " (you)"
              : ""}
          </span>
        </div>
        {context ? (
          <p className="text-xs text-muted-foreground text-center line-clamp-1">
            Context: {context}
          </p>
        ) : null}
        <p
          className={cn(
            "font-medium leading-snug text-center",
            compactReveal
              ? "text-sm leading-snug line-clamp-2"
              : "text-lg sm:text-xl"
          )}
        >
          {showPromptLabel && !compactReveal ? (
            <span
              className="block text-xs uppercase tracking-wide
                             text-muted-foreground mb-1"
            >
              Prompt
            </span>
          ) : promptLabel && !compactReveal ? (
            <span
              className="block text-xs uppercase tracking-wide
                             text-muted-foreground mb-1"
            >
              White card
            </span>
          ) : null}
          {caption || "(blank stare)"}
        </p>
      </div>
    </div>
  );
}

export function PodiumBoard({
  podium,
  playerById,
  currentUserId,
}: {
  podium: PodiumSubmission[];
  playerById: Record<string, PlayPlayer>;
  currentUserId?: string;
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
                {entry && currentUserId === entry.playerId ? " (you)" : ""}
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