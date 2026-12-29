/**
 * Combined API facade. Components import `api` from here; the implementation
 * is split into booth and admin modules with explicit interfaces.
 */

import { boothApi } from './api/booth';
import { adminApi } from './api/admin';

export type { BoothApi } from './api/booth';
export type { AdminApi } from './api/admin';

export const api = { ...boothApi, ...adminApi };
