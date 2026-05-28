# DistDraw: Fault-Tolerant Collaborative Canvas

A real-time collaborative drawing board powered by a from-scratch RAFT consensus implementation, containerised with Docker.

## Project Overview

DistDraw is a distributed systems project that combines two concepts:
1. **A live collaborative drawing canvas**: Multiple browser sessions can draw on the same shared board in real time.
2. **A RAFT consensus cluster**: Three backend nodes that agree on every stroke using leader election, log replication, and automatic failover.

The system remains consistent even if nodes crash, restart, or experience network partitions.

## Screenshots

![RaftCanvas Drawing Board with Election Timeline](./assets/canvas-screenshot.png)
*The main collaborative drawing board featuring a real-time election timeline and network controls.*

![Cluster Visualizer](./assets/visualizer-screenshot.png)
*The standalone cluster visualizer showing node states and animated RPC messages.*

## Quick Start

```bash
# Build and launch all containers
docker compose up --build

# Open the drawing board
open http://localhost:4010
```

Open the application in multiple browser tabs to see real-time collaboration. Every stroke drawn appears instantly in all other sessions. 

## Core Features

### Consensus and State Replication
One replica is always the Leader. All writes go through the leader and a stroke is only confirmed once a majority quorum (2 of 3 replicas) acknowledges it. The system guarantees linearizability for the canvas state.

### Fault Tolerance and Leader Election
If the leader process stops or becomes unreachable, the remaining nodes detect the absence of heartbeats and automatically elect a new leader within 800ms. Drawing continues without interruption and without losing committed data.

### Network Partitions (Chaos Engineering)
The system includes built-in tools to inject network faults and observe distributed failure modes:
- **Packet Drop**: Simulates a severed network link. The partitioned node cannot receive heartbeats, transitioning it to a candidate state. Because it cannot reach a majority, it will increment its term endlessly in isolation.
- **Latency**: Injects artificial delay into all RPCs. If the latency exceeds the election timeout, the cluster experiences re-elections as followers assume the leader has failed.
- **Healing**: Restoring the network allows partitioned nodes to rejoin. They receive an updated term from the active leader, step down to a follower state, and synchronize their logs to catch up on missed strokes.

### Reconnection and State Synchronization
The browser WebSocket client uses exponential backoff to handle gateway restarts gracefully. Strokes drawn while offline are buffered in a local queue and flushed automatically upon reconnection. When a client joins or reconnects, the Gateway fetches the complete stroke history for that room from the leader, ensuring the user instantly sees the current state without relying on a centralized database.

### Multi-Room Support
The system supports multiple isolated drawing boards on the same cluster. Active rooms are automatically tracked via the RAFT log and displayed in the sidebar, allowing users to switch contexts seamlessly.

## API Reference

### Gateway (Port 4010)
| Endpoint | Method | Description |
|---|---|---|
| `ws://localhost:4010` | WebSocket | Browser real-time connection |
| `/health` | GET | Current leader and connected client count |
| `/status` | GET | Aggregated status of all replicas |
| `/chaos` | POST | Inject latency or drop packets on a specific replica |
| `/rooms` | GET | Retrieve a list of all active rooms |

### Replica Nodes (Ports 5001, 5002, 5003)
| Endpoint | Method | Description |
|---|---|---|
| `/status` | GET | State, term, commitIndex, log length |
| `/log` | GET | All committed strokes |
| `/stroke` | POST | Accept a new stroke (leader only) |
| `/request-vote` | POST | RAFT vote RPC |
| `/append-entries` | POST | RAFT log replication RPC |
| `/heartbeat` | POST | RAFT heartbeat RPC |
| `/sync-log` | POST | Push missing entries to a lagging follower |

## RAFT Protocol Specifications

| Parameter | Value |
|---|---|
| Election timeout | 500-800ms (randomised) |
| Heartbeat interval | 150ms |
| Majority required | 2 of 3 nodes |

## Project Structure

```
miniraft/
├── docker-compose.yml
├── packages/
│   ├── raft-core/        ← Generic, transport-agnostic RAFT implementation
│   └── shared/           ← Zod schemas, logger, types, prometheus metrics
├── apps/
│   ├── gateway/          ← WS server, proxy, static file host (public/)
│   └── replica/          ← HTTP/Express wrapper around raft-core
├── monitoring/           ← Prometheus and Grafana dashboards
└── apps/gateway/public/  ← Frontend assets (index.html, visualizer.html)
```

---

*Built as a distributed systems project — simulating etcd/RAFT style consensus, real-time collaboration, and zero-downtime microservice fault tolerance.*
