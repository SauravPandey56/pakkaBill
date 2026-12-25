/** Browser-side calls to this app's own API. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
  }
}

const OFFLINE = new ApiError(0, "NETWORK", "We could not reach the server. Check your connection and try again.");

async function request(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw OFFLINE;
  }
  if (response.ok) return response;
  const body = await response.json().catch(() => null) as { error?: { code: string; message: string; fields?: Record<string, string> } } | null;
  throw new ApiError(response.status, body?.error?.code ?? "HTTP", body?.error?.message ?? "Something went wrong. Try again.", body?.error?.fields);
}

export async function api<T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const response = await request(path, { method, headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return response.json() as Promise<T>;
}

export const uploadFile = (path: string, file: File) => request(path, { method: "PUT", body: file });

export const messageOf = (error: unknown): string => (error instanceof ApiError ? error.message : "Something went wrong. Try again.");
export const fieldsOf = (error: unknown): Record<string, string> => (error instanceof ApiError ? error.fields : {});

/** Hands the browser a file to save. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Fetches a file from the API, with the name the server gives it. */
export async function fetchFile(path: string, init: RequestInit = {}): Promise<{ blob: Blob; name: string }> {
  const response = await request(path, init);
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "document.pdf";
  return { blob: await response.blob(), name };
}

export async function downloadFile(path: string, init: RequestInit = {}): Promise<void> {
  const { blob, name } = await fetchFile(path, init);
  saveFile(blob, name);
}
