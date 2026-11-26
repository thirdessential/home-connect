/** Maps incoming https://myterraceapp.com/{event|post|poll}/:id links onto app routes. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const u = new URL(path, "https://myterraceapp.com");
    const m = u.pathname.match(/^\/event\/([^/]+)\/?$/);
    if (m) return `/(shared)/event-details?eventId=${m[1]}`;
    // Posts and polls have no standalone screen — open the app on the feed.
    if (/^\/(post|poll)\/[^/]+\/?$/.test(u.pathname)) return "/";
  } catch {
    /* fall through */
  }
  return path;
}
