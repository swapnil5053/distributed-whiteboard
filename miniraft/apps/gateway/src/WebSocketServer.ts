/**
 * WebSocketServer
 *
 * Handles browser WebSocket connections. On connect, sends the current
 * canvas state. On message, validates and forwards strokes to the leader.
 */

import WebSocket, { WebSocketServer as WSSServer } from 'ws';
import http from 'http';
import axios from 'axios';
import { createLogger } from '@distdraw/shared';
import { WsClientMessageSchema } from '@distdraw/shared';
import type { ReplicaLogResponse, ReplicaStrokeResponse } from '@distdraw/shared';
import { BroadcastService } from './BroadcastService';
import { LeaderDiscovery } from './LeaderDiscovery';

const logger = createLogger('Gateway:WS');

const MAX_FORWARD_ATTEMPTS = 5;
const RETRY_DELAY_MS = 200;

export class WebSocketServer {
  private readonly wss: WSSServer;

  constructor(
    server: http.Server,
    private readonly broadcast: BroadcastService,
    private readonly discovery: LeaderDiscovery,
    private readonly replicas: Map<string, string>
  ) {
    this.wss = new WSSServer({ server });
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    logger.info('WebSocket server attached');
  }

  private onConnection(ws: WebSocket, req: http.IncomingMessage): void {
    const url = new URL(req.url || '/', 'http://localhost');
    const roomId = url.searchParams.get('room') || 'main';

    this.broadcast.addClient(ws, roomId);
    this.sendCurrentState(ws, roomId);

    ws.on('message', (data) => this.onMessage(ws, data));
    ws.on('close', () => this.broadcast.removeClient(ws));
    ws.on('error', (err) => {
      logger.error('WebSocket error', { message: err.message });
      this.broadcast.removeClient(ws);
    });
  }

  private onMessage(ws: WebSocket, data: WebSocket.RawData): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data.toString());
    } catch {
      this.broadcast.sendError(ws, 'PARSE_ERROR', 'Invalid JSON');
      return;
    }

    const result = WsClientMessageSchema.safeParse(parsed);
    if (!result.success) {
      this.broadcast.sendError(ws, 'VALIDATION_ERROR', result.error.message);
      return;
    }

    const msg = result.data;
    if (msg.type === 'stroke') {
      this.forwardStroke(msg.stroke).catch((err: Error) => {
        logger.error('Failed to forward stroke', { message: err.message });
      });
    } else if (msg.type === 'sync') {
      this.sendCurrentState(ws, msg.roomId).catch((err: Error) => {
        logger.error('Failed to sync state', { message: err.message });
      });
    }
    // ping/pong handled implicitly by ws library
  }

  private async forwardStroke(stroke: unknown): Promise<void> {
    for (let attempt = 0; attempt < MAX_FORWARD_ATTEMPTS; attempt++) {
      const leaderUrl = this.discovery.getLeaderUrl();

      if (!leaderUrl) {
        logger.warn(`No leader available — attempt ${attempt + 1}`);
        await sleep(RETRY_DELAY_MS);
        continue;
      }

      try {
        await axios.post<ReplicaStrokeResponse>(
          `${leaderUrl}/stroke`,
          { stroke },
          { timeout: 1000 }
        );
        return;
      } catch (err) {
        logger.warn(`Failed to reach leader — attempt ${attempt + 1}`, {
          leader: this.discovery.getLeader(),
        });
        this.discovery.invalidate();
        await sleep(RETRY_DELAY_MS);
      }
    }

    logger.error('Could not forward stroke after max attempts');
  }

  private async sendCurrentState(ws: WebSocket, roomId: string): Promise<void> {
    // Try leader first, then any available replica
    const orderedReplicas = this.getOrderedReplicas();

    for (let attempt = 0; attempt < 3; attempt++) {
      for (const [id, url] of orderedReplicas) {
        try {
          const res = await axios.get<ReplicaLogResponse>(`${url}/log?roomId=${roomId}`, { timeout: 800 });
          const strokes = res.data.log ?? [];
          this.broadcast.sendInit(ws, strokes);
          logger.info(`Sent ${strokes.length} strokes to new client from ${id}`);
          return;
        } catch {
          // Try next replica
        }
      }
      await sleep(300);
    }

    // Fallback: empty canvas
    this.broadcast.sendInit(ws, []);
  }

  private getOrderedReplicas(): [string, string][] {
    const leader = this.discovery.getLeader();
    const all = Array.from(this.replicas.entries());
    if (!leader) return all;
    return [
      ...all.filter(([id]) => id === leader),
      ...all.filter(([id]) => id !== leader),
    ];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
