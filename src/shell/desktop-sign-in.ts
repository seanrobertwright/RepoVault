import { useCallback, useEffect, useRef, useState } from "react";
import type { DesktopSignInStarted, DesktopSignInStatus, ErrorBody } from "@/generated/api-types";

/** How often the login page asks whether the browser has finished signing in. */
const POLL_EVERY_MS = 1000;

export type DesktopSignInState =
  | { step: "idle" }
  | { step: "waiting" }
  | { step: "done" }
  | { step: "failed"; error: string };

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as Partial<ErrorBody> | null;
  return typeof body?.error === "string" ? body.error : "server_error";
}

/**
 * Signs in to the desktop app through the system browser: the app opens GitHub there,
 * this asks until the browser is done, then exchanges the one-time code it gets for the
 * session cookie. Opens `page` when signed in. A failure can be tried again.
 */
export function useDesktopSignIn(page: string) {
  const [state, setState] = useState<DesktopSignInState>({ step: "idle" });
  // Each attempt has its own number, so that answers to an earlier one are ignored.
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      attempt.current += 1;
      clearTimeout(timer.current);
    },
    [],
  );

  const start = useCallback(async () => {
    clearTimeout(timer.current);
    const id = ++attempt.current;
    const current = () => attempt.current === id;
    const fail = (error: string) => {
      if (current()) setState({ step: "failed", error });
    };
    setState({ step: "waiting" });
    try {
      const started = await fetch("/api/auth/desktop/start", { method: "POST" });
      if (!current()) return;
      if (!started.ok) return fail(await errorCode(started));
      const { loginId } = (await started.json()) as DesktopSignInStarted;

      const poll = async () => {
        if (!current()) return;
        try {
          const answer = await fetch(`/api/auth/desktop/status/${encodeURIComponent(loginId)}`);
          if (!current()) return;
          if (!answer.ok) return fail(await errorCode(answer));
          const status = (await answer.json()) as DesktopSignInStatus;
          if (status.status === "waiting") {
            timer.current = setTimeout(() => void poll(), POLL_EVERY_MS);
          } else if (status.status === "failed") {
            fail(status.error);
          } else {
            const completed = await fetch("/api/auth/desktop/complete", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ loginId, code: status.code }),
            });
            if (!current()) return;
            if (!completed.ok) return fail(await errorCode(completed));
            setState({ step: "done" });
            window.location.assign(page);
          }
        } catch {
          fail("server_error");
        }
      };
      timer.current = setTimeout(() => void poll(), POLL_EVERY_MS);
    } catch {
      fail("server_error");
    }
  }, [page]);

  return { state, start };
}
