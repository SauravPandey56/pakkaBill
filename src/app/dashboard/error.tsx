"use client";

import { ErrorView } from "@/components/ui/error-view";

export default function DashboardError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} home={{ href: "/dashboard", label: "Go to overview" }} />;
}
