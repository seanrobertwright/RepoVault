import type { Metadata } from "next";
import { Orbitron, Rajdhani, Fira_Code } from "next/font/google";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { GlowProvider } from "@/components/providers/glow-provider";
import { PaletteProvider } from "@/components/command-palette/palette-provider";
import { KeyboardShortcutsModal } from "@/components/layout/keyboard-shortcuts-modal";
import "./globals.css";

const orbitron = Orbitron({
  variable: "--font-orbitron",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
});

const rajdhani = Rajdhani({
  variable: "--font-rajdhani",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const firaCode = Fira_Code({
  variable: "--font-fira-code",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RepoVault",
  description: "Your GitHub repository dashboard — organized, tracked, and searchable",
  icons: {
    icon: "/RepoVault-Transparent.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${orbitron.variable} ${rajdhani.variable} ${firaCode.variable}`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var d=document.documentElement.dataset;d.theme=localStorage.getItem('thegridcn-theme')||'tron';d.glow=localStorage.getItem('thegridcn-glow')||'medium'}catch(e){}`,
          }}
        />
      </head>
      <body
        className="antialiased min-h-screen bg-background text-foreground"
      >
        <ThemeProvider>
          <GlowProvider>
            <AuthSessionProvider>
              <QueryProvider>
                <PaletteProvider>
                  {children}
                  <KeyboardShortcutsModal />
                </PaletteProvider>
              </QueryProvider>
            </AuthSessionProvider>
          </GlowProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
