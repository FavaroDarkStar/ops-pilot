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
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
