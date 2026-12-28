// Where to go after signing in: only a path on this site, so a crafted link
// can't send people elsewhere. Browsers read "\" as "/" and skip tabs and
// line breaks, so "/\example.com" is as much another site as "//example.com".
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  const here = "https://this-site.invalid";
  try {
    const url = new URL(value, here);
    return url.origin === here && !url.pathname.startsWith("//") ? value : "/";
  } catch {
    return "/";
  }
}
