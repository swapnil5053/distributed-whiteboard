import { LogEntry } from '@distdraw/shared';
import { RaftStorage } from './RaftStorage';

export class InMemoryRaftStorage<T> implements RaftStorage<T> {
  private log: LogEntry<T>[] = [];
  private term = 0;
  private votedFor: string | null = null;

  async appendEntry(entry: LogEntry<T>): Promise<void> {
    this.log.push(entry);
  }

  async loadLog(): Promise<LogEntry<T>[]> {
    return [...this.log];
  }

  async saveMeta(term: number, votedFor: string | null): Promise<void> {
    this.term = term;
    this.votedFor = votedFor;
  }

  async loadMeta(): Promise<{ term: number; votedFor: string | null }> {
    return { term: this.term, votedFor: this.votedFor };
  }

  async truncateFrom(index: number): Promise<void> {
    if (this.log.length > index) {
      this.log.splice(index);
    }
  }
}
