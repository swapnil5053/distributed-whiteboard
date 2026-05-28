/**
 * StrokeStateMachine
 *
 * Application-layer state machine for the drawing board.
 * Listens to RaftNode's 'entryCommitted' events and maintains
 * the authoritative list of committed strokes.
 *
 * This is the clean boundary between consensus logic and business logic.
 * RaftNode knows nothing about strokes. This class knows nothing about RAFT.
 */

import axios from 'axios';
import { createLogger } from '@distdraw/shared';
import type { LogEntry, Stroke } from '@distdraw/shared';
import type { RaftNode } from '@distdraw/raft-core';

const logger = createLogger('StrokeStateMachine');

export class StrokeStateMachine {
  private readonly strokesByRoom = new Map<string, Stroke[]>();

  constructor(
    private readonly raftNode: RaftNode<Stroke>,
    private readonly gatewayUrl: string
  ) {
    // Subscribe to committed entries from the RAFT node
    this.raftNode.on('entryCommitted', (entry: LogEntry<Stroke>) => {
      this.onEntryCommitted(entry);
    });
  }

  getStrokes(roomId: string): ReadonlyArray<Stroke> {
    return this.strokesByRoom.get(roomId) || [];
  }

  getStrokeCount(roomId?: string): number {
    if (roomId) {
      return this.strokesByRoom.get(roomId)?.length || 0;
    }
    let total = 0;
    for (const strokes of this.strokesByRoom.values()) {
      total += strokes.length;
    }
    return total;
  }

  getRooms(): string[] {
    return Array.from(this.strokesByRoom.keys());
  }

  private onEntryCommitted(entry: LogEntry<Stroke>): void {
    const stroke = entry.data;
    const roomStrokes = this.strokesByRoom.get(stroke.roomId) || [];
    roomStrokes.push(stroke);
    this.strokesByRoom.set(stroke.roomId, roomStrokes);

    logger.info(`Stroke committed`, { index: entry.index, room: stroke.roomId, roomTotal: roomStrokes.length });

    // Only the leader broadcasts to the gateway
    if (this.raftNode.getState() === 'leader') {
      this.broadcastToGateway(entry.data).catch((err: Error) => {
        logger.error('Gateway broadcast failed', { message: err.message });
      });
    }
  }

  private async broadcastToGateway(stroke: Stroke): Promise<void> {
    await axios.post(`${this.gatewayUrl}/broadcast`, { stroke }, { timeout: 800 });
    logger.info('Broadcast to gateway');
  }
}
