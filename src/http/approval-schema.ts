import { z } from "zod";

export const approvalDecisionSchema = z.object({
  decision: z.enum(["approve", "deny"]),
});

export type ApprovalDecisionBody = z.infer<typeof approvalDecisionSchema>;

export const approvalIdParamSchema = z.object({
  id: z.string().refine((value) => value.trim().length > 0),
});