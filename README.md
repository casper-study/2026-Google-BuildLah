# Tactical-Mind Sandbox (2026-Google-BuildLah)

A Cloud Run-ready, stateless web tactical sandbox demonstrating how a **Single Generative AI Commander (Google Gemini)** reads custom 2D grid terrain, organizes solo or multi-NPC squads to execute modern tactical maneuvers, and transparently surfaces its reasoning and unit orders in real time.

For architecture and MVP specifications, see [MVP_PLAN.md](./MVP_PLAN.md) and [AGENTS.md](./AGENTS.md).

## Key Features
- **Custom Grid Map Editor**: Paint walls (`#`), half-cover (`=`), difficult terrain (`~`), objectives (`★`), and friendly/enemy tokens (`A1`, `S1`, `H1`, `E1`...) — including mid-battle terrain edits.
- **Dual Combat Modes**:
  - **Turn-Based**: Synchronous AI reasoning + animated movement and fire resolution per turn (Step Turn & Auto Run).
  - **Real-Time**: Asynchronous **Slow Loop (Gemini AI) + Fast Loop (60FPS Canvas / A* / Combat)** so units move and fight smoothly while waiting on LLM decisions.
- **White-Box AI Brain Panel**: Displays live tactical assessment, squad intent, replan triggers, per-unit order cards (with canvas hover highlighting), and a **collapsible System Prompt editor** preloaded with the Modern Squad Tactical Doctrine.
- **Cloud Run Deployment Rules Compliance**:
  - HTTP server binds to `0.0.0.0` and reads `PORT` from environment variables (defaults to `8080`).
  - Completely stateless runtime (no local disk persistence or browser secret persistence).
  - Exposes `GET /healthz` returning HTTP `200` (`{"status":"ok"}`).
  - Uses the official `@google/genai` SDK on the server side reading `GEMINI_API_KEY` from environment variables (plus an **Offline Mock AI** mode for zero-key testing).

## Getting Started (Local Development)

```bash
npm install
# Set GEMINI_API_KEY in your shell or .env file (optional; Mock AI works without a key)
npm run dev
```

Open `http://localhost:8080` (or the configured `PORT`).

## Production Build & Server

```bash
npm run build
npm start
```

- Serves the built SPA from `dist/` along with `/healthz`, `/api/config`, and `/api/tactical-decide` on `0.0.0.0:${PORT:-8080}`.

## Docker / Cloud Run

```bash
docker compose up --build
```

## Scripts
- `npm run dev`: Start Vite dev server on `0.0.0.0:${PORT:-8080}` with `/healthz` and `/api/*` middleware
- `npm run build`: Type-check (`tsc -b`) and build production bundle to `dist/`
- `npm start`: Run stateless Node production server (`server.mjs`)
- `npm test`: Run Vitest engine and server tests
