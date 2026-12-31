import { toPublicConfig, type ImmichConfig, type PublicConfig } from '@boothstack/shared';
import { ConfigStore } from './config.js';
import { EmailQueue } from './email-queue.js';
import { EventStore } from './events.js';
import { ImmichClient, resolveImmichConfig } from './immich.js';
import { PhotoStore } from './photos.js';
import { SmtpSender, type SmtpEnv } from './smtp.js';

/** Booth-global options used when constructing per-event runtimes. */
export interface RuntimeOptions {
  immichApiKey: string;
  smtpEnv: SmtpEnv;
  /** Env source for Immich overrides (defaults to process.env). */
  env?: NodeJS.ProcessEnv;
}

/** The per-event services bound to a specific event. */
export interface ActiveEventServices {
  eventId: string;
  config: ConfigStore;
  photos: PhotoStore;
  emails: EmailQueue;
  immich: ImmichClient;
  smtp: SmtpSender;
}

/**
 * Owns a cache of per-event services. Routes resolve the event for the current
 * user (cookie) through `runtime.forEvent(eventId)`. `runtime.current` remains
 * the default event for callers that don't carry a user selection.
 */
export class EventRuntime {
  readonly events: EventStore;
  private readonly opts: RuntimeOptions;
  private readonly env: NodeJS.ProcessEnv;
  private readonly cache = new Map<string, ActiveEventServices>();

  constructor(events: EventStore, opts: RuntimeOptions) {
    this.events = events;
    this.opts = opts;
    this.env = opts.env ?? process.env;
  }

  private build(eventId: string): ActiveEventServices {
    const dir = this.events.eventDir(eventId);
    const config = new ConfigStore(dir);
    const photos = new PhotoStore(dir);
    const emails = new EmailQueue(dir);
    const immich = new ImmichClient(resolveImmichConfig(config.get().immich, this.env), this.opts.immichApiKey, photos.directory());
    const smtp = new SmtpSender(config.get().smtp, this.opts.smtpEnv, photos.directory());
    return { eventId, config, photos, emails, immich, smtp };
  }

  /**
   * Resolve the stores for a user-selected event. Unknown/missing ids fall
   * back to the server-wide default event.
   */
  forEvent(eventId?: string | null): ActiveEventServices {
    const id = eventId && this.events.has(eventId) ? eventId : this.events.defaultId();
    let svc = this.cache.get(id);
    if (!svc) {
      svc = this.build(id);
      this.cache.set(id, svc);
    }
    return svc;
  }

  /** Remove cached stores for a deleted event. */
  forget(eventId: string): void {
    this.cache.delete(eventId);
  }

  get current(): ActiveEventServices {
    return this.forEvent(null);
  }

  /** Event config with the booth-global camera settings merged in. */
  publicConfig(eventId?: string | null): PublicConfig {
    const svc = this.forEvent(eventId);
    return toPublicConfig({ ...svc.config.get(), camera: this.events.camera() });
  }

  /** Resolved Immich config (stored config merged with env overrides). */
  immichConfig(eventId?: string | null): ImmichConfig {
    return resolveImmichConfig(this.forEvent(eventId).config.get().immich, this.env);
  }

  /** Apply current Immich config/env overrides to the event's client and return it. */
  syncImmich(eventId?: string | null): ImmichClient {
    const svc = this.forEvent(eventId);
    svc.immich.updateConfig(this.immichConfig(eventId));
    return svc.immich;
  }

  /** Apply the event's latest SMTP admin settings and return the sender. */
  syncSmtp(eventId?: string | null): SmtpSender {
    const svc = this.forEvent(eventId);
    svc.smtp.updateConfig(svc.config.get().smtp);
    return svc.smtp;
  }
}
