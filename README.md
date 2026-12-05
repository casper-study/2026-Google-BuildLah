# Tactical-Mind Sandbox (2026-Google-BuildLah)

A pure-frontend web tactical sandbox demonstrating how a **Single Generative AI Commander (Google Gemini)** reads custom 2D grid terrain, organizes solo or multi-NPC squads to execute modern tactical maneuvers, and transparently surfaces its reasoning and unit orders in real time.

For architecture and full MVP specifications, see [MVP_PLAN.md](./MVP_PLAN.md).

## Key Features
- **Custom Grid Map Editor**: Paint walls (`#`), half-cover (`=`), difficult terrain (`~`), objectives (`★`), and friendly/enemy tokens (`A1`, `S1`, `H1`, `E1`...) — including mid-battle terrain edits!
- **Dual Combat Modes**:
  - **Turn-Based**: Synchronous AI reasoning + animated movement and fire resolution per turn (supports Step Turn & Auto Run).
  - **Real-Time**: Asynchronous **Slow Loop (Gemini AI) + Fast Loop (60FPS Canvas / A* / Combat)** so units move and fight smoothly while waiting on LLM decisions.
- **White-Box AI Brain Panel**: Displays live tactical assessment, squad intent, replan triggers, per-unit order cards (with canvas hover highlighting), and a **collapsible System Prompt editor** preloaded with the Modern Squad Tactical Doctrine.
- **Pure Frontend (BYOK + Offline Mock)**: Configure your Google Gemini API key directly in the UI (stored in `localStorage`) or via `.env.local` (`VITE_GEMINI_API_KEY`), or use the built-in **Offline Mock AI** with zero setup.

## Getting Started

```bash
npm install
npm run dev
```

Optional `.env.local` for local development:

```env
VITE_GEMINI_API_KEY=your_gemini_api_key_here
```

## Scripts
- `npm run dev`: Start local Vite dev server
- `npm run build`: Type-check (`tsc -b`) and build production bundle
- `npm test`: Run Vitest engine unit tests
