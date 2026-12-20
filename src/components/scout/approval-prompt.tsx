"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ShieldQuestionMark } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ApprovalPromptProps {
  /** What Scout will do, such as "Save acme/alpha to your vault". */
  action: string;
  /** Called once, with `true` to allow it. */
  onAnswer: (allow: boolean) => void;
}

/**
 * Asks the user to allow or deny a change to their data that Scout waits to make. Screen
 * readers announce it as it appears. The keyboard's focus moves to the prompt itself, so
 * that a key meant for something else answers nothing; Tab then reaches **Allow** and
 * **Deny**, which Enter or Space presses.
 */
export function ApprovalPrompt({ action, onAnswer }: ApprovalPromptProps) {
  const titleId = useId();
  const promptRef = useRef<HTMLDivElement>(null);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    promptRef.current?.focus();
  }, []);

  const answer = (allow: boolean) => {
    if (answered) return;
    setAnswered(true);
    onAnswer(allow);
  };

  return (
    <div
      ref={promptRef}
      role="group"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="mx-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
    >
      <div className="flex items-start gap-2">
        <ShieldQuestionMark className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="space-y-1">
          <p id={titleId} className="text-sm font-medium">
            Scout asks to change your data
          </p>
          <p role="alert" className="text-sm text-muted-foreground">
            {action}. Allow it?
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" disabled={answered} onClick={() => answer(true)}>
          Allow
        </Button>
        <Button size="sm" variant="outline" disabled={answered} onClick={() => answer(false)}>
          Deny
        </Button>
      </div>
    </div>
  );
}
