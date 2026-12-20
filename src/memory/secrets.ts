const SECRET_MARKERS = [
  "senha",
  "password",
  "token",
  "api_key",
  "api-key",
  "secret",
  "credential",
  "credencial",
  "bearer ",
] as const;

export function looksLikeSecret(text: string): boolean {
  const lower = text.toLowerCase();
  if (SECRET_MARKERS.some((marker) => lower.includes(marker))) {
    return true;
  }
  return lower.includes("sk-") || lower.includes("ghp_");
}
