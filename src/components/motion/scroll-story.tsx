"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRichMotion } from "@/hooks/use-media";
import type { DocumentView } from "@/modules/documents/view";
import { Chit, Copies, EditorCard, FreeSheet, GstCard, ItemsCard, PremiumSheet } from "./story-figures";

const STEPS: { title: string; line: string; figure: (view: DocumentView) => ReactNode }[] = [
  { title: "It starts as a rough chit", line: "Fine at the counter. Not enough for a buyer who needs a tax invoice.", figure: () => <Chit /> },
  { title: "Type it in once", line: "Your own business details are filled in already.", figure: (view) => <EditorCard view={view} /> },
  { title: "The items line up", line: "Quantity, price, discount and HSN code, each in its column.", figure: (view) => <ItemsCard view={view} /> },
  { title: "GST splits itself", line: "Same state: half CGST, half SGST. Another state: all IGST.", figure: (view) => <GstCard view={view} /> },
  { title: "Out comes a pakka bill", line: "A print-ready A4 PDF, in one copy or three.", figure: (view) => <Copies view={view} /> },
  { title: "Premium lifts the mark", line: "Free PDFs carry a watermark. Premium ones carry your logo and colour.", figure: (view) => <PremiumSheet view={view} /> },
];

/** Builds the scrubbed timeline. One unit of time is one step of the story. */
async function animate(root: HTMLElement) {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
  if (!root.isConnected) return () => {};
  gsap.registerPlugin(ScrollTrigger);
  const context = gsap.context(() => {
    const on = (name: string) => gsap.utils.toArray<HTMLElement>(`[data-stage] [data-s="${name}"]`);
    const captions = gsap.utils.toArray<HTMLElement>("[data-caption]");
    const timeline = gsap.timeline({ defaults: { ease: "power2.inOut", duration: 0.5 }, scrollTrigger: { trigger: root, start: "top top", end: "bottom bottom", scrub: 0.5 } });

    captions.forEach((caption, i) => {
      if (i > 0) timeline.fromTo(caption, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: "power2.out" }, i - 0.2);
      if (i < captions.length - 1) timeline.to(caption, { autoAlpha: 0, y: -28, duration: 0.25, ease: "power2.in" }, i + 0.55);
    });

    // 1 to 2: the chit turns over and the editor is on its back.
    timeline.to(on("chit"), { rotateY: -120, rotateZ: -12, xPercent: -28, autoAlpha: 0 }, 0.5);
    timeline.fromTo(on("editor"), { rotateY: 95, xPercent: 22, autoAlpha: 0 }, { rotateY: -8, xPercent: 0, autoAlpha: 1 }, 0.62);
    timeline.fromTo(on("typed"), { autoAlpha: 0, x: -10 }, { autoAlpha: 1, x: 0, duration: 0.12, stagger: 0.07, ease: "none" }, 1.02);
    // 3: the editor steps back and the rows arrive in front of it.
    timeline.to(on("editor"), { z: -260, yPercent: -44, rotateX: 14, autoAlpha: 0.35 }, 1.65);
    timeline.fromTo(on("items"), { z: 160, yPercent: 60, autoAlpha: 0 }, { z: 0, yPercent: 0, autoAlpha: 1 }, 1.7);
    timeline.fromTo(on("row"), { autoAlpha: 0, x: 90 }, { autoAlpha: 1, x: 0, duration: 0.25, stagger: 0.14, ease: "power2.out" }, 1.98);
    // 4: one bar of tax parts into two halves, then the other-state case.
    timeline.to(on("items"), { z: -260, yPercent: -78, rotateX: 14, autoAlpha: 0.35 }, 2.65);
    timeline.to(on("editor"), { z: -460, yPercent: -104, autoAlpha: 0 }, 2.65);
    timeline.fromTo(on("gst"), { z: 160, yPercent: 70, autoAlpha: 0 }, { z: 0, yPercent: 0, autoAlpha: 1 }, 2.7);
    timeline.fromTo(on("half-left"), { x: 0 }, { x: -7, duration: 0.25 }, 3.08);
    timeline.fromTo(on("half-right"), { x: 0 }, { x: 7, duration: 0.25 }, 3.08);
    timeline.fromTo(on("igst"), { autoAlpha: 0, scaleX: 0.2 }, { autoAlpha: 1, scaleX: 1, transformOrigin: "left", duration: 0.3 }, 3.25);
    // 5: everything folds down into the page, which stands up as three copies.
    timeline.to([...on("items"), ...on("gst")], { scale: 0.55, yPercent: 0, z: -200, autoAlpha: 0 }, 3.65);
    timeline.fromTo(on("free"), { rotateX: 68, z: -320, autoAlpha: 0 }, { rotateX: 0, z: 0, autoAlpha: 1, duration: 0.55 }, 3.75);
    timeline.fromTo(on("pink"), { x: 0, autoAlpha: 0 }, { xPercent: 15, yPercent: -4, z: -70, rotateZ: 4, autoAlpha: 1 }, 4.12);
    timeline.fromTo(on("canary"), { x: 0, autoAlpha: 0 }, { xPercent: 30, yPercent: -8, z: -140, rotateZ: 8, autoAlpha: 1 }, 4.12);
    // 6: the watermark film peels away and the customer's own colour is underneath.
    timeline.to([...on("pink"), ...on("canary")], { xPercent: 0, yPercent: 0, rotateZ: 0, autoAlpha: 0 }, 4.7);
    timeline.to(on("film"), { xPercent: 62, yPercent: -34, z: 220, rotateY: 48, rotateZ: 14, autoAlpha: 0, duration: 0.45 }, 5.02);
    timeline.fromTo(on("premium"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 5.3);
    timeline.to({}, { duration: 0.35 });
  }, root);
  ScrollTrigger.refresh();
  return () => context.revert();
}

/**
 * The page's one scroll sequence. Phones, reduced motion and no-script visitors
 * get the six steps as an ordinary list with a still figure each.
 */
export function ScrollStory({ view }: { view: DocumentView }) {
  const rich = useRichMotion();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rich || !root.current) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void animate(root.current).then((cleanup) => (cancelled ? cleanup() : (stop = cleanup)));
    return () => { cancelled = true; stop?.(); };
  }, [rich]);

  const layer = "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2";
  return (
    <section aria-labelledby="story-heading" className="on-ink bg-ink text-on-ink">
      <div ref={root} className={rich ? "h-[620svh]" : ""}>
        <div className={rich ? "sticky top-16 h-[calc(100svh-4rem)] overflow-hidden" : "py-20"}>
          <div className={`wrap ${rich ? "grid h-full grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-8" : ""}`}>
            <div className={rich ? "self-stretch pt-[11svh]" : ""}>
              <h2 id="story-heading" className={rich ? "title text-canary" : "section-head text-canary"}>From kachcha chit to pakka bill</h2>
              <ol className={rich ? "relative mt-[17svh]" : "mt-12 grid gap-16 sm:grid-cols-2"}>
                {STEPS.map((step, i) => (
                  <li key={step.title} data-caption className={rich ? `absolute inset-x-0 top-0 ${i > 0 ? "invisible" : ""}` : "min-w-0"}>
                    <h3 className={`text-paper ${rich ? "section-head" : "title"}`}>{step.title}</h3>
                    <p className={`mt-3 max-w-[36ch] ${rich ? "text-lead" : ""}`}>{step.line}</p>
                    {!rich && <div aria-hidden="true" className="mt-6 max-w-md">{step.figure(view)}</div>}
                  </li>
                ))}
              </ol>
            </div>
            {rich && (
              <div data-stage aria-hidden="true" className="relative h-full" style={{ perspective: "1500px" }}>
                <div className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
                  <div className={`${layer} w-[min(100%,29rem)]`}><div data-s="chit" style={{ transform: "rotate(-5deg)" }}><Chit /></div></div>
                  <div className={`${layer} w-[min(100%,37rem)]`}><div data-s="editor" className="invisible"><EditorCard view={view} /></div></div>
                  <div className={`${layer} w-[min(100%,39rem)]`}><div data-s="items" className="invisible"><ItemsCard view={view} /></div></div>
                  <div className={`${layer} w-[min(100%,39rem)]`}><div data-s="gst" className="invisible"><GstCard view={view} /></div></div>
                  <div className={`${layer} w-[min(30rem,57svh)]`} style={{ transformStyle: "preserve-3d" }}>
                    <div data-s="canary" className="invisible absolute inset-0 bg-canary shadow-sheet" />
                    <div data-s="pink" className="invisible absolute inset-0 bg-pink shadow-sheet" />
                    <div data-s="free" className="invisible" style={{ transformOrigin: "bottom", transformStyle: "preserve-3d" }}>
                      <FreeSheet view={view} />
                      <div data-s="premium" className="invisible absolute inset-0"><PremiumSheet view={view} /></div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
