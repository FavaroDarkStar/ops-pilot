import { useState } from "react";

interface ChatComposerProps {
  disabled?: boolean;
  onSend: (message: string) => void;
}

export function ChatComposer({ disabled, onSend }: ChatComposerProps) {
  const [value, setValue] = useState("");

  return (
    <form
      className="chat-composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() === "") {
          return;
        }
        onSend(value);
        setValue("");
      }}
    >
      <label htmlFor="chat-input" className="sr-only">
        Mensagem para o agente
      </label>
      <textarea
        id="chat-input"
        value={value}
        disabled={disabled}
        placeholder="Descreva a situação do plantão…"
        onChange={(event) => setValue(event.target.value)}
      />
      <div className="chat-composer-actions">
        <button type="submit" className="btn btn-primary" disabled={disabled}>
          Enviar
        </button>
      </div>
    </form>
  );
}