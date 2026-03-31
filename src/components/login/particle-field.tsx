"use client";

import { useRef, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  opacity: number;
}

function createParticle(width: number, height: number): Particle {
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.6, // -0.3 to 0.3
    vy: (Math.random() - 0.5) * 0.6,
    size: 1 + Math.random() * 2, // 1-3px
    opacity: 0.2 + Math.random() * 0.4, // 0.2-0.6
  };
}

function respawnAtEdge(p: Particle, width: number, height: number) {
  const edge = Math.floor(Math.random() * 4);
  switch (edge) {
    case 0: // top
      p.x = Math.random() * width;
      p.y = 0;
      break;
    case 1: // right
      p.x = width;
      p.y = Math.random() * height;
      break;
    case 2: // bottom
      p.x = Math.random() * width;
      p.y = height;
      break;
    case 3: // left
      p.x = 0;
      p.y = Math.random() * height;
      break;
  }
  p.vx = (Math.random() - 0.5) * 0.6;
  p.vy = (Math.random() - 0.5) * 0.6;
  p.opacity = 0.2 + Math.random() * 0.4;
}

/** Parse a CSS color string to an RGB tuple for Canvas use. */
function parseColorToRGB(
  colorStr: string
): [number, number, number] | null {
  // Use an offscreen canvas to resolve any CSS color
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = colorStr;
  // fillStyle normalizes to #rrggbb or rgba()
  const resolved = ctx.fillStyle;
  if (resolved.startsWith("#")) {
    const hex = resolved.slice(1);
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  // Fallback: parse rgb(r, g, b)
  const match = resolved.match(/(\d+),\s*(\d+),\s*(\d+)/);
  if (match) {
    return [parseInt(match[1]), parseInt(match[2]), parseInt(match[3])];
  }
  return null;
}

function readThemeColor(): [number, number, number] {
  const style = getComputedStyle(document.documentElement);
  const primary = style.getPropertyValue("--primary").trim();
  return parseColorToRGB(primary) ?? [100, 200, 255]; // fallback cyan
}

const MOUSE_RADIUS = 150;
const MOUSE_FORCE = 0.8;

export function ParticleField({
  count = 40,
  className,
}: {
  count?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: -9999, y: -9999 });
  const rafRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);
  const colorRef = useRef<[number, number, number]>([100, 200, 255]);

  const initParticles = useCallback(
    (width: number, height: number) => {
      particlesRef.current = Array.from({ length: count }, () =>
        createParticle(width, height)
      );
    },
    [count]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Check reduced motion
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    // Size canvas with devicePixelRatio
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Reinit particles if canvas size changed significantly
      if (particlesRef.current.length === 0) {
        initParticles(rect.width, rect.height);
      }
    };
    resize();
    colorRef.current = readThemeColor();

    // If no particles yet, init them
    if (particlesRef.current.length === 0) {
      const parent = canvas.parentElement;
      if (parent) {
        const rect = parent.getBoundingClientRect();
        initParticles(rect.width, rect.height);
      }
    }

    // Reduced motion: draw once and stop
    if (reducedMotion) {
      const [r, g, b] = colorRef.current;
      const parent = canvas.parentElement;
      if (parent) {
        const rect = parent.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);
        for (const p of particlesRef.current) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.opacity})`;
          ctx.fill();
        }
      }
      return;
    }

    // Mouse tracking via document (canvas is pointer-events-none)
    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };
    document.addEventListener("mousemove", onMouseMove);

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      resize();
    });
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    // Theme change observer
    const mo = new MutationObserver(() => {
      colorRef.current = readThemeColor();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    // Animation loop
    const animate = () => {
      const parent = canvas.parentElement;
      if (!parent) {
        rafRef.current = requestAnimationFrame(animate);
        return;
      }
      const rect = parent.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const [r, g, b] = colorRef.current;
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;

      ctx.clearRect(0, 0, w, h);

      for (const p of particlesRef.current) {
        // Mouse repulsion
        const dx = p.x - mx;
        const dy = p.y - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < MOUSE_RADIUS && dist > 0) {
          const force = (MOUSE_FORCE * (MOUSE_RADIUS - dist)) / MOUSE_RADIUS;
          p.vx += (dx / dist) * force;
          p.vy += (dy / dist) * force;
        }

        // Dampen velocity
        p.vx *= 0.99;
        p.vy *= 0.99;

        // Move
        p.x += p.vx;
        p.y += p.vy;

        // Respawn if off-screen
        if (p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) {
          respawnAtEdge(p, w, h);
        }

        // Draw
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.opacity})`;
        ctx.fill();
      }

      rafRef.current = requestAnimationFrame(animate);
    };
    rafRef.current = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafRef.current);
      document.removeEventListener("mousemove", onMouseMove);
      ro.disconnect();
      mo.disconnect();
    };
  }, [count, initParticles]);

  return (
    <canvas
      ref={canvasRef}
      className={cn("pointer-events-none absolute inset-0", className)}
    />
  );
}
