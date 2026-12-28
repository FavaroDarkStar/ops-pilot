# Quickstart: War room web

## Pré-requisitos

- Node 22, `.env` com OpenRouter (para respostas reais)
- `OPSPILOT_CORS_ORIGINS=http://localhost:5173` (default)

## API

```bash
npm run dev
```

## War room (dev)

```bash
cd web && npm install && npm run dev
```

Abrir `http://localhost:5173/opspilote/` (Vite com `base`).

1. Engrenagem → URL `http://localhost:3000` → Salvar
2. Enviar: `liste alertas firing`
3. **Ver raciocínio** na resposta
4. Pedir ação mutável: `abra um incidente critical em payments chamado Teste war room` → cartão 202 → Aprovar ou Negar

## Build estático

```bash
npm run web:build
npm run web:preview
```

Validar refresh em `/opspilote/`.

## Testes automatizados

```bash
npm test
npm run typecheck
```

Cobertura: CORS, 202/decide em `src/http/server.test.ts`.