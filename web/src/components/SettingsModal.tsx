interface SettingsModalProps {
  open: boolean;
  draftUrl: string;
  urlError: string | null;
  onDraftChange: (value: string) => void;
  onSave: () => boolean;
  onClose: () => void;
}

export function SettingsModal({
  open,
  draftUrl,
  urlError,
  onDraftChange,
  onSave,
  onClose,
}: SettingsModalProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <h2 id="settings-title">Configurações</h2>
        <label htmlFor="api-url">
          URL base da API
          <input
            id="api-url"
            type="url"
            value={draftUrl}
            onChange={(event) => onDraftChange(event.target.value)}
            aria-invalid={urlError ? true : undefined}
            aria-describedby={urlError ? "api-url-error" : undefined}
          />
        </label>
        {urlError ? (
          <p id="api-url-error" role="alert" className="text-muted">
            {urlError}
          </p>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (onSave()) {
                onClose();
              }
            }}
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}