/** Runtime detection for the bundled, serverless demo build/event. */

/** True when the Booth Web App is running the bundled headless demo event. */
export function isHeadlessDemo(): boolean {
  const env = import.meta.env as Record<string, string | undefined>;
  if (env.MODE === 'demo' || env.VITE_DEMO === '1') return true;
  if (typeof location === 'undefined') return false;
  const params = new URLSearchParams(location.search);
  return params.get('demo') === 'event' || params.get('headless') === '1';
}
