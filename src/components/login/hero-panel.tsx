"use client";

import { Sparkles, FolderKanban, TrendingUp } from "lucide-react";
import { GridOverlay } from "@/components/login/grid-overlay";
import { GlowOrbs } from "@/components/login/glow-orbs";
import { ParticleField } from "@/components/login/particle-field";

const FEATURES = [
  {
    icon: Sparkles,
    text: "AI Scout \u2014 discover repos matched to your stack",
  },
  {
    icon: FolderKanban,
    text: "Collections \u2014 organize repos by project or purpose",
  },
  {
    icon: TrendingUp,
    text: "Trending \u2014 track what\u2019s hot across GitHub",
  },
] as const;

interface HeroPanelProps {
  /** Inline style for entrance animation on atmospheric effects */
  effectsStyle?: React.CSSProperties;
  /** Inline style for entrance animation on the logo */
  logoStyle?: React.CSSProperties;
  /** Inline style for entrance animation on text content */
  textStyle?: React.CSSProperties;
}

export function HeroPanel({
  effectsStyle,
  logoStyle,
  textStyle,
}: HeroPanelProps) {
  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center bg-background">
      {/* Atmospheric effects layer */}
      <div className="absolute inset-0" style={effectsStyle}>
        <GlowOrbs />
        <GridOverlay />
        <ParticleField count={40} />
      </div>

      {/* Content layer */}
      <div className="relative z-10 flex max-w-md flex-col items-center gap-8 px-8">
        {/* Logo with glow halo */}
        <div
          className="flex flex-col items-center gap-4"
          style={logoStyle}
        >
          <img
            src="/RepoVault-Transparent.svg"
            alt="RepoVault"
            className="h-32 w-32"
            style={{
              filter:
                "drop-shadow(0 0 30px var(--primary)) drop-shadow(0 0 60px var(--primary))",
            }}
          />
          <h1 className="font-heading text-4xl font-bold tracking-tight text-primary">
            RepoVault
          </h1>
        </div>

        {/* Tagline and feature bullets */}
        <div
          className="flex flex-col items-center gap-6"
          style={textStyle}
        >
          <p className="text-center font-sans text-base text-muted-foreground">
            Your GitHub repository dashboard &mdash; organized, tracked, and
            searchable
          </p>

          <div className="flex flex-col gap-3">
            {FEATURES.map((feat) => (
              <div
                key={feat.text}
                className="flex items-center gap-3 text-sm text-muted-foreground"
              >
                <feat.icon className="h-4 w-4 shrink-0 text-primary" />
                <span className="font-sans">{feat.text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
