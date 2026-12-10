"use client";

import { useEffect, useId, useRef } from "react";
import { errorMessage } from "@/lib/errors";

/** Draws a Mermaid diagram, or says why it can't. */
export function MermaidDiagram({ code }: { code: string }) {
  const id = `mermaid${useId()}`;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function draw() {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({ startOnLoad: false, theme: "dark", suppressErrorRendering: true });
        // Sanitized by Mermaid, whose default security level is its strict one.
        const { svg } = await mermaid.render(id, code);
        if (!cancelled && ref.current) ref.current.innerHTML = svg;
      } catch (error) {
        if (!cancelled && ref.current) {
          ref.current.textContent = `Mermaid error: ${errorMessage(error, "unknown")}`;
        }
      }
    }
    void draw();

    return () => {
      cancelled = true;
    };
  }, [id, code]);

  return <div ref={ref} className="my-4 flex justify-center text-sm" />;
}
