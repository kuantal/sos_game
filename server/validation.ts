import { z } from 'zod';
import { PEN_COLOR_HEX } from '../src/game.js';

export const displayNameSchema = z.string().trim().min(1).max(18)
  .refine((value) => !/[\u0000-\u001f\u007f]/u.test(value), 'Oyuncu adı kontrol karakterleri içeremez.');

export const roomSettingsSchema = z.object({
  rows: z.number().int().min(3).max(20),
  cols: z.number().int().min(3).max(20),
  paperStyle: z.enum(['classic', 'red-margin', 'soft-green', 'warm-paper']),
}).strict();
const penColorSchema = z.enum(PEN_COLOR_HEX);

const strokePointSchema = z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
}).strict();

export const moveRequestSchema = z.object({
  roomId: z.string().uuid(),
  moveId: z.string().uuid(),
  row: z.number().int().min(0).max(19),
  col: z.number().int().min(0).max(19),
  letter: z.enum(['S', 'O']),
  stroke: z.array(strokePointSchema).min(6).max(300).optional(),
}).strict();

export const roomIdSchema = z.object({ roomId: z.string().uuid() }).strict();
export const presenceSchema = z.object({ available: z.boolean() }).strict();

export const sessionRequestSchema = z.object({ name: displayNameSchema }).strict();

export const matchmakingRequestSchema = z.object({ settings: roomSettingsSchema, inkColor: penColorSchema.optional() }).strict();

export const inviteSendSchema = z.object({
  toPlayerId: z.string().uuid(),
  settings: roomSettingsSchema,
  inkColor: penColorSchema.optional(),
}).strict();

export const inviteIdSchema = z.object({ inviteId: z.string().uuid() }).strict();

export const inviteLinkSchema = z.object({
  settings: roomSettingsSchema,
  inkColor: penColorSchema.optional(),
}).strict();

export const inviteTokenSchema = z.object({
  token: z.string().min(40).max(64).regex(/^[A-Za-z0-9_-]+$/u),
}).strict();

export const readySchema = z.object({
  roomId: z.string().uuid(),
  ready: z.boolean(),
}).strict();
export const roomInkColorSchema = z.object({
  roomId: z.string().uuid(),
  inkColor: penColorSchema,
}).strict();

export const roomSettingsUpdateSchema = z.object({
  roomId: z.string().uuid(),
  settings: roomSettingsSchema,
}).strict();

export function parsePayload<T>(schema: z.ZodType<T>, value: unknown): T {
  return schema.parse(value);
}