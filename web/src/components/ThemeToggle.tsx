interface ThemeToggleProps {
  theme: "system" | "light" | "dark";
  onChange: (theme: "system" | "light" | "dark") => void;
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  return (
    <label className="text-muted" style={{ fontSize: "0.875rem" }}>
      <span className="sr-only">Tema</span>
      <select
        aria-label="Tema da interface"
        value={theme}
        onChange={(event) =>
          onChange(event.target.value as ThemeToggleProps["theme"])
        }
      >
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Escuro</option>
      </select>
    </label>
  );
}