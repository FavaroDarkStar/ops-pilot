import { tool } from "@langchain/core/tools";
import { z } from "zod";

export type FetchFn = typeof fetch;

export const STATUS_URL = {
  github: "https://www.githubstatus.com/api/v2/status.json",
  cloudflare: "https://www.cloudflarestatus.com/api/v2/status.json",
} as const;

export type ProviderName = keyof typeof STATUS_URL;

export const statusSchema = z.object({
  status: z.object({
    indicator: z.string().min(1),
    description: z.string().min(1),
  }),
});

const inputSchema = z.object({
  provider: z
    .enum(["github", "cloudflare"])
    .default("github")
    .describe(
      'Provedor externo: "github" (default) ou "cloudflare". Use github para dependência de GitHub; cloudflare para CDN/DNS/proxy Cloudflare.',
    ),
});

export function createCheckProviderStatusTool(fetchFn: FetchFn = globalThis.fetch) {
  return tool(
    async ({ provider }) => {
      return fetchProviderStatus(provider, fetchFn);
    },
    {
      name: "check_provider_status",
      description:
        "Consulta a statuspage pública de um provedor externo (GitHub ou Cloudflare). Use quando houver suspeita de problema externo, a dúvida for “é o nosso ou do provedor?”, ou uma dependência estiver fora do ar. Não use para alertas, incidentes ou runbooks internos, nem para provedores fora de github e cloudflare.",
      schema: inputSchema,
    },
  );
}

export async function fetchProviderStatus(
  provider: ProviderName,
  doFetch: FetchFn = globalThis.fetch,
): Promise<string> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await doFetch(STATUS_URL[provider], {
        signal: AbortSignal.timeout(5000),
      });
      if (response.status >= 500) {
        throw new Error(`upstream ${response.status}`);
      }
      if (!response.ok) {
        return `status page de ${provider} respondeu HTTP ${response.status}`;
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return `nao consegui consultar o status de ${provider} (${message})`;
      }

      const parsed = statusSchema.safeParse(payload);
      if (!parsed.success) {
        return `nao consegui consultar o status de ${provider} (invalid response)`;
      }

      const { status } = parsed.data;
      return `${provider} esta ${status.indicator}: ${status.description}`;
    } catch (error) {
      if (attempt === 2) {
        const message = error instanceof Error ? error.message : String(error);
        return `nao consegui consultar o status de ${provider} (${message})`;
      }
    }
  }
  return "unreachable";
}
