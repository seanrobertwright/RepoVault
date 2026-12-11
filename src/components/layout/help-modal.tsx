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
import { markdownComponents } from "@/components/markdown/markdown-components";
import { HELP_SECTIONS } from "@/content/help-sections";
import { cn } from "@/lib/utils";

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
