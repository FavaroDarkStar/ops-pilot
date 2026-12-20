# Specification Quality Checklist: Servidor MCP do OpsPilot

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Número 007: 001 núcleo, 002 arena, 003 reflexão, 004 API HTTP, 005 SQLite, 006 status de provedores.
- FRs citam `src/mcp/server.ts`, `@modelcontextprotocol/sdk`, stdio, `console.log`/stderr, script `mcp` e `--env-file` de propósito: o input do usuário fixou o contrato técnico de aceite. User stories e SC-001–SC-004 permanecem orientados a resultado (descobrir tools, operar o mesmo plantão, rejeitar entrada inválida).
- Item "No implementation details" / "technology-agnostic" nos SC: SC-005 e SC-006 citam `console.log`, `npm run mcp`, `npm test` e `npm run typecheck` porque o pedido tornou o canal stdio e o harness do projeto critérios de aceite (padrão já usado nas specs 001–006).
- O pedido escreve `tsx stc/mcp/server.ts`; Assumptions fixam `src/mcp/server.ts`.
- Env: o MCP precisa de `OPSPILOT_DB`, não das chaves OpenRouter; o script carrega `.env` via `--env-file`.
- Escopo do catálogo MCP: só o trio pedido; as outras três tools do agente ficam de fora.
- Fonte única: schemas e descrições MUST ser os mesmos objetos/definições das tools existentes, sem cópia.
- Nenhum [NEEDS CLARIFICATION]: defaults documentados em Assumptions.
- Pronto para `/speckit.plan` (ou `/speckit.clarify` se quiser incluir as outras tools no MCP ou exigir testes de invocação além da listagem).
