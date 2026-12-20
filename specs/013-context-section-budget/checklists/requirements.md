# Specification Quality Checklist: Orçamento de Contexto por Seção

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

- Número 013: 001 núcleo, 002 arena, 003 reflexão, 004 API HTTP, 005 SQLite, 006 status de provedores, 007 MCP, 008 conversa persistente, 009 memória semântica, 010 refletor de aprendizado, 011 medição de contexto, 012 sumarização de histórico.
- FRs citam `src/context/context-builder.ts`, `CONTEXT_BUDGET_*`, tetos 200/1200/300, `floor(chars/4)`, `contextBreakdown`, `historyMessages`, `POST /chat` e `run(input: string)` de propósito: o input fixou o contrato técnico de aceite (padrão já usado nas specs 001–012). User stories e SC-001–SC-009 permanecem orientados a resultado (prompt previsível para o plantão, corte na ordem certa, tetos ajustáveis, validação sem rede).
- Item "No implementation details" / "technology-agnostic": o pedido tornou o montador, o prefixo de ambiente, os tetos e o teste de tetos baixos critérios de aceite. SC-001–SC-009 descrevem o resultado do plantonista e do laboratório; o harness (`npm test`, estratégia fake) fica nos FRs e na US4.
- Typo do input registrado: `seçÃo` = seção; `menor scrote` = menor score (pontuação do recall).
- Defaults documentados em Assumptions, sem [NEEDS CLARIFICATION]: variáveis `CONTEXT_BUDGET_SUMMARY` / `WINDOW` / `MEMORIES`; unidade `floor(chars/4)`; janela = overflow + 8 recentes; corte de itens inteiros; último item da janela/memória preservado se sozinho ainda passar do teto; resumo truncado pelo fim; variável inválida cai no padrão; arena/bench/MCP fora de escopo; sem orçamento global.
- Pronto para `/speckit.plan` (ou `/speckit.clarify` se o último item acima do teto dever ser omitido, se o resumo dever ser descartado em vez de truncado, ou se arena/bench também deverem passar pelo montador).
