import { useState } from "react";

import { ChatComposer } from "./components/ChatComposer.js";
import { ChatThread } from "./components/ChatThread.js";
import { SettingsModal } from "./components/SettingsModal.js";
import { ThemeToggle } from "./components/ThemeToggle.js";
import { TraceDrawer } from "./components/TraceDrawer.js";
import { useChat } from "./hooks/useChat.js";
import { useSettings } from "./hooks/useSettings.js";

export default function App() {
  const {
    apiBaseUrl,
    draftUrl,
    setDraftUrl,
    urlError,
    saveDraftUrl,
    settings,
    setTheme,
  } = useSettings();
  const { messages, loading, error, sendMessage, retry, decide } =
    useChat(apiBaseUrl);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [traceMessage, setTraceMessage] = useState<
    import("./hooks/useChat.js").ChatMessage | null
  >(null);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>War room</h1>
        <div className="header-actions">
          <ThemeToggle theme={settings.theme} onChange={setTheme} />
          <button
            type="button"
            className="icon-button"
            aria-label="Configurações"
            onClick={() => {
              setDraftUrl(settings.apiBaseUrl);
              setSettingsOpen(true);
            }}
          >
            ⚙
          </button>
        </div>
      </header>

      {error ? (
        <div className="error-banner" role="alert">
          <p style={{ marginTop: 0 }}>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      ) : null}

      <section className="chat-panel" aria-label="Conversa com o agente">
        <ChatThread
          messages={messages}
          loading={loading}
          onOpenTrace={setTraceMessage}
          onDecide={(id, decision) => void decide(id, decision)}
        />
        <ChatComposer disabled={loading} onSend={(text) => void sendMessage(text)} />
      </section>

      <SettingsModal
        open={settingsOpen}
        draftUrl={draftUrl}
        urlError={urlError}
        onDraftChange={setDraftUrl}
        onSave={saveDraftUrl}
        onClose={() => setSettingsOpen(false)}
      />

      <TraceDrawer
        open={traceMessage !== null}
        events={traceMessage?.trace ?? []}
        onClose={() => setTraceMessage(null)}
      />
    </div>
  );
}