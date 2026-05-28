/**
 * Zod Schemas for RAFT Protocol Messages
 *
 * Used to validate all incoming RPC payloads at the HTTP boundary.
 * Prevents malformed data from corrupting consensus state.
 */

import { z } from 'zod';

export const VoteRequestSchema = z.object({
  term: z.number().int().nonnegative(),
  candidateId: z.string().min(1),
  lastLogIndex: z.number().int().min(-1),
  lastLogTerm: z.number().int().nonnegative(),
});

export const AppendEntriesRequestSchema = z.object({
  term: z.number().int().nonnegative(),
  leaderId: z.string().min(1),
  prevLogIndex: z.number().int().min(-1),
  prevLogTerm: z.number().int().nonnegative(),
  entries: z.array(
    z.object({
      term: z.number().int().nonnegative(),
      index: z.number().int().nonnegative(),
      data: z.unknown(),
      timestamp: z.number().optional(),
    })
  ),
  leaderCommit: z.number().int().min(-1),
});

export const HeartbeatRequestSchema = z.object({
  term: z.number().int().nonnegative(),
  leaderId: z.string().min(1),
  commitIndex: z.number().int().min(-1),
});

export const SyncLogRequestSchema = z.object({
  term: z.number().int().nonnegative(),
  leaderId: z.string().min(1),
  entries: z.array(
    z.object({
      term: z.number().int().nonnegative(),
      index: z.number().int().nonnegative(),
      data: z.unknown(),
      timestamp: z.number().optional(),
    })
  ),
  commitIndex: z.number().int().min(-1),
});

export type VoteRequestInput = z.infer<typeof VoteRequestSchema>;
export type AppendEntriesRequestInput = z.infer<typeof AppendEntriesRequestSchema>;
export type HeartbeatRequestInput = z.infer<typeof HeartbeatRequestSchema>;
export type SyncLogRequestInput = z.infer<typeof SyncLogRequestSchema>;
