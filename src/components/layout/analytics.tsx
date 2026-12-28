"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { analyticsPath } from "@/modules/analytics/events";

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;
const KEY = "pb_analytics";
type Choice = "granted" | "denied" | "unset" | "pending";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
const readChoice = (): Choice => (localStorage.getItem(KEY) as Choice | null) ?? "unset";
const useChoice = () => useSyncExternalStore<Choice>(subscribe, readChoice, () => "pending");

/** Google's own switch: while it is on, a tag that has already loaded sends nothing. */
const pause = (id: string, off: boolean) => Object.assign(window, { [`ga-disable-${id}`]: off });

function choose(choice: "granted" | "denied") {
  localStorage.setItem(KEY, choice);
  if (choice === "denied") forget();
  listeners.forEach((listener) => listener());
}

/** Removes Google's cookies. They may sit on this host or on any domain above it. */
function forget() {
  const parts = location.hostname.split(".");
  const domains = ["", ...parts.map((_, i) => `; domain=${parts.slice(i).join(".")}`)];
  for (const cookie of document.cookie.split("; ")) {
    const name = cookie.split("=")[0]!;
    if (name.startsWith("_ga")) for (const domain of domains) document.cookie = `${name}=; max-age=0; path=/${domain}`;
  }
}

function loadTag(id: string) {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer ?? [];
  // gtag.js expects the arguments object itself on the queue.
  window.gtag = function gtag() { window.dataLayer!.push(arguments); }; // eslint-disable-line prefer-rest-params
  window.gtag("js", new Date());
  window.gtag("config", id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  const script = document.createElement("script");
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  script.async = true;
  document.head.appendChild(script);
}

/** GA4, loaded only after the visitor agrees and never in the admin area. Renders nothing when no measurement id is set. */
export function Analytics() {
  const pathname = usePathname();
  const choice = useChoice();

  useEffect(() => {
    const admin = /^\/admin(\/|$)/.test(pathname);
    const off = !GA_ID || choice !== "granted" || admin;
    if (GA_ID) pause(GA_ID, off);
    // The Back button can lead here from a page that had loaded the tag. A new page has no trace of it.
    if (admin && window.gtag) location.reload();
    if (off) return;
    loadTag(GA_ID);
    const path = analyticsPath(pathname);
    // GA4 adds the address and referrer to every event by itself. Searches in the dashboard put a
    // customer's name in the query string, so both are replaced with a cleaned path first.
    window.gtag?.("set", { page_location: `${location.origin}${path}`, page_referrer: location.origin, page_title: "" });
    window.gtag?.("event", "page_view", { page_path: path });
  }, [choice, pathname]);

  if (!GA_ID || choice !== "unset") return null;
  return (
    <section id="analytics-choice" aria-label="Analytics choice" className="no-print card fixed inset-x-4 bottom-4 z-[500] flex flex-wrap items-center gap-3 p-4 shadow-float sm:left-auto sm:max-w-md">
      <p className="basis-full text-sm">May we count visits with Google Analytics? Invoice and customer details are never included. <Link href="/privacy" className="prose-link">Privacy policy</Link></p>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => choose("granted")}>Allow</button>
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => choose("denied")}>No thanks</button>
    </section>
  );
}

/** Lets a visitor change their mind later. Sits on the privacy page. */
export function AnalyticsSetting() {
  const choice = useChoice();
  if (!GA_ID) return null;
  const on = choice === "granted";
  return (
    <div className="mt-6 border-t border-rule pt-5">
      <h2 className="card-title">Visit counting</h2>
      <p role="status" className="mt-1 text-sm">{on ? "Google Analytics is on for this browser." : "Google Analytics is off for this browser."}</p>
      <button type="button" className="btn btn-quiet btn-sm mt-3" disabled={choice === "pending"} onClick={() => choose(on ? "denied" : "granted")}>{on ? "Turn it off" : "Turn it on"}</button>
    </div>
  );
}
