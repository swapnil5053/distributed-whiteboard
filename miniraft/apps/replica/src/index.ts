import express from 'express';
import { createLogger, NodeTimerService, getMetrics, raftStateGauge, raftTermGauge, raftLogLengthGauge, raftCommitIndexGauge, raftRpcReceivedCounter } from '@distdraw/shared';
import { RaftNode, FileRaftStorage } from '@distdraw/raft-core';
import type { Stroke } from '@distdraw/shared';
import { HttpRaftTransport } from './HttpRaftTransport';
import { StrokeStateMachine } from './StrokeStateMachine';
import fs from 'fs';
import path from 'path';

const logger = createLogger('Replica');

// --- Config ---
const REPLICA_ID = process.env.REPLICA_ID || 'replica1';
const PORT = parseInt(process.env.PORT || '5001', 10);
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://gateway:4000';
const DATA_DIR = process.env.DATA_DIR || '/data';

const ALL_REPLICAS = new Map<string, string>([
  ['replica1', process.env.REPLICA1_URL || 'http://replica1:5001'],
  ['replica2', process.env.REPLICA2_URL || 'http://replica2:5002'],
  ['replica3', process.env.REPLICA3_URL || 'http://replica3:5003'],
]);

const peers = Array.from(ALL_REPLICAS.keys()).filter(id => id !== REPLICA_ID);
const transportUrls = new Map(
  peers.map(peerId => [peerId, ALL_REPLICAS.get(peerId)!])
);

// --- Initialization ---
const app = express();
app.use(express.json());

const transport = new HttpRaftTransport(REPLICA_ID, transportUrls);
const timerService = new NodeTimerService(500, 800, 150);

// Ensure data dir exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const logPath = path.join(DATA_DIR, `raft-${REPLICA_ID}.log`);
const metaPath = path.join(DATA_DIR, `raft-${REPLICA_ID}.meta.json`);
const storage = new FileRaftStorage<Stroke>(logPath, metaPath);

const raftNode = new RaftNode<Stroke>(
  {
    nodeId: REPLICA_ID,
    peers,
    electionTimeoutMin: 500,
    electionTimeoutMax: 800,
    heartbeatInterval: 150,
  },
  transport,
  timerService,
  storage
);

const stateMachine = new StrokeStateMachine(raftNode, GATEWAY_URL);

// --- HTTP Endpoints ---

// Status
app.get('/status', (_, res) => {
  res.json(raftNode.getStatus());
});

// Rooms
app.get('/rooms', (_, res) => {
  res.json({ rooms: stateMachine.getRooms() });
});

// Full log
// Full log (or room specific log)
app.get('/log', (req, res) => {
  const roomId = req.query.roomId as string | undefined;
  const commitIndex = raftNode.getCommitIndex();
  const strokes = roomId ? stateMachine.getStrokes(roomId) : [];
  res.json({ log: strokes, commitIndex, logLength: raftNode.getLog().length });
});

// Receive stroke from gateway
app.post('/stroke', async (req, res) => {
  const { stroke } = req.body;
  if (!stroke) {
    res.status(400).json({ error: 'missing stroke' });
    return;
  }
  try {
    const result = await raftNode.appendEntry(stroke);
    if (result.success) {
      res.json({ ok: true, index: result.index });
    } else {
      res.status(403).json({ error: result.error, leaderId: result.leaderId });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Raft RPCs
app.post('/raft/request-vote', async (req, res) => {
  raftRpcReceivedCounter.inc({ node_id: REPLICA_ID, type: 'vote' });
  const response = await raftNode.handleVoteRequest(req.body);
  res.json(response);
});

app.post('/raft/append-entries', async (req, res) => {
  raftRpcReceivedCounter.inc({ node_id: REPLICA_ID, type: 'append' });
  const response = await raftNode.handleAppendEntries(req.body);
  res.json(response);
});

app.post('/raft/heartbeat', async (req, res) => {
  raftRpcReceivedCounter.inc({ node_id: REPLICA_ID, type: 'heartbeat' });
  const response = await raftNode.handleHeartbeat(req.body);
  res.json(response);
});

app.post('/raft/sync-log', async (req, res) => {
  raftRpcReceivedCounter.inc({ node_id: REPLICA_ID, type: 'sync' });
  const response = await raftNode.handleSyncLog(req.body);
  res.json(response);
});

app.get('/health', (_, res) => {
  res.json({ ok: true, id: REPLICA_ID, state: raftNode.getState(), term: raftNode.getTerm() });
});

app.post('/chaos', (req, res) => {
  const { latencyMs, dropRate } = req.body;
  transport.setChaosConfig(latencyMs || 0, dropRate || 0);
  res.json({ ok: true, latencyMs, dropRate });
});

app.get('/metrics', async (_, res) => {
  const status = raftNode.getStatus();
  const stateVal = status.state === 'follower' ? 0 : status.state === 'candidate' ? 1 : 2;
  raftStateGauge.set({ node_id: REPLICA_ID }, stateVal);
  raftTermGauge.set({ node_id: REPLICA_ID }, status.term);
  raftLogLengthGauge.set({ node_id: REPLICA_ID }, status.logLength);
  raftCommitIndexGauge.set({ node_id: REPLICA_ID }, status.commitIndex);
  
  res.set('Content-Type', 'text/plain');
  res.send(await getMetrics());
});

// --- Start ---
app.listen(PORT, async () => {
  logger.info(`Replica HTTP server started on port ${PORT}`);
  await raftNode.start();
});

process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down');
  raftNode.stop();
  process.exit(0);
});
