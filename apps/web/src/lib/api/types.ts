/** Capabilities advertised by the selected API implementation. */
export interface ApiCapabilities {
  /** Booth Server endpoints are available (config, catalogs, admin reads). */
  server: boolean;
  /** Photos can be uploaded and stored on the Booth Server. */
  storage: boolean;
  /** Email, Immich, and event-link/QR sharing are available. */
  sharing: boolean;
  /** Admin mutations (config, events, code, photos) are available. */
  adminWrites: boolean;
}
