"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/cn";
import styles from "./SquaresTerminal.module.css";

interface SquaresTerminalProps {
  /** Square size in CSS pixels. */
  cell?: number;
  /** Gap between squares in CSS pixels. */
  gap?: number;
  /** Chance per square per second of flickering on by itself. */
  flicker?: number;
  /** Radius around the pointer, in squares, that lights up. */
  reach?: number;
  className?: string;
}

const FPS = 30;

/** A design token like "#c98b52" as [r, g, b]. */
const tokenRgb = (element: Element, name: string, fallback: [number, number, number]): [number, number, number] => {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) return fallback;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * A terminal-style field of squares. Squares flicker on at random, lines of them type out
 * like terminal output, the pointer lights the squares around it and a click sends a ripple.
 * Drawn on one canvas; it pauses when off screen or in a background tab, and holds a still
 * frame for visitors who ask for reduced motion.
 */
export function SquaresTerminal({ cell = 12, gap = 4, flicker = 0.012, reach = 4, className }: SquaresTerminalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduceMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const ink = tokenRgb(canvas, "--color-ink", [236, 232, 223]);
    const accent = tokenRgb(canvas, "--color-accent", [201, 139, 82]);
    const pitch = cell + gap;

    let cols = 0;
    let rows = 0;
    let glow = new Float32Array(0);
    let heat = new Float32Array(0);
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    let visible = true;
    const pointer = { x: -1e4, y: -1e4, active: false };
    const ripples: { x: number; y: number; born: number }[] = [];
    const typers: { row: number; col: number; end: number; next: number }[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      cols = Math.ceil(width / pitch);
      rows = Math.ceil(height / pitch);
      glow = new Float32Array(cols * rows);
      heat = new Float32Array(cols * rows);
      // A few squares start lit, so the still frame is not empty.
      for (let i = 0; i < glow.length; i += 1) if (Math.random() < 0.04) glow[i] = Math.random() * 0.6;
    };

    const draw = (now: number, dt: number) => {
      const seconds = now / 1000;
      const rect = canvas.getBoundingClientRect();
      const px = pointer.x - rect.left;
      const py = pointer.y - rect.top;

      // Terminal lines: now and then a run of squares types out along one row.
      if (dt > 0 && typers.length < 2 && Math.random() < dt * 0.5) {
        const col = Math.floor(Math.random() * cols * 0.6);
        typers.push({ row: Math.floor(Math.random() * rows), col, end: col + 4 + Math.floor(Math.random() * 18), next: seconds });
      }
      for (let i = typers.length - 1; i >= 0; i -= 1) {
        const typer = typers[i];
        while (typer.next <= seconds && typer.col < typer.end) {
          if (typer.col < cols) glow[typer.row * cols + typer.col] = 0.7;
          typer.col += 1;
          typer.next += 0.045;
        }
        if (typer.col >= typer.end) typers.splice(i, 1);
      }
      for (let i = ripples.length - 1; i >= 0; i -= 1) if (seconds - ripples[i].born > 1.6) ripples.splice(i, 1);

      context.clearRect(0, 0, width, height);
      const decay = Math.exp(-dt * 2.2);
      const cool = Math.exp(-dt * 5);

      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const index = row * cols + col;
          const x = col * pitch;
          const y = row * pitch;
          const cx = x + cell / 2;
          const cy = y + cell / 2;

          if (dt > 0) {
            glow[index] *= decay;
            heat[index] *= cool;
            if (Math.random() < flicker * dt) glow[index] = 0.3 + Math.random() * 0.5;

            if (pointer.active) {
              const distance = Math.hypot(cx - px, cy - py) / pitch;
              if (distance < reach) heat[index] = Math.max(heat[index], 1 - distance / reach);
            }
            for (const ripple of ripples) {
              const radius = (seconds - ripple.born) * 520;
              const band = Math.abs(Math.hypot(cx - ripple.x, cy - ripple.y) - radius);
              if (band < pitch) heat[index] = Math.max(heat[index], (1 - band / pitch) * (1 - (seconds - ripple.born) / 1.6));
            }
          }

          const g = glow[index];
          const h = heat[index];
          if (h > 0.02) {
            context.fillStyle = `rgb(${accent[0]} ${accent[1]} ${accent[2]} / ${0.04 + h * 0.22})`;
          } else if (g > 0.02) {
            context.fillStyle = `rgb(${ink[0]} ${ink[1]} ${ink[2]} / ${0.02 + g * 0.1})`;
          } else {
            context.fillStyle = `rgb(${ink[0]} ${ink[1]} ${ink[2]} / 0.018)`;
          }
          context.fillRect(x, y, cell, cell);
        }
      }
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - last < 1000 / FPS) return;
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      draw(now, dt);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && !document.hidden && !reduceMotion) frame = requestAnimationFrame(loop);
    };

    resize();
    draw(performance.now(), 0);

    const resizeObserver = new ResizeObserver(() => {
      resize();
      draw(performance.now(), 0);
    });
    resizeObserver.observe(canvas);

    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      start();
    });
    visibility.observe(canvas);

    const onMove = (event: PointerEvent) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = event.pointerType === "mouse";
    };
    const onLeave = () => {
      pointer.active = false;
    };
    const onDown = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      ripples.push({ x, y, born: performance.now() / 1000 });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", start);
    start();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibility.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", start);
    };
  }, [cell, gap, flicker, reach, reduceMotion]);

  return <canvas ref={canvasRef} className={cn(styles.canvas, className)} aria-hidden="true" />;
}
