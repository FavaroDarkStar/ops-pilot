export class ApiClientError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.body = body;
  }
}

export function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

export async function apiFetch(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, init);
  } catch (cause) {
  const message =
      cause instanceof TypeError
        ? "Falha de rede ou CORS. Confira a URL da API, se o servidor está no ar e OPSPILOT_CORS_ORIGINS."
        : "Falha de rede ao chamar a API.";
    throw new Error(message, { cause });
  }
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}