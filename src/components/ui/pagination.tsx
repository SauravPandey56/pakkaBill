import Link from "next/link";
import { buttonClass } from "./button";

export function Pagination({ page, pages, total, noun, plural = `${noun}s`, query, path }: { page: number; pages: number; total: number; noun: string; plural?: string; query: Record<string, string | undefined>; path: string }) {
  const href = (target: number) => {
    const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])));
    if (target > 1) params.set("page", String(target));
    return `${path}${params.size ? `?${params}` : ""}`;
  };
  return (
    <nav aria-label="Pages" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="num">{total} {total === 1 ? noun : plural}{pages > 1 && `, page ${Math.min(page, pages)} of ${pages}`}</p>
      {pages > 1 && (
        <div className="flex gap-2">
          {page > 1 && <Link className={buttonClass({ variant: "quiet", size: "sm" })} href={href(page - 1)} rel="prev">Previous</Link>}
          {page < pages && <Link className={buttonClass({ variant: "quiet", size: "sm" })} href={href(page + 1)} rel="next">Next</Link>}
        </div>
      )}
    </nav>
  );
}
