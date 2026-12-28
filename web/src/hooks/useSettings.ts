import { useEffect, useMemo, useState } from "react";

import { normalizeBaseUrl } from "../api/client.js";
import { settingsSchema } from "../api/schemas.js";

type UserSettings = {
  apiBaseUrl: string;
  theme: "system" | "light" | "dark";
};

const STORAGE_KEY = "opspilot.warroom.settings";
const DEFAULT_SETTINGS: UserSettings = {
  apiBaseUrl: "http://localhost:3000",
  theme: "system",
};

function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return DEFAULT_SETTINGS;
    }
    const parsed = settingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return DEFAULT_SETTINGS;
    }
    return {
      apiBaseUrl: normalizeBaseUrl(parsed.data.apiBaseUrl),
      theme: parsed.data.theme,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [draftUrl, setDraftUrl] = useState(settings.apiBaseUrl);
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    document.documentElement.dataset.theme =
      settings.theme === "system" ? "" : settings.theme;
  }, [settings]);

  const apiBaseUrl = useMemo(
    () => normalizeBaseUrl(settings.apiBaseUrl),
    [settings.apiBaseUrl],
  );

  function saveDraftUrl(): boolean {
    const parsed = settingsSchema.shape.apiBaseUrl.safeParse(draftUrl);
    if (!parsed.success) {
      setUrlError(parsed.error.issues[0]?.message ?? "URL inválida");
      return false;
    }
    setUrlError(null);
    setSettings((current) => ({
      ...current,
      apiBaseUrl: normalizeBaseUrl(parsed.data),
    }));
    return true;
  }

  function setTheme(theme: UserSettings["theme"]) {
    setSettings((current) => ({ ...current, theme }));
  }

  return {
    settings,
    apiBaseUrl,
    draftUrl,
    setDraftUrl,
    urlError,
    saveDraftUrl,
    setTheme,
  };
}

export type { UserSettings };