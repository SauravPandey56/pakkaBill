import type { ComponentProps } from "react";

/**
 * A link from a public page into sign-in or the dashboard. A plain <a> on purpose: those
 * pages carry a stricter Content-Security-Policy, and a browser only takes up a policy
 * with a new document. An in-app move would keep the public page's looser one.
 */
export const AppLink = (props: ComponentProps<"a">) => <a {...props} />;
