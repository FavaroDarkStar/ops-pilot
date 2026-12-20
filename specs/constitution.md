<!--
Sync Impact Report
- Version change: 1.0.0 → 2.0.0 (MAJOR: stack obrigatória redefinida — PostgreSQL/Sequelize → SQLite via node:sqlite)
- Modified principles:
  - 1. Agente no centro — "Express, Sequelize e PostgreSQL" → "Express e SQLite"
  - 2. Camadas explícitas (MVC) — "Model (Sequelize/PostgreSQL)" → "Store (SQLite via node:sqlite)"
- Added sections: persistência de arquivo via OPSPILOT_DB; `:memory:` obrigatório em testes; sem ORM externo
- Removed sections: PostgreSQL via Sequelize (`sequelize` + `pg`) como stack obrigatória
- Templates requiring updates:
  - .specify/memory/constitution.md — ✅ mesma constitution (Spec Kit lê este arquivo)
  - .cursor/rules/opspilot.mdc — ✅ stack e pastas alinhadas a SQLite
  - .specify/templates/plan-template.md — Constitution Check genérico; sem banco antigo
- Follow-up TODOs: specs históricas (001–004) ainda citam PostgreSQL/JSON como persistência — fora do escopo desta emenda; corrigir na feature de persistência SQLite
-->

# Constitution - OpsPilot

Princípios não-negociáveis que toda spec, plano, tarefa e código seguem.

1. **Agente no centro.** O produto é um grafo LangGraph servido sobre OpenRouter. Toda nova capacidade operacional vira nó ou ferramenta do grafo; Express e SQLite são infraestrutura de suporte.
2. **Camadas explícitas (MVC).** Dependências fluem em uma única direção: `Controller (HTTP/CLI) → Service (domínio + grafo) → Store (SQLite via node:sqlite)`. Nada salta camadas. O domínio não faz I/O diretamente.
3. **Validação na fronteira.** Toda entrada externa (HTTP, CLI, saída do LLM) é validada com `zod` antes de entrar no grafo ou no domínio.
4. **Erros são de domínio.** Falhas previsíveis viram classes de erro, traduzidas em status HTTP ou saída CLI na borda (controller/middleware).
5. **Teste é parte da tarefa.** Nenhuma lógica nova entra sem teste em `node:test`. `npm run typecheck` e `npm test` sempre verdes antes de commit.
6. **Funções puras.** Lógica de domínio é função pura e imutável; efeitos colaterais ficam nas bordas (HTTP, banco, LLM, filesystem).
7. **Segurança por padrão.** Sem segredos no repo; nunca ler `.env`. Variáveis via `--env-file` nativo do Node (sem `dotenv`). Ações destrutivas passam pela allow/deny em `.cursor/permissions.json`, não pela confiança no modelo.
8. **Spec antes de código.** Mudanças relevantes passam por `speckit.specify → speckit.plan → speckit.tasks → speckit.implement`, com revisão humana entre as fases. Specs são versionadas em `specs/`.
9. **Pequeno e reversível.** Cada tarefa cabe em um commit.

## Stack obrigatória

Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`), `zod`, `node:test` via `tsx`, LangChain + LangGraph → OpenRouter (`@langchain/core`, `@langchain/langgraph`, `@langchain/openai`), Express, SQLite via `node:sqlite` (`DatabaseSync`). Persistência de arquivo configurável por `OPSPILOT_DB` (default `./data/opspilot.db`); `:memory:` obrigatório em testes. Sem ORM externo (sem Sequelize/PostgreSQL). Sem `dotenv`.

Comandos: `npm run dev`, `npm run arena`, `npm run bench`, `npm test`, `npm run typecheck`.

## Governance

Esta constitution prevalece sobre práticas ad hoc. Emendas exigem atualização deste arquivo **e** de `.specify/memory/constitution.md`, bump de versão semântica e propagação a `.cursor/rules/opspilot.mdc` (memória do agente no Cursor) e aos templates Spec Kit. Reviews MUST verificar conformidade com os princípios e com a stack obrigatória.

Instruções persistentes do agente: `.cursor/rules/` (não `.github/copilot-instructions.md`). Allow/deny de terminal: `.cursor/permissions.json`. Skills Spec Kit: `.cursor/skills/speckit-*`.

**Version**: 2.0.0 | **Ratified**: 2026-12-19 | **Last Amended**: 2026-12-20
