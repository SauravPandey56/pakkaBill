"use client";

import { ErrorView } from "@/components/ui/error-view";

export default function SiteError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} home={{ href: "/", label: "Go to the homepage" }} />;
}
