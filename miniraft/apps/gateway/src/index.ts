/**
 * Gateway Entry Point
 *
 * Wires together the WebSocket server, leader discovery, and broadcast service.
 * This file is intentionally thin — all logic lives in dedicated classes.
 */

import express from 'express';
import http from 'http';
import cors from 'cors';
import { createLogger } from '@distdraw/shared';
import { StrokeSchema } from '@distdraw/shared';
import type { GatewayHealthResponse, GatewayBroadcastRequest } from '@distdraw/shared';
import { LeaderDiscovery } from './LeaderDiscovery';
import { BroadcastService } from './BroadcastService';
import { WebSocketServer } from './WebSocketServer';
import axios from 'axios';
import { getMetrics, gatewayConnectedClientsGauge, gatewayStrokesBroadcastCounter } from '@distdraw/shared';

const logger = createLogger('Gateway');

// ─── Configuration ────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT ?? '4000', 10);
const startTime = Date.now();

const REPLICAS = new Map<string, string>([
  ['replica1', process.env.REPLICA1_URL ?? 'http://replica1:5001'],
  ['replica2', process.env.REPLICA2_URL ?? 'http://replica2:5002'],
  ['replica3', process.env.REPLICA3_URL ?? 'http://replica3:5003'],
]);

// ─── Service Wiring ───────────────────────────────────────────────────────────

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const server = http.createServer(app);
const broadcast = new BroadcastService();
const discovery = new LeaderDiscovery(REPLICAS);
new WebSocketServer(server, broadcast, discovery, REPLICAS);

// ─── HTTP Routes ──────────────────────────────────────────────────────────────

/**
 * POST /broadcast
 * Called by the leader replica after a stroke is committed to the RAFT log.
 * Pushes the committed stroke to all connected browser clients.
 */
app.post('/broadcast', (req, res) => {
  const body = req.body as GatewayBroadcastRequest;
  const result = StrokeSchema.safeParse(body.stroke);

  if (!result.success) {
    res.status(400).json({ error: 'invalid stroke', details: result.error.message });
    return;
  }

  const sent = broadcast.broadcastStroke(result.data);
  if (sent > 0) {
    gatewayStrokesBroadcastCounter.inc();
  }
  res.json({ ok: true, sent });
});

/**
 * GET /health
 * Returns current leader and connected client count.
 */
app.get('/health', (_req, res) => {
  const response: GatewayHealthResponse = {
    ok: true,
    leader: discovery.getLeader(),
    clients: broadcast.getClientCount(),
    uptime: Math.floor((Date.now() - startTime) / 1000),
  };
  res.json(response);
});

app.get('/rooms', async (_req, res) => {
  const leaderUrl = discovery.getLeaderUrl();
  let targetUrl = leaderUrl;
  
  if (!targetUrl) {
    // If no leader, just try any replica
    const anyReplica = Array.from(REPLICAS.values())[0];
    targetUrl = anyReplica;
  }

  try {
    const response = await axios.get(`${targetUrl}/rooms`, { timeout: 1000 });
    res.json(response.data);
  } catch (err) {
    res.status(502).json({ error: 'Could not fetch rooms from cluster', rooms: [] });
  }
});

app.get('/metrics', async (_req, res) => {
  gatewayConnectedClientsGauge.set(broadcast.getClientCount());
  res.set('Content-Type', 'text/plain');
  res.send(await getMetrics());
});

app.post('/chaos', async (req, res) => {
  const { replicaId, latencyMs, dropRate } = req.body;
  if (!replicaId) {
    res.status(400).json({ error: 'replicaId is required' });
    return;
  }
  const url = REPLICAS.get(replicaId);
  if (!url) {
    res.status(404).json({ error: 'replica not found' });
    return;
  }
  try {
    const response = await axios.post(`${url}/chaos`, { latencyMs, dropRate }, { timeout: 1000 });
    res.json(response.data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/status', async (_req, res) => {
  const statuses = await Promise.all(
    Array.from(REPLICAS.entries()).map(async ([id, url]) => {
      try {
        const response = await axios.get(`${url}/status`, { timeout: 1000 });
        return { id, ok: true, status: response.data };
      } catch (err) {
        return { id, ok: false, error: 'unreachable' };
      }
    })
  );
  res.json({ leader: discovery.getLeader(), replicas: statuses });
});

// ─── Startup ──────────────────────────────────────────────────────────────────

server.listen(PORT, () => {
  logger.info(`Gateway listening on port ${PORT}`);
  discovery.start();
});

// ─── Graceful Shutdown ────────────────────────────────────────────────────────

process.on('SIGTERM', () => {
  logger.info('SIGTERM received — shutting down');
  discovery.stop();
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});
