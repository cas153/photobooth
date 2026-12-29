import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import type { EmailQueueEntry, EmailStatus } from '@photobooth/shared';
import { readJsonFile, writeJsonAtomic } from '../lib/json-file.js';

const QUEUE_FILE = 'email-queue.json';

/** Input/output contract for the durable email queue module. */
export interface EmailQueueStore {
  list(): EmailQueueEntry[];
  enqueue(photoId: string, photoFile: string, email: string): EmailQueueEntry;
  mark(id: string, status: EmailStatus, lastError?: string): EmailQueueEntry | undefined;
  pending(): EmailQueueEntry[];
  path(): string;
}

/**
 * Durable email→photo queue (data/email-queue.json), per requirements:
 * "This mapping of email to photo will be saved in a json file on device
 * for later sending." Entries are persisted BEFORE delivery is attempted,
 * so a crash or offline kiosk never loses a guest's photo request.
 */
export class EmailQueue implements EmailQueueStore {
  private readonly file: string;
  private entries: EmailQueueEntry[];

  constructor(dataDir: string) {
    this.file = resolve(dataDir, QUEUE_FILE);
    this.entries = readJsonFile<EmailQueueEntry[]>(this.file, [], () =>
      console.error('[email-queue] corrupt queue file, starting empty'),
    );
  }

  private persist(): void {
    writeJsonAtomic(this.file, this.entries);
  }

  list(): EmailQueueEntry[] {
    return [...this.entries];
  }

  /** Idempotent per (photoId, email): re-requesting updates the entry. */
  enqueue(photoId: string, photoFile: string, email: string): EmailQueueEntry {
    const now = new Date().toISOString();
    const normalized = email.trim().toLowerCase();
    const existing = this.entries.find((e) => e.photoId === photoId && e.email === normalized);
    if (existing) {
      existing.status = 'queued';
      existing.updatedAt = now;
      existing.lastError = undefined;
      this.persist();
      return existing;
    }
    const entry: EmailQueueEntry = {
      id: `q_${createHash('sha256').update(`${photoId}:${normalized}:${now}`).digest('hex').slice(0, 16)}`,
      photoId,
      photoFile,
      email: normalized,
      status: 'queued',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.entries.push(entry);
    this.persist();
    return entry;
  }

  mark(id: string, status: EmailStatus, lastError?: string): EmailQueueEntry | undefined {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return undefined;
    entry.status = status;
    entry.updatedAt = new Date().toISOString();
    if (status === 'sending') entry.attempts += 1;
    entry.lastError = lastError;
    this.persist();
    return entry;
  }

  pending(): EmailQueueEntry[] {
    return this.entries.filter((e) => e.status === 'queued' || e.status === 'failed');
  }

  path(): string {
    return this.file;
  }
}
