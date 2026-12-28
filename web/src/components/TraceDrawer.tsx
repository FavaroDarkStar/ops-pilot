import { useEffect, useRef } from "react";

import type { TraceEventDto } from "../api/schemas.js";

interface TraceDrawerProps {
  open: boolean;
  events: TraceEventDto[];
  onClose: () => void;
}

export function TraceDrawer({ open, events, onClose }: TraceDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="trace-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="trace-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trace-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="trace-header">
          <h2 id="trace-title" style={{ margin: 0 }}>
            Raciocínio do agente
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="icon-button"
            aria-label="Fechar raciocínio"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="trace-list" role="list">
          {events.length === 0 ? (
            <p role="status" className="empty-state text-muted">
              Nenhum raciocínio disponível para esta resposta.
            </p>
          ) : (
            events.map((event, index) => (
              <article
                key={`${event.type}-${index}`}
                className="trace-item"
                role="listitem"
              >
                <div className="trace-type">{event.type}</div>
                <p className="trace-content">{event.content}</p>
                {event.tool ? (
                  <div className="trace-meta">
                    {event.tool}
                    {event.toolArgs
                      ? ` ${JSON.stringify(event.toolArgs, null, 0)}`
                      : ""}
                  </div>
                ) : null}
                {event.node || event.route || event.from || event.to ? (
                  <div className="trace-meta">
                    {[
                      event.node,
                      event.route,
                      event.reason,
                      event.from && event.to
                        ? `${event.from} → ${event.to}`
                        : event.from || event.to,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}