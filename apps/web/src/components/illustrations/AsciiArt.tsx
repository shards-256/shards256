"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { renderAsciiScene, type AsciiSceneName } from "@/lib/ascii/scenes";
import { cn } from "@/lib/cn";
import styles from "./AsciiArt.module.css";

/** Frames per second. ASCII reads better slightly choppy, and it keeps the page light. */
const FPS = 14;

/** Scenes start a little way in, so the still first frame already shows them at an angle. */
const START_SECONDS = 1.6;

/** How long the first appearance takes: a scan line sweeps down and resolves the drawing. */
const SCAN_MS = 1100;

const NOISE = "01#%*+=-:.";

/** The frame as it looks while the scan line is at `progress` (0..1) of the height. */
const scan = (frame: string, progress: number, seed: number): string => {
  const lines = frame.split("\n");
  const edge = Math.floor(progress * (lines.length + 2));
  return lines
    .map((line, row) => {
      if (row < edge - 1) return line;
      if (row > edge) return " ".repeat(line.length);
      let noisy = "";
      for (let col = 0; col < line.length; col += 1) {
        const pick = Math.abs(Math.sin((col + 1) * 12.9898 + (row + seed) * 78.233)) * 43758.5453;
        noisy += line[col] === " " && pick % 1 > 0.35 ? " " : NOISE[Math.floor(pick) % NOISE.length];
      }
      return noisy;
    })
    .join("\n");
};

interface AsciiArtProps {
  scene: AsciiSceneName;
  cols?: number;
  rows?: number;
  className?: string;
}

/**
 * An animated drawing made of text characters. The first frame is rendered on the server, so
 * the drawing is there before scripts load; it only animates while on screen and stays still
 * for visitors who ask for reduced motion.
 */
export function AsciiArt({ scene, cols = 64, rows = 32, className }: AsciiArtProps) {
  const ref = useRef<HTMLPreElement>(null);
  const reduceMotion = usePrefersReducedMotion();

  useEffect(() => {
    const element = ref.current;
    if (!element || reduceMotion) return;

    let frame = 0;
    let last = 0;
    let visible = false;
    let scanStart = -1;
    const start = performance.now();

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 1000 / FPS) return;
      last = now;
      const frameText = renderAsciiScene(scene, START_SECONDS + (now - start) / 1000, cols, rows);
      if (scanStart < 0) scanStart = now;
      const progress = (now - scanStart) / SCAN_MS;
      element.textContent = progress < 1 ? scan(frameText, progress, Math.floor(now / 70)) : frameText;
    };

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === visible) return;
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(draw);
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [scene, cols, rows, reduceMotion]);

  return (
    <pre
      ref={ref}
      className={cn(styles.art, className)}
      style={{ "--ascii-cols": cols } as React.CSSProperties}
      aria-hidden="true"
    >
      {renderAsciiScene(scene, START_SECONDS, cols, rows)}
    </pre>
  );
}
