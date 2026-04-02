"use client";

import { useEffect, useState } from "react";
import { HeroPanel } from "@/components/login/hero-panel";
import { LoginPanel } from "@/components/login/login-panel";

const ENTRANCE_KEYFRAMES = `
@keyframes login-fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes login-scaleIn {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes login-slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
`;

/**
 * Build an inline style object for a staggered entrance animation.
 * Returns undefined when reduced-motion is preferred (elements render visible immediately).
 */
function entranceStyle(
  skip: boolean,
  keyframe: string,
  duration: string,
  delay: string
): React.CSSProperties | undefined {
  if (skip) return undefined;
  return {
    opacity: 0,
    animation: `${keyframe} ${duration} ease-out ${delay} forwards`,
  };
}

export function LoginPage() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return (
    <>
      {!reducedMotion && (
        <style dangerouslySetInnerHTML={{ __html: ENTRANCE_KEYFRAMES }} />
      )}

      <div className="flex min-h-screen">
        {/* Left: Hero panel (hidden on mobile) */}
        <div className="hidden w-1/2 lg:flex">
          <HeroPanel
            effectsStyle={entranceStyle(
              reducedMotion,
              "login-fadeIn",
              "0.6s",
              "0s"
            )}
            logoStyle={entranceStyle(
              reducedMotion,
              "login-scaleIn",
              "0.5s",
              "0.3s"
            )}
            textStyle={entranceStyle(
              reducedMotion,
              "login-fadeIn",
              "0.4s",
              "0.6s"
            )}
          />
        </div>

        {/* Right: Login panel (full width on mobile) */}
        <div className="w-full lg:w-1/2">
          <LoginPanel
            reducedMotion={reducedMotion}
            cardStyle={entranceStyle(
              reducedMotion,
              "login-slideUp",
              "0.5s",
              "1.0s"
            )}
            pickerStyle={entranceStyle(
              reducedMotion,
              "login-fadeIn",
              "0.3s",
              "1.3s"
            )}
          />
        </div>
      </div>
    </>
  );
}
