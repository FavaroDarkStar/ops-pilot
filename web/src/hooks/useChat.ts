import { useCallback, useEffect, useState } from "react";

import { decideApproval } from "../api/approvals.js";
import { postChat } from "../api/chat.js";
import type { TraceEventDto } from "../api/schemas.js";

export type ChatRole = "user" | "assistant" | "system";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  requestId?: string;
  trace?: TraceEventDto[];
  pendingApprovalId?: string;
  pendingSummary?: string;
}

function id(): string {
  return crypto.randomUUID();
}

export function useChat(apiBaseUrl: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastDraft, setLastDraft] = useState("");

  useEffect(() => {
    setConversationId(undefined);
    setMessages([]);
    setError(null);
  }, [apiBaseUrl]);

  const applySuccess = useCallback(
    (answer: string, requestId: string, trace: TraceEventDto[], convId: string) => {
      setConversationId(convId);
      setMessages((prev) => [
        ...prev,
        {
          id: id(),
          role: "assistant",
          content: answer,
          createdAt: Date.now(),
          requestId,
          trace,
        },
      ]);
    },
    [],
  );

  const sendMessage = useCallback(
    async (text: string, options?: { retry?: boolean }) => {
      const message = text.trim();
      if (message === "" || loading) {
        return;
      }
      setError(null);
      setLastDraft(message);
      if (!options?.retry) {
        setMessages((prev) => [
          ...prev,
          { id: id(), role: "user", content: message, createdAt: Date.now() },
        ]);
      }
      setLoading(true);
      try {
        const result = await postChat(apiBaseUrl, {
          message,
          conversationId,
        });
        if (result.kind === "success") {
          applySuccess(
            result.data.answer,
            result.data.requestId,
            result.data.trace,
            result.data.conversationId,
          );
        } else {
          setConversationId(result.data.conversationId);
          setMessages((prev) => [
            ...prev,
            {
              id: id(),
              role: "assistant",
              content: result.data.summary,
              createdAt: Date.now(),
              requestId: result.data.requestId,
              trace: result.data.trace ?? [],
              pendingApprovalId: result.data.pendingApprovalId,
              pendingSummary: result.data.summary,
            },
          ]);
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Erro ao enviar mensagem.");
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, applySuccess, conversationId, loading],
  );

  const retry = useCallback(() => {
    if (lastDraft) {
      void sendMessage(lastDraft, { retry: true });
    }
  }, [lastDraft, sendMessage]);

  const decide = useCallback(
    async (pendingApprovalId: string, decision: "approve" | "deny") => {
      setLoading(true);
      setError(null);
      try {
        const result = await decideApproval(apiBaseUrl, pendingApprovalId, decision);
        applySuccess(
          result.answer,
          result.requestId,
          result.trace,
          result.conversationId,
        );
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Erro ao registrar decisão.",
        );
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, applySuccess],
  );

  return {
    messages,
    loading,
    error,
    sendMessage,
    retry,
    decide,
  };
}