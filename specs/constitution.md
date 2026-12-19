<!--
Sync Impact Report
- Version change: 0.0.0 → 1.0.0 (MAJOR: constitution inicial deste repo; stack alinhada a package.json e .cursor/rules/opspilot.mdc)
- Modified principles: todos (texto antigo de outro projeto substituído)
- Added sections: Versioning metadata (Version / Ratified / Last Amended); contexto Cursor (.cursor/rules, .cursor/permissions.json)
- Removed sections: referências a SQLite/node:sqlite, MySQL sem Sequelize, .github/copilot-instructions.md, dotenv
- Templates requiring updates:
  - .specify/memory/constitution.md — ✅ mesma constitution (Spec Kit lê este arquivo)
  - .cursor/rules/opspilot.mdc — ✅ já descreve stack e fluxo
  - .specify/templates/plan-template.md — Constitution Check genérico; sem banco antigo
- Follow-up TODOs: nenhuma spec de feature ainda
-->

# Constitution - OpsPilot

Princípios não-negociáveis que toda spec, plano, tarefa e código seguem.

1. **Agente no centro.** O produto é um grafo LangGraph servido sobre OpenRouter. Toda nova capacidade operacional vira nó ou ferramenta do grafo; Express, Sequelize e PostgreSQL são infraestrutura de suporte.
2. **Camadas explícitas (MVC).** Dependências fluem em uma única direção: `Controller (HTTP/CLI) → Service (domínio + grafo) → Model (Sequelize/PostgreSQL)`. Nada salta camadas. O domínio não faz I/O diretamente.
3. **Validação na fronteira.** Toda entrada externa (HTTP, CLI, saída do LLM) é validada com `zod` antes de entrar no grafo ou no domínio.
4. **Erros são de domínio.** Falhas previsíveis viram classes de erro, traduzidas em status HTTP ou saída CLI na borda (controller/middleware).
5. **Teste é parte da tarefa.** Nenhuma lógica nova entra sem teste em `node:test`. `npm run typecheck` e `npm test` sempre verdes antes de commit.
6. **Funções puras.** Lógica de domínio é função pura e imutável; efeitos colaterais ficam nas bordas (HTTP, banco, LLM, filesystem).
7. **Segurança por padrão.** Sem segredos no repo; nunca ler `.env`. Variáveis via `--env-file` nativo do Node (sem `dotenv`). Ações destrutivas passam pela allow/deny em `.cursor/permissions.json`, não pela confiança no modelo.
8. **Spec antes de código.** Mudanças relevantes passam por `speckit.specify → speckit.plan → speckit.tasks → speckit.implement`, com revisão humana entre as fases. Specs são versionadas em `specs/`.
9. **Pequeno e reversível.** Cada tarefa cabe em um commit.

## Stack obrigatória

Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`), `zod`, `node:test` via `tsx`, LangChain + LangGraph → OpenRouter (`@langchain/core`, `@langchain/langgraph`, `@langchain/openai`), Express, PostgreSQL via Sequelize (`sequelize` + `pg`). Sem `dotenv`.

Comandos: `npm run dev`, `npm run arena`, `npm run bench`, `npm test`, `npm run typecheck`.

## Governance

Esta constitution prevalece sobre práticas ad hoc. Emendas exigem atualização deste arquivo **e** de `.specify/memory/constitution.md`, bump de versão semântica e propagação a `.cursor/rules/opspilot.mdc` (memória do agente no Cursor) e aos templates Spec Kit. Reviews MUST verificar conformidade com os princípios e com a stack obrigatória.

Instruções persistentes do agente: `.cursor/rules/` (não `.github/copilot-instructions.md`). Allow/deny de terminal: `.cursor/permissions.json`. Skills Spec Kit: `.cursor/skills/speckit-*`.

**Version**: 1.0.0 | **Ratified**: 2026-12-19 | **Last Amended**: 2026-12-19
