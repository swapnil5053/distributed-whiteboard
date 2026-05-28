/**
 * LeaderDiscovery
 *
 * Polls all replicas to find the current RAFT leader.
 * Runs on a fixed interval and caches the result so the gateway
 * can route writes without a round-trip on every stroke.
 */

import axios from 'axios';
import { createLogger } from '@distdraw/shared';
import type { ReplicaStatusResponse } from '@distdraw/shared';

const logger = createLogger('Gateway:LeaderDiscovery');

export class LeaderDiscovery {
  private currentLeader: string | null = null;
  private pollTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly replicas: Map<string, string>,
    private readonly pollIntervalMs = 300
  ) {}

  start(): void {
    this.discover();
    this.pollTimer = setInterval(() => this.discover(), this.pollIntervalMs);
    logger.info('Started polling', { interval: this.pollIntervalMs });
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  getLeader(): string | null {
    return this.currentLeader;
  }

  getLeaderUrl(): string | null {
    if (!this.currentLeader) return null;
    return this.replicas.get(this.currentLeader) ?? null;
  }

  invalidate(): void {
    this.currentLeader = null;
  }

  private async discover(): Promise<void> {
    for (const [id, url] of this.replicas) {
      try {
        const res = await axios.get<ReplicaStatusResponse>(`${url}/status`, { timeout: 800 });
        if (res.data.state === 'leader') {
          if (this.currentLeader !== id) {
            logger.info(`Leader discovered: ${id}`);
            this.currentLeader = id;
          }
          return;
        }
      } catch {
        // Node unreachable — try next
      }
    }

    if (this.currentLeader !== null) {
      logger.warn('No leader found — cluster may be electing');
      this.currentLeader = null;
    }
  }
}
