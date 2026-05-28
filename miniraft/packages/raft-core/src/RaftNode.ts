import { EventEmitter } from 'events';
import {
  RaftState,
  RaftConfig,
  LogEntry,
  VoteRequest,
  VoteResponse,
  AppendEntriesRequest,
  AppendEntriesResponse,
  HeartbeatRequest,
  HeartbeatResponse,
  SyncLogRequest,
  SyncLogResponse,
  RaftStatus,
  AppendResult,
} from '@distdraw/shared';
import { TimerService } from '@distdraw/shared';
import { createLogger } from '@distdraw/shared';
import { RaftLog } from './RaftLog';
import { RaftTransport } from './RaftTransport';
import { RaftStorage } from './storage/RaftStorage';

export interface RaftNodeEvents<T> {
  stateChange: (oldState: RaftState, newState: RaftState, term: number) => void;
  leaderElected: (leaderId: string, term: number) => void;
  entryCommitted: (entry: LogEntry<T>) => void;
}

declare interface RaftNode<T> {
  on<K extends keyof RaftNodeEvents<T>>(event: K, listener: RaftNodeEvents<T>[K]): this;
  emit<K extends keyof RaftNodeEvents<T>>(
    event: K,
    ...args: Parameters<RaftNodeEvents<T>[K]>
  ): boolean;
}

class RaftNode<T = unknown> extends EventEmitter {
  private currentTerm = 0;
  private votedFor: string | null = null;
  private readonly log: RaftLog<T>;

  private state: RaftState = RaftState.FOLLOWER;
  private commitIndex = -1;
  private lastApplied = -1;
  private leaderId: string | null = null;

  private nextIndex = new Map<string, number>();
  private matchIndex = new Map<string, number>();

  private readonly logger;

  constructor(
    private readonly config: RaftConfig,
    private readonly transport: RaftTransport<T>,
    private readonly timer: TimerService,
    private readonly storage?: RaftStorage<T>
  ) {
    super();
    this.log = new RaftLog<T>();
    this.logger = createLogger(`RAFT:${config.nodeId}`);
    this.logger.info(`Node initialized`, { peers: config.peers });
  }

  getState(): RaftState { return this.state; }
  getTerm(): number { return this.currentTerm; }
  getLeaderId(): string | null { return this.leaderId; }
  getNodeId(): string { return this.config.nodeId; }
  getCommitIndex(): number { return this.commitIndex; }
  getLog(): ReadonlyArray<LogEntry<T>> { return this.log.getAll(); }

  getStatus(): RaftStatus {
    return {
      nodeId: this.config.nodeId,
      state: this.state,
      term: this.currentTerm,
      leaderId: this.leaderId,
      logLength: this.log.length,
      commitIndex: this.commitIndex,
      lastApplied: this.lastApplied,
      peers: this.config.peers,
    };
  }

  async start(): Promise<void> {
    if (this.storage) {
      this.logger.info('Loading state from storage');
      const meta = await this.storage.loadMeta();
      this.currentTerm = meta.term;
      this.votedFor = meta.votedFor;
      const logEntries = await this.storage.loadLog();
      this.log.syncEntries(logEntries);
    }
    
    this.logger.info('Starting — scheduling election timeout');
    this.timer.scheduleElectionTimeout(() => this.onElectionTimeout());
  }

  stop(): void {
    this.timer.cancelElectionTimeout();
    this.timer.stopHeartbeat();
    this.logger.info('Stopped');
  }

  onElectionTimeout(): void {
    if (this.state === RaftState.LEADER) return;
    this.startElection().catch(e => this.logger.error('startElection error', e));
  }

  onHeartbeatTick(): void {
    if (this.state !== RaftState.LEADER) return;
    this.sendHeartbeats();
  }

  async appendEntry(data: T): Promise<AppendResult> {
    if (this.state !== RaftState.LEADER) {
      return { success: false, leaderId: this.leaderId ?? undefined, error: 'not leader' };
    }

    const entry = this.log.append(this.currentTerm, data);
    if (this.storage) {
      await this.storage.appendEntry(entry);
    }
    this.logger.info(`Appending entry`, { index: entry.index, term: entry.term });

    const committed = await this.replicateEntry(entry);
    if (committed) {
      this.commitIndex = entry.index;
      this.lastApplied = entry.index;
      this.logger.info(`Entry committed`, { index: entry.index });
      this.emit('entryCommitted', entry);
      return { success: true, index: entry.index };
    }

    this.logger.warn(`Replication failed — not enough acks`, { index: entry.index });
    return { success: false, error: 'replication failed — not enough acknowledgements' };
  }

  async handleVoteRequest(request: VoteRequest): Promise<VoteResponse> {
    const { term, candidateId, lastLogIndex, lastLogTerm } = request;

    if (term > this.currentTerm) {
      await this.becomeFollower(term, null);
    }

    const logOk = this.log.isAtLeastAsUpToDate(lastLogIndex, lastLogTerm);
    const termOk = term >= this.currentTerm;
    const voteAvailable = this.votedFor === null || this.votedFor === candidateId;
    const voteGranted = termOk && voteAvailable && logOk;

    if (voteGranted) {
      this.votedFor = candidateId;
      this.currentTerm = term;
      if (this.storage) {
        await this.storage.saveMeta(this.currentTerm, this.votedFor);
      }
      this.timer.scheduleElectionTimeout(() => this.onElectionTimeout());
      this.logger.info(`Voted for ${candidateId}`, { term });
    } else {
      this.logger.debug(`Denied vote for ${candidateId}`, { term, termOk, voteAvailable, logOk });
    }

    return {
      term: this.currentTerm,
      voteGranted,
      reason: voteGranted ? undefined : !termOk ? 'stale term' : !voteAvailable ? `already voted for ${this.votedFor}` : 'log not up to date',
    };
  }

  async handleAppendEntries(request: AppendEntriesRequest<T>): Promise<AppendEntriesResponse> {
    const { term, leaderId, prevLogIndex, prevLogTerm, entries, leaderCommit } = request;

    if (term < this.currentTerm) {
      return { term: this.currentTerm, success: false };
    }

    await this.becomeFollower(term, leaderId);

    let logOk = true;
    if (prevLogIndex >= 0) {
      const prevEntry = this.log.getEntry(prevLogIndex);
      if (!prevEntry || prevEntry.term !== prevLogTerm) {
        logOk = false;
      }
    }

    if (!logOk) {
      this.logger.warn(`AppendEntries consistency check failed`, { prevLogIndex, prevLogTerm, myLogLength: this.log.length });
      return {
        term: this.currentTerm,
        success: false,
        logLength: this.log.length,
        conflictIndex: Math.min(prevLogIndex, this.log.length),
      };
    }

    if (this.storage && entries.length > 0) {
      let truncated = false;
      for (const entry of entries) {
        const existing = this.log.getEntry(entry.index);
        if (existing && existing.term !== entry.term) {
          await this.storage.truncateFrom(entry.index);
          truncated = true;
          break;
        }
      }
      for (const entry of entries) {
        const existing = this.log.getEntry(entry.index);
        if (truncated || !existing || existing.term !== entry.term) {
          await this.storage.appendEntry(entry);
        }
      }
    }

    this.log.reconcile(prevLogIndex, prevLogTerm, entries);

    if (leaderCommit > this.commitIndex) {
      const newCommit = Math.min(leaderCommit, this.log.lastIndex);
      this.advanceCommitIndex(newCommit);
    }

    return {
      term: this.currentTerm,
      success: true,
      matchIndex: this.log.lastIndex,
      logLength: this.log.length,
    };
  }

  async handleHeartbeat(request: HeartbeatRequest): Promise<HeartbeatResponse> {
    const { term, leaderId, commitIndex: leaderCommit } = request;

    if (term < this.currentTerm) {
      return { term: this.currentTerm, success: false, logLength: this.log.length };
    }

    if (term > this.currentTerm || this.state !== RaftState.FOLLOWER) {
      await this.becomeFollower(term, leaderId);
    } else {
      this.leaderId = leaderId;
      this.timer.scheduleElectionTimeout(() => this.onElectionTimeout());
    }

    if (leaderCommit > this.commitIndex) {
      const newCommit = Math.min(leaderCommit, this.log.lastIndex);
      this.advanceCommitIndex(newCommit);
    }

    return { term: this.currentTerm, success: true, logLength: this.log.length };
  }

  async handleSyncLog(request: SyncLogRequest<T>): Promise<SyncLogResponse> {
    const { term, leaderId, entries, commitIndex: newCommit } = request;

    if (term < this.currentTerm) {
      return { term: this.currentTerm, success: false, logLength: this.log.length };
    }

    await this.becomeFollower(term, leaderId);
    
    if (this.storage && entries.length > 0) {
      let truncateIdx = entries[0].index;
      await this.storage.truncateFrom(truncateIdx);
      for (const entry of entries) {
        await this.storage.appendEntry(entry);
      }
    }
    
    this.log.syncEntries(entries);

    if (newCommit > this.commitIndex) {
      this.advanceCommitIndex(newCommit);
    }

    this.logger.info(`Sync complete`, { logLength: this.log.length, commitIndex: this.commitIndex });
    return { term: this.currentTerm, success: true, logLength: this.log.length };
  }

  private async becomeFollower(term: number, newLeaderId: string | null): Promise<void> {
    const oldState = this.state;
    this.state = RaftState.FOLLOWER;
    
    const termChanged = this.currentTerm !== term;
    this.currentTerm = term;
    this.votedFor = null;
    this.leaderId = newLeaderId;
    
    if (termChanged && this.storage) {
      await this.storage.saveMeta(this.currentTerm, this.votedFor);
    }
    
    this.timer.stopHeartbeat();
    this.timer.scheduleElectionTimeout(() => this.onElectionTimeout());

    if (oldState !== RaftState.FOLLOWER) {
      this.logger.info(`→ FOLLOWER`, { term, leaderId: newLeaderId });
      this.emit('stateChange', oldState, RaftState.FOLLOWER, term);
    }
  }

  private becomeLeader(): void {
    const oldState = this.state;
    this.state = RaftState.LEADER;
    this.leaderId = this.config.nodeId;
    this.timer.cancelElectionTimeout();

    for (const peer of this.config.peers) {
      this.nextIndex.set(peer, this.log.length);
      this.matchIndex.set(peer, -1);
    }

    this.timer.startHeartbeat(() => this.onHeartbeatTick());
    this.sendHeartbeats();

    this.logger.info(`→ LEADER`, { term: this.currentTerm });
    this.emit('stateChange', oldState, RaftState.LEADER, this.currentTerm);
    this.emit('leaderElected', this.config.nodeId, this.currentTerm);
  }

  private async startElection(): Promise<void> {
    if (this.state === RaftState.LEADER) return;

    const oldState = this.state;
    this.state = RaftState.CANDIDATE;
    this.currentTerm += 1;
    this.votedFor = this.config.nodeId;
    let votes = 1;

    if (this.storage) {
      await this.storage.saveMeta(this.currentTerm, this.votedFor);
    }

    this.logger.info(`Starting election`, { term: this.currentTerm });
    this.emit('stateChange', oldState, RaftState.CANDIDATE, this.currentTerm);

    this.timer.scheduleElectionTimeout(() => this.onElectionTimeout());

    const request: VoteRequest = {
      term: this.currentTerm,
      candidateId: this.config.nodeId,
      lastLogIndex: this.log.lastIndex,
      lastLogTerm: this.log.lastTerm,
    };

    const votePromises = this.config.peers.map(async (peerId) => {
      try {
        const response = await this.transport.sendVoteRequest(peerId, request);
        if (response.voteGranted) {
          votes++;
          this.logger.info(`Vote received from ${peerId}`, { votes, term: this.currentTerm });
        } else if (response.term > this.currentTerm) {
          await this.becomeFollower(response.term, null);
        }
      } catch {
        this.logger.debug(`No vote response from ${peerId}`);
      }
    });

    Promise.allSettled(votePromises).then(() => {
      if (this.state !== RaftState.CANDIDATE) return;

      const majority = Math.floor((this.config.peers.length + 1) / 2) + 1;
      if (votes >= majority) {
        this.becomeLeader();
      } else {
        this.logger.warn(`Lost election`, { votes, needed: majority });
        this.becomeFollower(this.currentTerm, null).catch(e => this.logger.error('Failed to become follower', e));
      }
    });
  }

  private async replicateEntry(entry: LogEntry<T>): Promise<boolean> {
    let acks = 1;

    const replicatePromises = this.config.peers.map(async (peerId) => {
      try {
        const prevIndex = entry.index - 1;
        const prevTerm = this.log.getTermAt(prevIndex);

        const request: AppendEntriesRequest<T> = {
          term: this.currentTerm,
          leaderId: this.config.nodeId,
          prevLogIndex: prevIndex,
          prevLogTerm: prevTerm,
          entries: [entry],
          leaderCommit: this.commitIndex,
        };

        const response = await this.transport.sendAppendEntries(peerId, request);

        if (response.success) {
          acks++;
          this.matchIndex.set(peerId, entry.index);
          this.nextIndex.set(peerId, entry.index + 1);
          this.logger.debug(`AppendEntries ACK from ${peerId}`, { acks });
        } else if (response.term > this.currentTerm) {
          await this.becomeFollower(response.term, null);
        }
      } catch {
        this.logger.warn(`AppendEntries failed for ${peerId}`);
      }
    });

    await Promise.allSettled(replicatePromises);

    const majority = Math.floor((this.config.peers.length + 1) / 2) + 1;
    return acks >= majority;
  }

  private sendHeartbeats(): void {
    if (this.state !== RaftState.LEADER) return;

    for (const peerId of this.config.peers) {
      const request: HeartbeatRequest = {
        term: this.currentTerm,
        leaderId: this.config.nodeId,
        commitIndex: this.commitIndex,
      };

      this.transport
        .sendHeartbeat(peerId, request)
        .then((response) => {
          if (response.term > this.currentTerm) {
            this.logger.warn(`Higher term from ${peerId} — stepping down`);
            this.becomeFollower(response.term, null).catch(() => {});
            return;
          }

          const followerLogLength = response.logLength;
          if (followerLogLength < this.commitIndex + 1) {
            this.logger.info(`${peerId} is behind — syncing`, { followerLogLength, leaderCommit: this.commitIndex + 1 });
            this.syncFollower(peerId, followerLogLength - 1);
          }
        })
        .catch(() => {
          this.logger.debug(`Heartbeat failed for ${peerId}`);
        });
    }
  }

  private syncFollower(peerId: string, fromIndex: number): void {
    const missing = this.log
      .getAll()
      .filter((e) => e.index > fromIndex && e.index <= this.commitIndex);

    if (missing.length === 0) return;

    const request: SyncLogRequest<T> = {
      term: this.currentTerm,
      leaderId: this.config.nodeId,
      entries: missing as LogEntry<T>[],
      commitIndex: this.commitIndex,
    };

    this.transport
      .sendSyncLog(peerId, request)
      .then((response) => {
        this.logger.info(`Synced ${missing.length} entries to ${peerId}`, { newLogLength: response.logLength });
      })
      .catch(() => {
        this.logger.warn(`Sync failed for ${peerId}`);
      });
  }

  private advanceCommitIndex(newIndex: number): void {
    for (let i = this.commitIndex + 1; i <= newIndex; i++) {
      const entry = this.log.getEntry(i);
      if (entry) {
        this.lastApplied = i;
        this.emit('entryCommitted', entry);
      }
    }
    this.commitIndex = newIndex;
  }
}

export { RaftNode };
