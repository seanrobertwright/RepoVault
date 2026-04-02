"use client";

import { LoginCard } from "@/components/login/login-card";
import { LoginThemePicker } from "@/components/login/login-theme-picker";
import ElectricBorder from "@/components/ui/electric-border";
import { useResolvedHex } from "@/hooks/use-resolved-hex";

interface LoginPanelProps {
  /** Inline style for entrance animation on the card */
  cardStyle?: React.CSSProperties;
  /** Inline style for entrance animation on the theme picker */
  pickerStyle?: React.CSSProperties;
  /** When true, skip ElectricBorder animation */
  reducedMotion?: boolean;
}

export function LoginPanel({ cardStyle, pickerStyle, reducedMotion }: LoginPanelProps) {
  const glowHex = useResolvedHex("--glow-color");
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background">
      {/* Subtle glow bleed from left edge */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-40"
        style={{
          background:
            "linear-gradient(to right, oklch(from var(--primary) l c h / 0.04), transparent)",
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-6 px-8">
        {/* Mobile-only small logo */}
        <div className="lg:hidden">
          <img
            src="/RepoVault-Transparent.svg"
            alt="RepoVault"
            className="h-12 w-12"
            style={{
              filter:
                "drop-shadow(0 0 15px var(--primary)) drop-shadow(0 0 30px var(--primary))",
            }}
          />
        </div>

        {/* Login card */}
        <div style={cardStyle}>
          {reducedMotion ? (
            <LoginCard />
          ) : (
            <ElectricBorder color={glowHex} chaos={0.10} speed={1.0} borderRadius={12}>
              <LoginCard />
            </ElectricBorder>
          )}
        </div>

        {/* Theme picker */}
        <div style={pickerStyle}>
          <LoginThemePicker />
        </div>
      </div>
    </div>
  );
}
