/**
 * RaftTransport Interface
 *
 * The pure interface that RaftNode uses to communicate with peers.
 * The actual implementation (HTTP, gRPC, in-memory) is injected at startup.
 * This is the key seam that makes RaftNode transport-agnostic and testable.
 */

import {
  VoteRequest,
  VoteResponse,
  AppendEntriesRequest,
  AppendEntriesResponse,
  HeartbeatRequest,
  HeartbeatResponse,
  SyncLogRequest,
  SyncLogResponse,
} from '@distdraw/shared';

export interface RaftTransport<T = unknown> {
  sendVoteRequest(peerId: string, request: VoteRequest): Promise<VoteResponse>;

  sendAppendEntries(
    peerId: string,
    request: AppendEntriesRequest<T>
  ): Promise<AppendEntriesResponse>;

  sendHeartbeat(peerId: string, request: HeartbeatRequest): Promise<HeartbeatResponse>;

  sendSyncLog(peerId: string, request: SyncLogRequest<T>): Promise<SyncLogResponse>;
}
