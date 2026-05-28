/**
 * RAFT Consensus Protocol Types
 * 
 * These types define the core RAFT state machine and RPC messages.
 * They are intentionally generic and decoupled from any specific application logic.
 */

/**
 * The three possible states a RAFT node can be in
 */
export enum RaftState {
  FOLLOWER = 'follower',
  CANDIDATE = 'candidate',
  LEADER = 'leader',
}

/**
 * Configuration for a RAFT node
 */
export interface RaftConfig {
  /** Unique identifier for this node */
  nodeId: string;
  
  /** List of peer node IDs (excluding self) */
  peers: string[];
  
  /** Minimum election timeout in milliseconds */
  electionTimeoutMin: number;
  
  /** Maximum election timeout in milliseconds */
  electionTimeoutMax: number;
  
  /** Heartbeat interval in milliseconds */
  heartbeatInterval: number;
  
  /** Maximum number of entries to send in a single AppendEntries RPC */
  maxEntriesPerRequest?: number;
}

/**
 * A single entry in the replicated log
 * Generic type T allows for any application-specific data
 */
export interface LogEntry<T = unknown> {
  /** Term when entry was received by leader */
  term: number;
  
  /** Position in the log (0-indexed) */
  index: number;
  
  /** Application-specific data to be replicated */
  data: T;
  
  /** Optional timestamp for debugging/monitoring */
  timestamp?: number;
}

/**
 * RequestVote RPC - Invoked by candidates to gather votes
 */
export interface VoteRequest {
  /** Candidate's term */
  term: number;
  
  /** Candidate requesting vote */
  candidateId: string;
  
  /** Index of candidate's last log entry */
  lastLogIndex: number;
  
  /** Term of candidate's last log entry */
  lastLogTerm: number;
}

/**
 * RequestVote RPC Response
 */
export interface VoteResponse {
  /** Current term, for candidate to update itself */
  term: number;
  
  /** True means candidate received vote */
  voteGranted: boolean;
  
  /** Optional reason for vote denial (for debugging) */
  reason?: string;
}

/**
 * AppendEntries RPC - Invoked by leader to replicate log entries
 * Also used as heartbeat when entries array is empty
 */
export interface AppendEntriesRequest<T = unknown> {
  /** Leader's term */
  term: number;
  
  /** So follower can redirect clients */
  leaderId: string;
  
  /** Index of log entry immediately preceding new ones */
  prevLogIndex: number;
  
  /** Term of prevLogIndex entry */
  prevLogTerm: number;
  
  /** Log entries to store (empty for heartbeat) */
  entries: LogEntry<T>[];
  
  /** Leader's commitIndex */
  leaderCommit: number;
}

/**
 * AppendEntries RPC Response
 */
export interface AppendEntriesResponse {
  /** Current term, for leader to update itself */
  term: number;
  
  /** True if follower contained entry matching prevLogIndex and prevLogTerm */
  success: boolean;
  
  /** Follower's log length (for leader to optimize catch-up) */
  logLength?: number;
  
  /** Index of highest log entry known to be replicated on this server */
  matchIndex?: number;
  
  /** Optional conflict information for faster log backtracking */
  conflictTerm?: number;
  conflictIndex?: number;
}

/**
 * Heartbeat RPC - Simplified AppendEntries for keepalive
 * Separate type for clarity, though protocol-wise it's the same as AppendEntries with empty entries
 */
export interface HeartbeatRequest {
  /** Leader's term */
  term: number;
  
  /** Leader's ID */
  leaderId: string;
  
  /** Leader's commitIndex */
  commitIndex: number;
}

/**
 * Heartbeat RPC Response
 */
export interface HeartbeatResponse {
  /** Current term */
  term: number;
  
  /** True if follower is healthy */
  success: boolean;
  
  /** Follower's log length (to detect if sync needed) */
  logLength: number;
}

/**
 * Sync Log RPC - Custom RPC for efficient catch-up of lagging followers
 * Not part of standard RAFT but useful for production systems
 */
export interface SyncLogRequest<T = unknown> {
  /** Leader's term */
  term: number;
  
  /** Leader's ID */
  leaderId: string;
  
  /** Entries to sync */
  entries: LogEntry<T>[];
  
  /** Leader's commitIndex after sync */
  commitIndex: number;
}

/**
 * Sync Log RPC Response
 */
export interface SyncLogResponse {
  /** Current term */
  term: number;
  
  /** True if sync successful */
  success: boolean;
  
  /** Follower's log length after sync */
  logLength: number;
}

/**
 * Metadata about the RAFT cluster state
 */
export interface RaftStatus {
  /** Node ID */
  nodeId: string;
  
  /** Current state */
  state: RaftState;
  
  /** Current term */
  term: number;
  
  /** Current leader (null if unknown) */
  leaderId: string | null;
  
  /** Total log entries */
  logLength: number;
  
  /** Highest committed index */
  commitIndex: number;
  
  /** Highest applied index */
  lastApplied: number;
  
  /** Peer IDs */
  peers: string[];
}

/**
 * Result of attempting to append an entry as a client
 */
export interface AppendResult {
  /** Whether the append was successful */
  success: boolean;
  
  /** Index where entry was stored (if successful) */
  index?: number;
  
  /** Current leader ID (if this node is not leader) */
  leaderId?: string;
  
  /** Error message (if failed) */
  error?: string;
}
