import client from 'prom-client';

// Enable default Node.js metrics (memory, CPU, event loop, etc.)
client.collectDefaultMetrics();

// --- Replica / Raft Core Metrics ---

export const raftStateGauge = new client.Gauge({
  name: 'raft_state',
  help: 'Current state of the raft node (0=Follower, 1=Candidate, 2=Leader)',
  labelNames: ['node_id'],
});

export const raftTermGauge = new client.Gauge({
  name: 'raft_term_current',
  help: 'Current election term',
  labelNames: ['node_id'],
});

export const raftLogLengthGauge = new client.Gauge({
  name: 'raft_log_length',
  help: 'Number of entries in the WAL',
  labelNames: ['node_id'],
});

export const raftCommitIndexGauge = new client.Gauge({
  name: 'raft_commit_index',
  help: 'The highest committed index',
  labelNames: ['node_id'],
});

export const raftRpcReceivedCounter = new client.Counter({
  name: 'raft_rpc_received_total',
  help: 'Total RPC requests received',
  labelNames: ['node_id', 'type'],
});

export const raftRpcSentCounter = new client.Counter({
  name: 'raft_rpc_sent_total',
  help: 'Total RPC requests sent',
  labelNames: ['node_id', 'type'],
});

// --- Gateway Metrics ---

export const gatewayConnectedClientsGauge = new client.Gauge({
  name: 'gateway_connected_clients',
  help: 'Number of active WebSocket connections',
});

export const gatewayStrokesBroadcastCounter = new client.Counter({
  name: 'gateway_strokes_broadcast_total',
  help: 'Number of strokes successfully broadcasted',
});

// Helper to get metrics endpoint string
export async function getMetrics(): Promise<string> {
  return await client.register.metrics();
}
