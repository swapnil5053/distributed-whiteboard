import fs from 'fs/promises';
import { LogEntry } from '@distdraw/shared';
import { RaftStorage } from './RaftStorage';

export class FileRaftStorage<T> implements RaftStorage<T> {
  private logFd: fs.FileHandle | null = null;

  constructor(private logPath: string, private metaPath: string) {}

  private async getLogFd(): Promise<fs.FileHandle> {
    if (!this.logFd) {
      this.logFd = await fs.open(this.logPath, 'a+');
    }
    return this.logFd;
  }

  async appendEntry(entry: LogEntry<T>): Promise<void> {
    const fd = await this.getLogFd();
    const line = JSON.stringify(entry) + '\n';
    await fd.appendFile(line);
    await fd.sync(); // Guaranteed durability via fsync
  }

  async loadLog(): Promise<LogEntry<T>[]> {
    try {
      const content = await fs.readFile(this.logPath, 'utf-8');
      return content
        .split('\n')
        .filter(line => line.trim().length > 0)
        .map(line => JSON.parse(line));
    } catch (err: any) {
      if (err.code === 'ENOENT') {
        return [];
      }
      throw err;
    }
  }

  async saveMeta(term: number, votedFor: string | null): Promise<void> {
    const data = JSON.stringify({ term, votedFor });
    const tempPath = `${this.metaPath}.${Math.random().toString(36).substring(2)}.tmp`;
    const fd = await fs.open(tempPath, 'w');
    await fd.writeFile(data);
    await fd.sync(); // Important for meta as well
    await fd.close();
    await fs.rename(tempPath, this.metaPath);
  }

  async loadMeta(): Promise<{ term: number; votedFor: string | null }> {
    try {
      const content = await fs.readFile(this.metaPath, 'utf-8');
      const data = JSON.parse(content);
      return { term: data.term, votedFor: data.votedFor };
    } catch (err: any) {
      if (err.code === 'ENOENT') {
        return { term: 0, votedFor: null };
      }
      throw err;
    }
  }

  async truncateFrom(index: number): Promise<void> {
    const log = await this.loadLog();
    if (log.length > index) {
      log.splice(index);

      // Close existing fd if open
      if (this.logFd) {
        await this.logFd.close();
        this.logFd = null;
      }

      // Rewrite the log file atomically
      const tempPath = `${this.logPath}.${Math.random().toString(36).substring(2)}.tmp`;
      const fd = await fs.open(tempPath, 'w');
      for (const entry of log) {
        await fd.appendFile(JSON.stringify(entry) + '\n');
      }
      await fd.sync();
      await fd.close();
      await fs.rename(tempPath, this.logPath);
    }
  }
}
