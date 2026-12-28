/** Checks where someone wants to go after signing in. Answers a path on this
    site, or null. The value comes from the address bar, so it may try to lead
    to another site. */
export function returnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 512) return null;
  // Browsers read a backslash as a slash and drop control characters.
  if (!value.startsWith("/") || /[\\\p{Cc}]/u.test(value)) return null;
  const site = "http://site.invalid";
  let url: URL;
  try {
    url = new URL(value, site);
  } catch {
    return null;
  }
  const path = url.pathname + url.search + url.hash;
  // "/..//other.example" only starts with two slashes once it is tidied up.
  if (url.origin !== site || path.startsWith("//")) return null;
  // Pages to land on. Not an API answer, and not sign-in again.
  if (/^\/(api|auth|login|register|forgot-password)(\/|$)/i.test(url.pathname))
    return null;
  return path;
}
/** A link to an account page that remembers the way back. */
export const withReturn = (page: string, next: string | null | undefined) =>
  next ? `${page}?next=${encodeURIComponent(next)}` : page;
