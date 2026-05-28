/**
 * Timer Abstraction
 *
 * Decouples RAFT timing logic from Node.js timer APIs.
 * The MockTimerService enables deterministic unit testing of
 * election and heartbeat logic without real time delays.
 */

export interface TimerService {
  /** Schedule the election timeout. Replaces any existing one. */
  scheduleElectionTimeout(callback: () => void): void;

  /** Start the repeating heartbeat timer. */
  startHeartbeat(callback: () => void): void;

  /** Cancel the pending election timeout. */
  cancelElectionTimeout(): void;

  /** Stop the heartbeat timer. */
  stopHeartbeat(): void;
}

export class NodeTimerService implements TimerService {
  private electionTimer?: ReturnType<typeof setTimeout>;
  private heartbeatTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly electionTimeoutMin: number,
    private readonly electionTimeoutMax: number,
    private readonly heartbeatInterval: number
  ) {}

  scheduleElectionTimeout(callback: () => void): void {
    this.cancelElectionTimeout();
    const jitter = Math.random() * (this.electionTimeoutMax - this.electionTimeoutMin);
    const timeout = this.electionTimeoutMin + jitter;
    this.electionTimer = setTimeout(callback, timeout);
  }

  startHeartbeat(callback: () => void): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(callback, this.heartbeatInterval);
  }

  cancelElectionTimeout(): void {
    if (this.electionTimer !== undefined) {
      clearTimeout(this.electionTimer);
      this.electionTimer = undefined;
    }
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer !== undefined) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
  }
}

/**
 * Mock timer for unit tests.
 * Timers do not fire automatically — call triggerElection() / triggerHeartbeat()
 * to advance state deterministically.
 */
export class MockTimerService implements TimerService {
  private _electionCallback?: () => void;
  private _heartbeatCallback?: () => void;

  public electionScheduled = false;
  public heartbeatRunning = false;

  scheduleElectionTimeout(callback: () => void): void {
    this._electionCallback = callback;
    this.electionScheduled = true;
  }

  startHeartbeat(callback: () => void): void {
    this._heartbeatCallback = callback;
    this.heartbeatRunning = true;
  }

  cancelElectionTimeout(): void {
    this._electionCallback = undefined;
    this.electionScheduled = false;
  }

  stopHeartbeat(): void {
    this._heartbeatCallback = undefined;
    this.heartbeatRunning = false;
  }

  /** Manually fire the election timeout in tests */
  triggerElection(): void {
    if (!this._electionCallback) throw new Error('No election callback scheduled');
    this._electionCallback();
  }

  /** Manually fire one heartbeat tick in tests */
  triggerHeartbeat(): void {
    if (!this._heartbeatCallback) throw new Error('No heartbeat callback running');
    this._heartbeatCallback();
  }
}
