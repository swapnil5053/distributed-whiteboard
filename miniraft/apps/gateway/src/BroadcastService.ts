/**
 * BroadcastService
 *
 * Manages the set of connected WebSocket clients and broadcasts
 * committed strokes to all of them. Called by the leader replica
 * via POST /broadcast after a stroke is committed to the RAFT log.
 */

import WebSocket from 'ws';
import { createLogger } from '@distdraw/shared';
import type { Stroke, WsServerMessage } from '@distdraw/shared';

const logger = createLogger('Gateway:Broadcast');

export class BroadcastService {
  private readonly clients = new Map<WebSocket, string>();

  addClient(ws: WebSocket, roomId: string): void {
    this.clients.set(ws, roomId);
    logger.info(`Client connected to room ${roomId}`, { total: this.clients.size });
  }

  removeClient(ws: WebSocket): void {
    this.clients.delete(ws);
    logger.info(`Client disconnected`, { total: this.clients.size });
  }

  getClientCount(): number {
    return this.clients.size;
  }

  broadcastStroke(stroke: Stroke): number {
    const message: WsServerMessage = { type: 'stroke', stroke };
    const payload = JSON.stringify(message);
    let sent = 0;

    for (const [ws, roomId] of this.clients.entries()) {
      if (ws.readyState === WebSocket.OPEN && roomId === stroke.roomId) {
        ws.send(payload);
        sent++;
      }
    }

    logger.info(`Broadcast stroke to ${sent} clients in room ${stroke.roomId}`);
    return sent;
  }

  sendInit(ws: WebSocket, strokes: Stroke[]): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    const message: WsServerMessage = { type: 'init', strokes };
    ws.send(JSON.stringify(message));
    logger.info(`Sent init with ${strokes.length} strokes`);
  }

  sendError(ws: WebSocket, code: string, message: string): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    const msg: WsServerMessage = { type: 'error', code, message };
    ws.send(JSON.stringify(msg));
  }
}
