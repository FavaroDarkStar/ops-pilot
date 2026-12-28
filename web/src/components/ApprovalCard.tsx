interface ApprovalCardProps {
  summary: string;
  disabled?: boolean;
  onApprove: () => void;
  onDeny: () => void;
}

export function ApprovalCard({
  summary,
  disabled,
  onApprove,
  onDeny,
}: ApprovalCardProps) {
  return (
    <div className="approval-card" role="region" aria-label="Ação pendente de aprovação">
      <h3 style={{ margin: 0 }}>Aprovação necessária</h3>
      <p style={{ margin: 0 }}>{summary}</p>
      <div className="approval-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={disabled}
          onClick={onApprove}
        >
          Aprovar
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={disabled}
          onClick={onDeny}
        >
          Negar
        </button>
      </div>
    </div>
  );
}