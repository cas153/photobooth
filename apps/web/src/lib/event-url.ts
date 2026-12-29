/** Build a public event URL from the configured server hostname (or page origin). */
export function buildEventUrl(code: string, serverHostname?: string): string {
  const trimmed = (serverHostname ?? '').trim();
  const origin = trimmed
    ? /^https?:\/\//i.test(trimmed)
      ? trimmed.replace(/\/$/, '')
      : `http://${trimmed}`
    : window.location.origin;
  return `${origin}/e/${code}`;
}
