import fs from 'fs/promises';
import path from 'path';
import { appConfig } from '../config/app';
import {
  RoomsFileSchema,
  ParticipantsFileSchema,
  SessionsFileSchema,
  LogsFileSchema,
  BansFileSchema,
  StatisticsFileSchema,
  SettingsFileSchema,
  DEFAULT_STATS,
  DEFAULT_SETTINGS
} from '@musica/shared';

export class StorageService {
  private dataDir: string;
  private queues: Map<string, Promise<any>> = new Map();

  constructor() {
    this.dataDir = appConfig.dataDirectory;
  }

  /**
   * Initializes data directory and ensures all JSON schemas exist on disk.
   */
  public async initialize(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });

    await this.ensureFile<RoomsFileSchema>('rooms.json', { rooms: {} });
    await this.ensureFile<ParticipantsFileSchema>('participants.json', { participants: {}, roomParticipants: {} });
    await this.ensureFile<SessionsFileSchema>('sessions.json', { activeRooms: [], recoveringRooms: {} });
    await this.ensureFile<LogsFileSchema>('logs.json', { events: [] });
    await this.ensureFile<BansFileSchema>('bans.json', { bannedUsers: [] });
    await this.ensureFile<StatisticsFileSchema>('statistics.json', { statistics: DEFAULT_STATS });
    await this.ensureFile<SettingsFileSchema>('settings.json', { settings: DEFAULT_SETTINGS });

    console.log('[StorageService] JSON storage initialized successfully.');
  }

  private async ensureFile<T>(filename: string, initialData: T): Promise<void> {
    const filePath = this.getFilePath(filename);
    try {
      await fs.access(filePath);
    } catch {
      await fs.writeFile(filePath, JSON.stringify(initialData, null, 2), 'utf-8');
    }
  }

  private getFilePath(filename: string): string {
    return path.join(this.dataDir, filename);
  }

  /**
   * Serializes file access via asynchronous promise chaining to guarantee zero race conditions.
   */
  private async enqueue<T>(filename: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(filename) || Promise.resolve();
    const next = previous.then(() => operation());
    this.queues.set(
      filename,
      next.then(
        () => undefined,
        () => undefined
      )
    );
    return next;
  }

  /**
   * Read JSON file with automatic parsing and queue synchronization.
   */
  public async readJson<T>(filename: string): Promise<T> {
    return this.enqueue(filename, async () => {
      const filePath = this.getFilePath(filename);
      try {
        const content = await fs.readFile(filePath, 'utf-8');
        return JSON.parse(content || '{}') as T;
      } catch (error) {
        console.error(`[StorageService] Error reading ${filename}:`, error);
        throw error;
      }
    });
  }

  private async writeTempAndRename<T>(filePath: string, data: T): Promise<void> {
    const uniqueSuffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
    const tmpPath = `${filePath}.${uniqueSuffix}.tmp`;
    const serialized = JSON.stringify(data, null, 2);

    try {
      await fs.writeFile(tmpPath, serialized, 'utf-8');
      const maxAttempts = 6;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await fs.rename(tmpPath, filePath);
          return;
        } catch (err: any) {
          const code = err?.code;
          const retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
          if (!retryable || attempt === maxAttempts) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 15 * attempt));
        }
      }
    } catch (error) {
      try {
        await fs.unlink(tmpPath);
      } catch {
        // Ignore cleanup failure if temp file was already moved or removed
      }
      throw error;
    }
  }

  /**
   * Write JSON data using atomic temp file replacement to prevent data corruption during hard crashes.
   */
  public async writeJson<T>(filename: string, data: T): Promise<void> {
    return this.enqueue(filename, async () => {
      const filePath = this.getFilePath(filename);
      try {
        await this.writeTempAndRename(filePath, data);
      } catch (error) {
        console.error(`[StorageService] Error writing ${filename}:`, error);
        throw error;
      }
    });
  }

  /**
   * Atomic update helper to mutate existing JSON content cleanly.
   */
  public async updateJson<T>(filename: string, mutATOR: (data: T) => void | Promise<void>): Promise<T> {
    return this.enqueue(filename, async () => {
      const filePath = this.getFilePath(filename);
      const content = await fs.readFile(filePath, 'utf-8');
      const data: T = JSON.parse(content || '{}');
      await mutATOR(data);
      await this.writeTempAndRename(filePath, data);
      return data;
    });
  }
}

export const storageService = new StorageService();
