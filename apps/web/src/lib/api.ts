/**
 * Combined API facade. Components import `api` from here; the implementation
 * is split into booth and admin modules with explicit interfaces.
 *
 * The headless demo build swaps in bundled demo data and advertises
 * capabilities so server-backed features can degrade cleanly.
 */

import { boothApi, type BoothApi } from './api/booth';
import { adminApi, type AdminApi } from './api/admin';
import { demoAdminApi, demoBoothApi } from './api/demo';
import { isHeadlessDemo } from './demo-mode';
import type { ApiCapabilities } from './api/types';

export type { BoothApi } from './api/booth';
export type { AdminApi } from './api/admin';
export type { ApiCapabilities } from './api/types';

const REAL_CAPABILITIES: ApiCapabilities = {
  server: true,
  storage: true,
  sharing: true,
  adminWrites: true,
};

const DEMO_CAPABILITIES: ApiCapabilities = {
  server: false,
  storage: false,
  sharing: false,
  adminWrites: false,
};

/** Combined Booth API facade for the real Booth Server or headless demo. */
export const api: BoothApi & AdminApi & { capabilities: ApiCapabilities } = isHeadlessDemo()
  ? { ...demoBoothApi, ...demoAdminApi, capabilities: DEMO_CAPABILITIES }
  : { ...boothApi, ...adminApi, capabilities: REAL_CAPABILITIES };

/** Type of the combined Booth API facade. */
export type Api = typeof api;
