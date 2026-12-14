"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BrandImage } from "@/components/brand-image";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MEMES_SECTION_ID = "top-memes";

/** Approximate hero block height — used to defer the New Post FAB on home. */
export const HOME_HERO_SCROLL_PX = 360;

export type HeroLogoSources = {
  light: string;
  dark: string;
};

const logoClassName =
  "w-[min(280px,72vw)] h-[min(280px,72vw)] sm:w-[320px] sm:h-[320px] " +
  "md:w-[360px] md:h-[360px] shrink-0";

export function scrollToMemesSection() {
  const target = document.getElementById(MEMES_SECTION_ID);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

function HomeHeroLogo() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  if (!mounted) {
    // Placeholder matches SSR + first client paint (no window/theme branching).
    return (
      <span
        data-brand-variant="logo"
        role="img"
        aria-label="Crackd"
        className={cn("brand-image", logoClassName)}
      />
    );
  }

  return (
    <BrandImage variant="logo" alt="Crackd" className={logoClassName} />
  );
}

export function HomeLandingHero() {
  return (
    <section
      className="flex flex-col items-center text-center px-4 pt-6 pb-4
                 sm:pt-8 sm:pb-6 mb-6 sm:mb-8"
    >
      <HomeHeroLogo />

      <div className="space-y-3 max-w-lg mt-2 sm:mt-3">
        <h1
          className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight
                     font-[family-name:var(--font-poppins)]"
        >
          Match the meme. Play against bots.
        </h1>
        <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
          AI deals a caption — you pick the image. Or browse the best from past
          week, month, and year.
        </p>
      </div>

      <div
        className="flex flex-col sm:flex-row items-stretch sm:items-center
                   justify-center gap-3 w-full max-w-md sm:max-w-none mt-6 sm:mt-7"
      >
        <Button asChild size="lg" className="sm:min-w-[180px] text-base">
          <Link href="/play">Start game</Link>
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="sm:min-w-[220px] text-base"
          onClick={scrollToMemesSection}
        >
          Check out our memes
        </Button>
      </div>
    </section>
  );
}

export { MEMES_SECTION_ID };