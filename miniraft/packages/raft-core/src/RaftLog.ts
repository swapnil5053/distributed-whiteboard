/**
 * RaftLog
 *
 * Manages the replicated log. Encapsulates all log operations so the
 * main RaftNode class stays focused on consensus logic.
 *
 * The log is 0-indexed internally. Index -1 means "before the log starts"
 * (used for prevLogIndex when a follower has an empty log).
 */

import { LogEntry } from '@distdraw/shared';

export class RaftLog<T = unknown> {
  private entries: LogEntry<T>[] = [];

  // ─── Reads ──────────────────────────────────────────────────────────────────

  get length(): number {
    return this.entries.length;
  }

  get lastIndex(): number {
    return this.entries.length - 1;
  }

  get lastTerm(): number {
    if (this.entries.length === 0) return 0;
    return this.entries[this.entries.length - 1].term;
  }

  getEntry(index: number): LogEntry<T> | undefined {
    return this.entries[index];
  }

  getTermAt(index: number): number {
    if (index < 0) return 0;
    return this.entries[index]?.term ?? 0;
  }

  /** Returns all entries from startIndex (inclusive) to end */
  getFrom(startIndex: number): LogEntry<T>[] {
    return this.entries.slice(startIndex);
  }

  /** Returns all entries up to and including endIndex */
  getUpTo(endIndex: number): LogEntry<T>[] {
    return this.entries.slice(0, endIndex + 1);
  }

  getAll(): ReadonlyArray<LogEntry<T>> {
    return this.entries;
  }

  // ─── Writes ─────────────────────────────────────────────────────────────────

  /**
   * Append a new entry. Called by the leader when it receives a client write.
   * Returns the index where the entry was stored.
   */
  append(term: number, data: T): LogEntry<T> {
    const entry: LogEntry<T> = {
      term,
      index: this.entries.length,
      data,
      timestamp: Date.now(),
    };
    this.entries.push(entry);
    return entry;
  }

  /**
   * Reconcile follower log with leader's entries.
   * Truncates any conflicting entries then appends new ones.
   * This is the core of the AppendEntries consistency check.
   */
  reconcile(prevLogIndex: number, prevLogTerm: number, newEntries: LogEntry<T>[]): boolean {
    // Consistency check: prevLogIndex entry must match prevLogTerm
    if (prevLogIndex >= 0) {
      const prevEntry = this.entries[prevLogIndex];
      if (!prevEntry || prevEntry.term !== prevLogTerm) {
        return false;
      }
    }

    // Append new entries, removing any conflicts
    for (const entry of newEntries) {
      const existing = this.entries[entry.index];
      if (existing && existing.term !== entry.term) {
        // Conflict: truncate from this point forward
        this.entries.splice(entry.index);
      }
      if (!this.entries[entry.index]) {
        this.entries.push(entry);
      }
    }

    return true;
  }

  /**
   * Bulk-insert entries for catch-up sync.
   * Overwrites any existing entry at the same index.
   */
  syncEntries(entries: LogEntry<T>[]): void {
    for (const entry of entries) {
      if (this.entries.length <= entry.index) {
        this.entries.push(entry);
      } else {
        this.entries[entry.index] = entry;
      }
    }
  }

  /**
   * Check if a candidate's log is at least as up-to-date as ours.
   * RAFT §5.4.1: compare last log term first, then last log index.
   */
  isAtLeastAsUpToDate(candidateLastIndex: number, candidateLastTerm: number): boolean {
    if (candidateLastTerm !== this.lastTerm) {
      return candidateLastTerm > this.lastTerm;
    }
    return candidateLastIndex >= this.lastIndex;
  }
}
