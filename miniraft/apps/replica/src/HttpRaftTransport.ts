/**
 * HttpRaftTransport
 *
 * Concrete implementation of RaftTransport using HTTP/axios.
 * This is the only file in the replica that knows about HTTP.
 * RaftNode itself stays completely transport-agnostic.
 */

import axios from 'axios';
import type { RaftTransport } from '@distdraw/raft-core';
import type {
  VoteRequest,
  VoteResponse,
  AppendEntriesRequest,
  AppendEntriesResponse,
  HeartbeatRequest,
  HeartbeatResponse,
  SyncLogRequest,
  SyncLogResponse,
  Stroke,
} from '@distdraw/shared';
import { createLogger, raftRpcSentCounter } from '@distdraw/shared';

const logger = createLogger('HttpRaftTransport');

export class HttpRaftTransport implements RaftTransport<Stroke> {
  private latencyMs = 0;
  private dropRate = 0;

  constructor(private readonly replicaId: string, private readonly peerUrls: Map<string, string>) {}

  setChaosConfig(latencyMs: number, dropRate: number): void {
    this.latencyMs = latencyMs;
    this.dropRate = dropRate;
    logger.info(`Chaos config updated`, { latencyMs, dropRate });
  }

  private async applyChaos(): Promise<void> {
    if (this.dropRate > 0 && Math.random() < this.dropRate) {
      throw new Error('Chaos: Message dropped');
    }
    if (this.latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
    }
  }

  async sendVoteRequest(peerId: string, request: VoteRequest): Promise<VoteResponse> {
    await this.applyChaos();
    raftRpcSentCounter.inc({ node_id: this.replicaId, type: 'vote' });
    const url = this.getUrl(peerId);
    const res = await axios.post<VoteResponse>(`${url}/raft/request-vote`, request, {
      timeout: 400,
    });
    return res.data;
  }

  async sendAppendEntries(
    peerId: string,
    request: AppendEntriesRequest<Stroke>
  ): Promise<AppendEntriesResponse> {
    await this.applyChaos();
    raftRpcSentCounter.inc({ node_id: this.replicaId, type: 'append' });
    const url = this.getUrl(peerId);
    const res = await axios.post<AppendEntriesResponse>(`${url}/raft/append-entries`, request, {
      timeout: 600,
    });
    return res.data;
  }

  async sendHeartbeat(peerId: string, request: HeartbeatRequest): Promise<HeartbeatResponse> {
    await this.applyChaos();
    raftRpcSentCounter.inc({ node_id: this.replicaId, type: 'heartbeat' });
    const url = this.getUrl(peerId);
    const res = await axios.post<HeartbeatResponse>(`${url}/raft/heartbeat`, request, {
      timeout: 300,
    });
    return res.data;
  }

  async sendSyncLog(peerId: string, request: SyncLogRequest<Stroke>): Promise<SyncLogResponse> {
    await this.applyChaos();
    raftRpcSentCounter.inc({ node_id: this.replicaId, type: 'sync' });
    const url = this.getUrl(peerId);
    const res = await axios.post<SyncLogResponse>(`${url}/raft/sync-log`, request, {
      timeout: 1000,
    });
    return res.data;
  }

  private getUrl(peerId: string): string {
    const url = this.peerUrls.get(peerId);
    if (!url) {
      logger.error(`Unknown peer: ${peerId}`);
      throw new Error(`Unknown peer: ${peerId}`);
    }
    return url;
  }
}
