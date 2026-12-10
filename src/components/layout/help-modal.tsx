"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { HELP_SECTIONS } from "@/content/help-sections";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Markdown components for help content (Tailwind-styled, no typography plugin)
// ---------------------------------------------------------------------------
const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="text-2xl font-bold text-foreground border-b border-border pb-2 mb-4">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-xl font-semibold text-foreground border-b border-border pb-2 mb-3 mt-8">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-lg font-medium text-foreground mb-2 mt-6">
      {children}
    </h3>
  ),
  p: ({ children }) => (
    <p className="text-muted-foreground mb-4 leading-relaxed">{children}</p>
  ),
  a: ({ href, children }) => {
    const isExternal = href && !href.startsWith("#");
    if (isExternal) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:text-primary/80"
        >
          {children}
        </a>
      );
    }
    return (
      <a href={href} className="text-primary hover:text-primary/80">
        {children}
      </a>
    );
  },
  ul: ({ children }) => (
    <ul className="list-disc pl-6 mb-4 text-muted-foreground space-y-1">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 mb-4 text-muted-foreground space-y-1">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="text-muted-foreground">{children}</li>,
  code: ({ className, children }) => {
    const isBlock = className?.includes("language-");
    if (isBlock) {
      return (
        <code className={cn("text-sm font-mono", className)}>{children}</code>
      );
    }
    return (
      <code className="bg-muted px-1.5 py-0.5 rounded text-sm font-mono">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="bg-muted/50 rounded-lg p-4 overflow-x-auto text-sm font-mono mb-4">
      {children}
    </pre>
  ),
  strong: ({ children }) => (
    <strong className="text-foreground font-semibold">{children}</strong>
  ),
};

// ---------------------------------------------------------------------------
// Image lightbox component
// ---------------------------------------------------------------------------
function Lightbox({
  src,
  onClose,
}: {
  src: string;
  onClose: () => void;
}) {
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="max-w-[90vw] max-h-[90vh] rounded-lg"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// HelpModal component
// ---------------------------------------------------------------------------
interface HelpModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function HelpModal({ open, onOpenChange }: HelpModalProps) {
  const [activeSection, setActiveSection] = useState(HELP_SECTIONS[0]?.id ?? "");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

  // -------------------------------------------------------------------------
  // IntersectionObserver for active section tracking
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!open) return;

    const contentEl = contentRef.current;
    if (!contentEl) return;

    let observer: IntersectionObserver | null = null;

    // Small delay to let sections render
    const timer = setTimeout(() => {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const id = entry.target.getAttribute("data-section-id");
              if (id) setActiveSection(id);
            }
          }
        },
        {
          root: contentEl,
          rootMargin: "-20% 0px -70% 0px",
          threshold: 0,
        }
      );

      sectionRefs.current.forEach((el) => observer!.observe(el));
    }, 100);

    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [open]);

  const scrollToSection = useCallback((sectionId: string) => {
    const el = sectionRefs.current.get(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  const setSectionRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) {
      sectionRefs.current.set(id, el);
    } else {
      sectionRefs.current.delete(id);
    }
  }, []);

  // Image components with lightbox
  const componentsWithImages: Components = {
    ...markdownComponents,
    img: ({ src, alt }) => (
      <button
        type="button"
        className="block cursor-pointer"
        aria-label={alt ? `Enlarge image: ${alt}` : "Enlarge image"}
        onClick={() => typeof src === "string" && setLightboxSrc(src)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt || ""}
          className="max-w-sm rounded-lg border border-border hover:border-primary/50 transition-colors"
        />
      </button>
    ),
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-w-[95vw] md:max-w-[70vw] h-[80vh] p-0 flex overflow-hidden border-primary/30"
          style={{ boxShadow: "var(--glow)" }}
          showCloseButton
        >
          <DialogTitle className="sr-only">Help &amp; Docs</DialogTitle>
          <DialogDescription className="sr-only">
            In-app documentation and feature guide for RepoVault
          </DialogDescription>

          {/* Left sidebar - TOC */}
          <div className="w-56 shrink-0 border-r border-border overflow-y-auto bg-muted/30 py-4">
            <h2 className="px-4 mb-3 text-sm font-semibold text-foreground uppercase tracking-wider">
              Contents
            </h2>
            <nav className="space-y-0.5 px-2">
              {HELP_SECTIONS.map((section) => (
                <button
                  key={section.id}
                  onClick={() => scrollToSection(section.id)}
                  className={cn(
                    "w-full text-left px-3 py-2 rounded-md text-sm transition-colors",
                    activeSection === section.id
                      ? "bg-primary/10 text-primary font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  {section.title}
                </button>
              ))}
            </nav>
          </div>

          {/* Right content area */}
          <div ref={contentRef} className="flex-1 overflow-y-auto p-8">
            {HELP_SECTIONS.map((section) => (
              <section
                key={section.id}
                ref={(el) => setSectionRef(section.id, el)}
                data-section-id={section.id}
                className="mb-12"
              >
                <h2 className="text-xl font-semibold text-foreground border-b border-border pb-2 mb-4">
                  {section.title}
                </h2>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={componentsWithImages}
                >
                  {section.content}
                </ReactMarkdown>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {lightboxSrc && (
        <Lightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
      )}
    </>
  );
}
