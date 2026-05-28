import { RaftNode } from '../RaftNode';
import { RaftTransport } from '../RaftTransport';
import { MockTimerService } from '@distdraw/shared';
import { RaftState } from '@distdraw/shared';

// ─── Test Helpers ─────────────────────────────────────────────────────────────

function makeTransport(): jest.Mocked<RaftTransport<string>> {
  return {
    sendVoteRequest: jest.fn().mockResolvedValue({ term: 0, voteGranted: false }),
    sendAppendEntries: jest.fn().mockResolvedValue({ term: 0, success: false, matchIndex: -1, logLength: 0 }),
    sendHeartbeat: jest.fn().mockResolvedValue({ term: 0, success: false }),
    sendSyncLog: jest.fn().mockResolvedValue({ term: 0, success: false, entries: [] }),
  };
}

function makeNode(
  nodeId: string,
  peers: string[],
  transport?: jest.Mocked<RaftTransport<string>>,
  timer?: MockTimerService
) {
  const t = transport ?? makeTransport();
  const m = timer ?? new MockTimerService();
  const node = new RaftNode<string>(
    {
      nodeId,
      peers,
      electionTimeoutMin: 500,
      electionTimeoutMax: 800,
      heartbeatInterval: 150,
    },
    t,
    m
  );
  return { node, transport: t, timer: m };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('RaftNode — initial state', () => {
  it('starts as FOLLOWER with term 0', () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    expect(node.getState()).toBe(RaftState.FOLLOWER);
    expect(node.getTerm()).toBe(0);
    expect(node.getLeaderId()).toBeNull();
  });
});

describe('RaftNode — election', () => {
  it('becomes CANDIDATE and increments term on election timeout', async () => {
    const { node, timer } = makeNode('n1', ['n2', 'n3']);
    await node.start();
    timer.triggerElection();
    expect(node.getState()).toBe(RaftState.CANDIDATE);
    expect(node.getTerm()).toBe(1);
  });

  it('becomes LEADER when majority votes granted', async () => {
    const { node, transport, timer } = makeNode('n1', ['n2', 'n3']);

    transport.sendVoteRequest.mockResolvedValue({ term: 1, voteGranted: true });

    await node.start();
    timer.triggerElection();
    // Wait for async vote collection
    await new Promise((r) => setTimeout(r, 50));

    expect(node.getState()).toBe(RaftState.LEADER);
    expect(node.getLeaderId()).toBe('n1');
  });

  it('stays FOLLOWER when votes are denied', async () => {
    const { node, transport, timer } = makeNode('n1', ['n2', 'n3']);

    transport.sendVoteRequest.mockResolvedValue({ term: 1, voteGranted: false });

    await node.start();
    timer.triggerElection();
    await new Promise((r) => setTimeout(r, 50));

    expect(node.getState()).toBe(RaftState.FOLLOWER);
  });

  it('steps down if peer has higher term during election', async () => {
    const { node, transport, timer } = makeNode('n1', ['n2', 'n3']);

    transport.sendVoteRequest.mockResolvedValue({ term: 5, voteGranted: false });

    await node.start();
    timer.triggerElection();
    await new Promise((r) => setTimeout(r, 50));

    expect(node.getState()).toBe(RaftState.FOLLOWER);
    expect(node.getTerm()).toBe(5);
  });

  it('emits stateChange events during election cycle', async () => {
    const { node, transport, timer } = makeNode('n1', ['n2', 'n3']);
    const changes: RaftState[] = [];
    node.on('stateChange', (_old, newState) => changes.push(newState));

    transport.sendVoteRequest.mockResolvedValue({ term: 1, voteGranted: true });
    await node.start();
    timer.triggerElection();
    await new Promise((r) => setTimeout(r, 50));

    expect(changes).toContain(RaftState.CANDIDATE);
    expect(changes).toContain(RaftState.LEADER);
  });
});

describe('RaftNode — handleVoteRequest', () => {
  it('grants vote to candidate with up-to-date log', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    const response = await node.handleVoteRequest({
      term: 1,
      candidateId: 'n2',
      lastLogIndex: -1,
      lastLogTerm: 0,
    });
    expect(response.voteGranted).toBe(true);
    expect(response.term).toBe(1);
  });

  it('denies vote if already voted in this term', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    await node.handleVoteRequest({ term: 1, candidateId: 'n2', lastLogIndex: -1, lastLogTerm: 0 });
    const second = await node.handleVoteRequest({
      term: 1,
      candidateId: 'n3',
      lastLogIndex: -1,
      lastLogTerm: 0,
    });
    expect(second.voteGranted).toBe(false);
  });

  it('denies vote for stale term', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    // Advance term
    await node.handleVoteRequest({ term: 3, candidateId: 'n2', lastLogIndex: -1, lastLogTerm: 0 });
    const response = await node.handleVoteRequest({
      term: 1,
      candidateId: 'n3',
      lastLogIndex: -1,
      lastLogTerm: 0,
    });
    expect(response.voteGranted).toBe(false);
  });
});

describe('RaftNode — handleHeartbeat', () => {
  it('resets to FOLLOWER on valid heartbeat', async () => {
    const { node, timer } = makeNode('n1', ['n2', 'n3']);
    await node.start();
    timer.triggerElection(); // become candidate
    expect(node.getState()).toBe(RaftState.CANDIDATE);

    await node.handleHeartbeat({ term: 1, leaderId: 'n2', commitIndex: -1 });
    expect(node.getState()).toBe(RaftState.FOLLOWER);
    expect(node.getLeaderId()).toBe('n2');
  });

  it('rejects heartbeat from stale term', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    await node.handleHeartbeat({ term: 5, leaderId: 'n2', commitIndex: -1 });
    const response = await node.handleHeartbeat({ term: 1, leaderId: 'n3', commitIndex: -1 });
    expect(response.success).toBe(false);
  });
});

describe('RaftNode — appendEntry', () => {
  it('rejects append when not leader', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    const result = await node.appendEntry('stroke-data');
    expect(result.success).toBe(false);
    expect(result.error).toBe('not leader');
  });

  it('commits entry when majority acks', async () => {
    const { node, transport, timer } = makeNode('n1', ['n2', 'n3']);

    // Become leader
    transport.sendVoteRequest.mockResolvedValue({ term: 1, voteGranted: true });
    await node.start();
    timer.triggerElection();
    await new Promise((r) => setTimeout(r, 50));
    expect(node.getState()).toBe(RaftState.LEADER);

    // Mock successful replication
    transport.sendAppendEntries.mockResolvedValue({
      term: 1,
      success: true,
      matchIndex: 0,
      logLength: 1,
    });

    const committed: string[] = [];
    node.on('entryCommitted', (entry) => committed.push(entry.data as string));

    const result = await node.appendEntry('stroke-data');
    expect(result.success).toBe(true);
    expect(result.index).toBe(0);
    expect(committed).toContain('stroke-data');
  });
});

describe('RaftNode — handleAppendEntries', () => {
  it('accepts valid append entries', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    const response = await node.handleAppendEntries({
      term: 1,
      leaderId: 'n2',
      prevLogIndex: -1,
      prevLogTerm: 0,
      entries: [{ term: 1, index: 0, data: 'stroke' }],
      leaderCommit: 0,
    });
    expect(response.success).toBe(true);
    expect(node.getCommitIndex()).toBe(0);
  });

  it('rejects append entries from stale term', async () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    await node.handleHeartbeat({ term: 5, leaderId: 'n2', commitIndex: -1 });
    const response = await node.handleAppendEntries({
      term: 1,
      leaderId: 'n3',
      prevLogIndex: -1,
      prevLogTerm: 0,
      entries: [],
      leaderCommit: -1,
    });
    expect(response.success).toBe(false);
  });
});

describe('RaftNode — getStatus', () => {
  it('returns complete status object', () => {
    const { node } = makeNode('n1', ['n2', 'n3']);
    const status = node.getStatus();
    expect(status.nodeId).toBe('n1');
    expect(status.state).toBe(RaftState.FOLLOWER);
    expect(status.term).toBe(0);
    expect(status.peers).toEqual(['n2', 'n3']);
    expect(status.logLength).toBe(0);
    expect(status.commitIndex).toBe(-1);
  });
});
