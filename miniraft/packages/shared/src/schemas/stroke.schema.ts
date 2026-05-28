/**
 * Zod Schemas for Drawing Domain
 *
 * Validates all stroke data entering the system from browser clients.
 */

import { z } from 'zod';

export const PointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const StrokeSchema = z.object({
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a valid hex code like #ff0000'),
  size: z.number().positive().max(200),
  erase: z.boolean(),
  points: z.array(PointSchema).min(2, 'A stroke must have at least 2 points'),
  roomId: z.string().min(1),
  userId: z.string().optional(),
  timestamp: z.number().optional(),
  id: z.string().optional(),
});

export const WsStrokeMessageSchema = z.object({
  type: z.literal('stroke'),
  stroke: StrokeSchema,
});

export const WsClientMessageSchema = z.discriminatedUnion('type', [
  WsStrokeMessageSchema,
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('sync'), roomId: z.string().min(1) }),
]);

export type PointInput = z.infer<typeof PointSchema>;
export type StrokeInput = z.infer<typeof StrokeSchema>;
export type WsClientMessageInput = z.infer<typeof WsClientMessageSchema>;
