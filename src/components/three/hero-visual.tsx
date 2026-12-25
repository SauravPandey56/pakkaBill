"use client";

import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { useRichMotion } from "@/hooks/use-media";
import { brand } from "@/config/brand";
import type { DocumentView } from "@/modules/documents/view";

const HeroScene = dynamic(() => import("./hero-scene"), { ssr: false });

/** If the 3D scene fails for any reason, the still version underneath stays visible. */
class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function canRender3d(): boolean {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

/**
 * The bill book. The server sends a still one, made of real HTML sheets placed with
 * CSS 3D transforms. Phones and visitors who ask for less motion keep it. Larger
 * screens swap in the WebGL scene once the page is idle.
 */
export function HeroVisual({ view }: { view: DocumentView }) {
  const rich = useRichMotion();
  const anchor = useRef<HTMLDivElement>(null);
  const [font, setFont] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const fallBack = useCallback(() => { setFont(null); setReady(false); }, []);
  const showScene = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!rich) return;
    let cancelled = false;
    const start = async () => {
      await Promise.all(["400", "600", "800"].map((weight) => document.fonts.load(`${weight} 24px ${getComputedStyle(document.body).fontFamily}`)));
      if (!cancelled && canRender3d()) setFont(getComputedStyle(document.body).fontFamily);
    };
    // Safari has no requestIdleCallback.
    const idle = window.requestIdleCallback?.(() => void start(), { timeout: 1500 }) ?? window.setTimeout(() => void start(), 300);
    return () => { cancelled = true; (window.cancelIdleCallback ?? clearTimeout)(idle); };
  }, [rich]);

  const live = rich && font !== null;
  return (
    <div ref={anchor} aria-hidden="true" data-scene={live && ready ? "live" : "still"} className="relative h-full min-h-[22rem] sm:min-h-[30rem]">
      <div className={`absolute inset-0 grid place-items-center transition-opacity duration-300 ${live && ready ? "opacity-0" : ""}`} style={{ perspective: "1400px" }}>
        <div className="relative w-[min(66%,21rem)]" style={{ transformStyle: "preserve-3d", transform: "rotateX(6deg) rotateY(-18deg)" }}>
          <div className="absolute inset-0 bg-canary-pale shadow-sheet" style={{ transform: "translate3d(26%, -9%, -120px) rotate(9deg)" }} />
          <div className="absolute inset-0 bg-pink shadow-sheet" style={{ transform: "translate3d(13%, -4%, -60px) rotate(4deg)" }} />
          <div className="shadow-sheet" style={{ transform: "rotate(-2deg)" }}>
            <p className="flex justify-between bg-ink px-[4%] pb-1.5 pt-2 text-sm font-semibold leading-none text-canary"><span className="font-extrabold">{brand.name}</span>Bill book</p>
            <DocumentSheet view={view} />
          </div>
        </div>
      </div>
      {live && (
        <SceneBoundary onError={fallBack}>
          {/* Fixed, because the torn leaf leaves the hero and lands in the next section. */}
          <div className={`pointer-events-none fixed left-[34vw] right-0 top-0 z-5 h-svh transition-opacity duration-300 ${ready ? "" : "opacity-0"}`}>
            <HeroScene view={view} font={font} anchor={anchor} onReady={showScene} onLost={fallBack} />
          </div>
        </SceneBoundary>
      )}
    </div>
  );
}
