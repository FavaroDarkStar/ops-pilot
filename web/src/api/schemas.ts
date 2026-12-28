import { z } from "zod";

export const traceEventSchema = z.object({
  type: z.string(),
  content: z.string(),
  tool: z.string().optional(),
  toolArgs: z.record(z.string(), z.unknown()).optional(),
  node: z.string().optional(),
  route: z.string().optional(),
  reason: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  brief: z.string().optional(),
});

export type TraceEventDto = z.infer<typeof traceEventSchema>;

export const chatMetricsSchema = z.object({
  llmCalls: z.number(),
  latencyMs: z.number(),
  promptTokens: z.number().optional(),
  historyMessages: z.number().optional(),
  modelUsed: z.string().optional(),
});

export const chatSuccessSchema = z.object({
  requestId: z.string(),
  conversationId: z.string(),
  answer: z.string(),
  trace: z.array(traceEventSchema),
  metrics: chatMetricsSchema,
});

export type ChatSuccess = z.infer<typeof chatSuccessSchema>;

export const chatPendingSchema = z.object({
  requestId: z.string(),
  conversationId: z.string(),
  pendingApprovalId: z.string(),
  summary: z.string(),
  tool: z.string(),
  toolArgs: z.record(z.string(), z.unknown()),
  trace: z.array(traceEventSchema).optional(),
});

export type ChatPending = z.infer<typeof chatPendingSchema>;

export const apiUrlSchema = z
  .string()
  .trim()
  .url({ message: "Informe uma URL válida (ex.: http://localhost:3000)" });

export const settingsSchema = z.object({
  apiBaseUrl: apiUrlSchema,
  theme: z.enum(["system", "light", "dark"]),
});