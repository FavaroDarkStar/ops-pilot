# Implementation Plan: Arena CLI Parse

**Branch**: `002-arena-cli-parse` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Emenda da 001 — parse da arena igual ao comando da aula.

## Summary

Corrigir `parseArgs` em `src/arena.ts` para: (1) juntar positionals como `input` quando `--input` não vier; (2) `--input` não vazio prevalece; (3) `--strategies` obrigatório com nomes `react` | `plan-and-execute`; (4) falhas viram `CliParseError` com frase humana, sem dump Zod. Testes só do parser, sem rede. **Não** tocar em LangGraph, tools ou store.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM `strict`

**Primary Dependencies**: `zod` (validação na fronteira), `node:test` via `tsx`

**Storage**: N/A (parse de argv)

**Testing**: `src/arena.test.ts` — `parseArgs` apenas

**Target Platform**: CLI `npm run arena`

**Project Type**: emenda de CLI existente

**Performance Goals**: parse síncrono, instantâneo

**Constraints**: FR-008 — sem mudanças no grafo; constitution: zod na fronteira, erros de domínio, testes verdes

**Scale/Scope**: um arquivo de parse + testes + contrato

## Constitution Check

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Grafo intocado |
| 2. MVC | ✅ PASS | Arena continua controller CLI |
| 3. Validação na fronteira | ✅ PASS | argv → `ArenaArgs` via parse + zod interno; erro humano na borda |
| 4. Erros de domínio | ✅ PASS | `CliParseError` |
| 5. Teste é parte da tarefa | ✅ PASS | três casos FR-007 |
| 6. Funções puras | ✅ PASS | `parseArgs` puro |
| 7. Segurança | ✅ PASS | não lê `.env` |
| 8. Spec antes de código | ✅ PASS | plan |
| 9. Pequeno e reversível | ✅ PASS | um commit lógico |

**Post-design**: sem violações.

## Project Structure

```text
specs/002-arena-cli-parse/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/arena-cli.md
└── tasks.md          # /speckit.tasks
```

```text
src/arena.ts              # parseArgs + main catch CliParseError
src/arena.test.ts         # testes FR-007
src/domain/errors.ts      # CliParseError
```

**Structure Decision**: emenda in-place do módulo da arena; sem pasta nova de agents.

## Complexity Tracking

> Sem violações.
