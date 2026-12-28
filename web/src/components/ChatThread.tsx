import { ApprovalCard } from "./ApprovalCard.js";
import type { ChatMessage } from "../hooks/useChat.js";

interface ChatThreadProps {
  messages: ChatMessage[];
  loading: boolean;
  onOpenTrace: (message: ChatMessage) => void;
  onDecide: (pendingApprovalId: string, decision: "approve" | "deny") => void;
}

export function ChatThread({
  messages,
  loading,
  onOpenTrace,
  onDecide,
}: ChatThreadProps) {
  if (messages.length === 0 && !loading) {
    return (
      <div className="empty-state" role="status">
        <h2 style={{ marginTop: 0 }}>Nenhuma mensagem ainda</h2>
        <p className="text-muted">
          Envie a primeira pergunta sobre alertas, incidentes ou operação.
        </p>
      </div>
    );
  }

  return (
    <div className="chat-thread" aria-busy={loading} aria-live="polite">
      {messages.map((message) => (
        <article
          key={message.id}
          className={`message message-${message.role}`}
        >
          <div>{message.content}</div>
          {message.role === "assistant" &&
          (message.trace || message.pendingApprovalId) ? (
            <AssistantMeta
              message={message}
              onOpenTrace={onOpenTrace}
              onDecide={onDecide}
            />
          ) : null}
        </article>
      ))}
      {loading ? (
        <p role="status" className="text-muted">
          Aguardando resposta do agente…
        </p>
      ) : null}
    </div>
  );
}

function AssistantMeta({
  message,
  onOpenTrace,
  onDecide,
}: {
  message: ChatMessage;
  onOpenTrace: (message: ChatMessage) => void;
  onDecide: (pendingApprovalId: string, decision: "approve" | "deny") => void;
}) {
  return (
    <div className="message-meta">
      {message.pendingApprovalId ? (
        <ApprovalCard
          summary={message.pendingSummary ?? message.content}
          onApprove={() => onDecide(message.pendingApprovalId!, "approve")}
          onDeny={() => onDecide(message.pendingApprovalId!, "deny")}
        />
      ) : (
        <button
          type="button"
          className="link-button"
          onClick={() => onOpenTrace(message)}
        >
          Ver raciocínio
        </button>
      )}
    </div>
  );
}