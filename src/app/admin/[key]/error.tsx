"use client";

import { useParams } from "next/navigation";
import { ErrorView } from "@/components/ui/error-view";

export default function AdminError(props: { error: Error & { digest?: string }; reset: () => void }) {
  const { key } = useParams<{ key: string }>();
  return <ErrorView {...props} home={{ href: `/admin/${key}`, label: "Go to the summary" }} />;
}
