/**
 * Network & Transport Types
 *
 * Types for HTTP/WebSocket communication between gateway, replicas, and clients.
 * These are the wire-format types — what actually travels over the network.
 */

import { Stroke } from './stroke.types';

// ─── WebSocket Message Types (Browser ↔ Gateway) ─────────────────────────────

export type WsMessageType = 'stroke' | 'init' | 'error' | 'ping' | 'pong';

export interface WsStrokeMessage {
  type: 'stroke';
  stroke: Stroke;
}

export interface WsInitMessage {
  type: 'init';
  strokes: Stroke[];
}

export interface WsErrorMessage {
  type: 'error';
  code: string;
  message: string;
}

export interface WsPingMessage {
  type: 'ping';
}

export interface WsPongMessage {
  type: 'pong';
}

export type WsClientMessage = WsStrokeMessage | WsPingMessage;
export type WsServerMessage = WsStrokeMessage | WsInitMessage | WsErrorMessage | WsPongMessage;

// ─── Gateway HTTP API Types ───────────────────────────────────────────────────

export interface GatewayHealthResponse {
  ok: boolean;
  leader: string | null;
  clients: number;
  uptime: number;
}

export interface GatewayBroadcastRequest {
  stroke: Stroke;
}

export interface GatewayBroadcastResponse {
  ok: boolean;
  sent: number;
}

// ─── Replica HTTP API Types ───────────────────────────────────────────────────

export interface ReplicaStatusResponse {
  id: string;
  state: string;
  term: number;
  leader: string | null;
  logLength: number;
  commitIndex: number;
}

export interface ReplicaLogResponse {
  log: Stroke[];
  commitIndex: number;
  logLength: number;
}

export interface ReplicaStrokeRequest {
  stroke: Stroke;
}

export interface ReplicaStrokeResponse {
  ok: boolean;
  index?: number;
  error?: string;
  leaderId?: string;
}

export interface ReplicaHealthResponse {
  ok: boolean;
  id: string;
  state: string;
  term: number;
}
