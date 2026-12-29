import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import type { VideoRecord } from '../types.js';

const indexFile = path.join(config.dataDir, 'videos.json');

class VideoStore {
  private videos = new Map<string, VideoRecord>();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor() {
    this.load();
  }

  private load() {
    try {
      const raw = fs.readFileSync(indexFile, 'utf8');
      const parsed = JSON.parse(raw) as VideoRecord[];
      if (!Array.isArray(parsed)) return;
      for (const video of parsed) {
        const file = path.join(config.uploadsDir, video.storedName);
        if (fs.existsSync(file)) this.videos.set(video.id, video);
      }
    } catch {
      // A missing or malformed index should not prevent the studio from starting.
    }
  }

  private persist(): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      try {
        const payload = JSON.stringify([...this.videos.values()], null, 2);
        const tmp = `${indexFile}.tmp-${crypto.randomUUID()}`;
        await fsp.writeFile(tmp, payload, 'utf8');
        await fsp.rename(tmp, indexFile);
      } catch (err) {
        console.error('[store] Failed to persist videos index:', err);
      }
    });
    return this.writeQueue;
  }

  add(video: VideoRecord) {
    this.videos.set(video.id, video);
    void this.persist();
  }

  get(id: string): VideoRecord | undefined {
    return this.videos.get(id);
  }

  list(): VideoRecord[] {
    return [...this.videos.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  remove(id: string): VideoRecord | undefined {
    const video = this.videos.get(id);
    if (!video) return undefined;
    this.videos.delete(id);
    void this.persist();
    void fsp.rm(path.join(config.uploadsDir, video.storedName), { force: true }).catch(() => undefined);
    if (video.thumbnailName) {
      void fsp.rm(path.join(config.thumbsDir, video.thumbnailName), { force: true }).catch(() => undefined);
    }
    return video;
  }

  async clearAllPrevious(keepId?: string) {
    const toRemove: VideoRecord[] = [];
    for (const [id, video] of this.videos.entries()) {
      if (id !== keepId) {
        toRemove.push(video);
        this.videos.delete(id);
      }
    }
    await this.persist();

    for (const video of toRemove) {
      await fsp.rm(path.join(config.uploadsDir, video.storedName), { force: true }).catch(() => undefined);
      if (video.thumbnailName) {
        await fsp.rm(path.join(config.thumbsDir, video.thumbnailName), { force: true }).catch(() => undefined);
      }
    }
  }

  async clearAll() {
    return this.clearAllPrevious(undefined);
  }
}

export const videoStore = new VideoStore();
