import { LogEntry } from '@distdraw/shared';

export interface RaftStorage<T> {
  appendEntry(entry: LogEntry<T>): Promise<void>;
  loadLog(): Promise<LogEntry<T>[]>;
  saveMeta(term: number, votedFor: string | null): Promise<void>;
  loadMeta(): Promise<{ term: number; votedFor: string | null }>;
  truncateFrom(index: number): Promise<void>;
}
