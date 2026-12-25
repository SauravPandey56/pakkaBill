import type { Metadata } from "next";
import Link from "next/link";
import { DisconnectGoogle, NameForm, PasswordForm, SignOutOthers } from "@/components/dashboard/settings-forms";
import { Section } from "@/components/invoice/editor-parts";
import { buttonClass } from "@/components/ui/button";
import { PageHead } from "@/components/ui/card";
import { Notice, Tag } from "@/components/ui/feedback";
import { formatInstant } from "@/lib/dates";
import { googleConfigured } from "@/lib/env";
import { hasEmail } from "@/modules/auth/admin-username";
import { GOOGLE_ERRORS } from "@/modules/auth/google-errors";
import { getSignInDetails } from "@/modules/auth/service";
import { requirePageUser } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Settings" };

const NAMES: [RegExp, string][] = [[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/Firefox\//, "Firefox"], [/Chrome\//, "Chrome"], [/Safari\//, "Safari"]];
const SYSTEMS: [RegExp, string][] = [[/Android/, "Android"], [/iPhone|iPad/, "iOS"], [/Windows/, "Windows"], [/Mac OS X/, "macOS"], [/Linux/, "Linux"]];
const match = (list: [RegExp, string][], agent: string) => list.find(([pattern]) => pattern.test(agent))?.[1];
const device = (agent: string | null) => (agent && [match(NAMES, agent), match(SYSTEMS, agent)].filter(Boolean).join(" on ")) || "Unknown browser";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requirePageUser("/dashboard/settings");
  const [{ hasPassword, google, sessions }, { error }] = await Promise.all([getSignInDetails(user), searchParams]);
  return (
    <>
      <PageHead title="Settings" note={hasEmail(user.email) ? <span className="break-words">Your account email is <strong className="text-ink">{user.email}</strong>.</span> : "This account has no email address."} />
      {typeof error === "string" && GOOGLE_ERRORS[error] && <div className="mb-5"><Notice tone="error">{GOOGLE_ERRORS[error]}</Notice></div>}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="grid gap-5">
          <Section title="You"><NameForm name={user.name} /></Section>
          <Section title="Password">
            {!hasPassword && <p className="mb-5">You log in with Google. Add a password if you also want to log in with your email.</p>}
            <PasswordForm hasPassword={hasPassword} />
          </Section>
        </div>
        <div className="grid gap-5">
          <Section title="Google">
            {user.adminUsername ? (
              <><p>You log in with your admin username, so Google cannot be used.</p>{google && hasPassword && <div className="mt-4"><DisconnectGoogle /></div>}</>
            ) : google ? (
              <>
                <p className="mb-4"><Tag tone="good">Connected</Tag> {hasPassword ? "You can log in with Google or with your password." : "Google is how you log in. Add a password before you disconnect it."}</p>
                {hasPassword && <DisconnectGoogle />}
              </>
            ) : googleConfigured() ? (
              <><p className="mb-4">Connect Google to log in without your password.</p><a href="/api/auth/google?link=1" className={buttonClass({ variant: "quiet" })}>Connect Google</a></>
            ) : <p>Google sign-in is not set up on this server.</p>}
          </Section>
          <Section title="Signed-in devices">
            <ul className="-my-3 divide-y divide-rule">
              {sessions.map((session, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-3">
                  <span><span className="block font-semibold text-ink">{device(session.userAgent)}</span><span className="text-sm text-muted">Signed in {formatInstant(session.createdAt)}</span></span>
                  {session.current && <Tag tone="good">This device</Tag>}
                </li>
              ))}
            </ul>
            {sessions.length > 1 && <div className="mt-7"><SignOutOthers /></div>}
          </Section>
          <Section title="Close your account"><p>To get a copy of your data or have your account deleted, <Link href="/contact" className="prose-link">write to us</Link>{hasEmail(user.email) && ` from ${user.email}`}. Cancel Premium first if you have it.</p></Section>
        </div>
      </div>
    </>
  );
}
