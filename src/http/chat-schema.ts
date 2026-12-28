import { z } from "zod";

export const chatRequestSchema = z.object({
  message: z.string().min(1),
  strategy: z.string().min(1).optional(),
  reflect: z.boolean().default(false),
  conversationId: z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0)
    .optional(),
  userId: z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0)
    .optional(),
  grantedApprovalId: z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0)
    .optional(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const requestIdParamSchema = z.object({
  id: z
    .string()
    .refine((value) => value.trim().length > 0),
});

export const statsQuerySchema = z.object({
  since: z
    .string()
    .regex(/^[1-9][0-9]*[hd]$/)
    .optional(),
});
