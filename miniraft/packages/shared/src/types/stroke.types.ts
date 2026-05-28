/**
 * Drawing Domain Types
 * 
 * Types for the collaborative drawing application layer.
 * These are the application-specific types that get stored in RAFT log entries.
 */

/**
 * A point on the canvas (normalized coordinates 0-1)
 */
export interface Point {
  /** X coordinate (0 = left, 1 = right) */
  x: number;
  
  /** Y coordinate (0 = top, 1 = bottom) */
  y: number;
}

/**
 * A drawing stroke made by a user
 */
export interface Stroke {
  /** Hex color code (e.g., "#ff0000") */
  color: string;
  
  /** Stroke width in pixels */
  size: number;
  
  /** Whether this is an eraser stroke */
  erase: boolean;
  
  /** Array of points forming the stroke path */
  points: Point[];
  
  /** Optional user ID who created the stroke */
  userId?: string;
  
  /** Optional timestamp when stroke was created */
  timestamp?: number;
  
  /** Optional stroke ID for idempotency */
  id?: string;

  /** Room ID where the stroke belongs */
  roomId: string;
}

/**
 * Canvas state snapshot (for log compaction in Phase 2)
 */
export interface CanvasSnapshot {
  /** Snapshot version */
  version: number;
  
  /** All strokes up to this point */
  strokes: Stroke[];
  
  /** Index of last log entry included in this snapshot */
  lastIncludedIndex: number;
  
  /** Term of last log entry included in this snapshot */
  lastIncludedTerm: number;
  
  /** Timestamp when snapshot was created */
  timestamp: number;
}

/**
 * Drawing room metadata (for Phase 2 multi-room support)
 */
export interface Room {
  /** Unique room ID */
  id: string;
  
  /** Room name */
  name: string;
  
  /** Room owner user ID */
  ownerId: string;
  
  /** Whether room is public or private */
  isPublic: boolean;
  
  /** Creation timestamp */
  createdAt: number;
  
  /** Last activity timestamp */
  updatedAt: number;
}
