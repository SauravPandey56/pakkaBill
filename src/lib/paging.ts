/** Turns page numbers and search words from an address into something the database accepts. */
export const pageOf = (page: number | undefined): number =>
  (Number.isSafeInteger(page) ? Math.min(Math.max(1, page!), 100_000) : 1);

export const searchOf = (search: string | undefined): string | undefined =>
  search?.replace(/\p{Cc}/gu, "").trim().slice(0, 100) || undefined;

/** An id as this app writes them. Anything else in an address is a page that does not exist. */
export const isId = (value: string) => /^[\w-]{1,64}$/.test(value);
