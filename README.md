# Krikbuzz Live

A real-time, mobile-first cricket match centre with <1s WebSocket fan-out, gap-free reconnect replay, next-over fan predictions & live leaderboard, AI-moderated chat, non-blocking per-ball AI commentary, and strictly grounded "Ask the match" Q&A.

---

## Live Links & Demo Accounts

- **Live URL**: https://krikbuzz-live-ljqb.onrender.com
- **GitHub Repo**: `https://github.com/SathiKarthikeyaReddy/KriKBuzz_Live`

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Fan** | `fan@krikbuzz.live` | `Fan@12345` | Predictions, chat, ask AI, live feed |
| **Admin** | `admin@krikbuzz.live` | `Admin@12345` | Everything above + `POST /api/matches/:id/simulate` & Admin Controls |

*(Override seeded credentials anytime via `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_FAN_EMAIL`, `DEMO_FAN_PASSWORD` env vars.)*

---

## Feature Status Matrix

| Req | Feature | Status |
|---|---|---|
| **M1** | Auth (signup/login, JWT Bearer, scrypt hashing, server-enforced `fan`/`admin` roles) | Complete |
| **M2** | Sequenced ball feed, exact scorecard (runs, wickets, legal-ball overs, CRR/RRR), looping `demo` match (≤ 2.5s/ball) | Complete |
| **M3** | WebSocket hub at `/ws?matchId=<id>&since=<seq>`, <1s fan-out (50-client verified), ordered replay-before-live | Complete |
| **M4** | Next-over predictions (`0-5`, `6-10`, `11+`), pre-over lock, DB unique constraint, 10/3/0 scoring, live leaderboard | Complete |
| **M5** | Realtime match chat, sliding-window rate limit (5 msgs / 10s → HTTP `429`), AI + rule moderation (abuse → HTTP `422`) | Complete |
| **M6** | (a) Non-blocking 1-line AI commentary per ball; (b) Grounded "Ask the match" with numeric verifier & refusal gate | Complete |
| **M7** | Mobile-first dark broadcast UI, loading/empty/error states, keyboard nav, ARIA live regions | Complete |
| **G1** | Redis Pub/Sub adapter for scaling WebSocket hub across 2+ instances (graceful in-memory fallback) | Complete |
| **G2** | AI innings summary with 3 grounded highlights when each innings completes | Complete |
| **Bonus** | Offline PWA scorecard (Service Worker + localStorage snapshot), Web Push wicket alerts (VAPID), Voice "Ask the match" (Web Speech API) | Complete |

---

## Required API & WebSocket Contract

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/health` | Public | Returns `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (always assigns `fan` role) |
| `POST /api/auth/login` | Public | `{ email, password }` → `200 { token, user }` |
| `GET /api/matches` | Public | Lists matches including always-live `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ "balls": [...] }` every delivery with `seq > since` ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | JSON frames with `"type": "ball"` and strictly increasing integer `"seq"` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where `bucket` ∈ `0-5`, `6-10`, `11+` |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked standings |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`; `429` over 5 msgs/10s; `422` abusive content |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ "answer": "...", grounded, refused, sources }` |
| `POST /api/matches/:id/simulate` | **Admin only** | `401` unauthenticated, `403` fan, `201` admin |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js ≥ 22.0.0** (uses native `node:sqlite` for zero-config local persistence)
- Optional: PostgreSQL (`DATABASE_URL=postgresql://...`) and Redis (`REDIS_URL=redis://...`)

### 1. Install & Configure
```bash
npm install
cp .env.example .env
```
Edit `.env` to add your preferred free-tier AI key (Gemini by default, or Groq / OpenRouter / any OpenAI-compatible API):
```env
AI_PROVIDER=auto
GEMINI_API_KEY=your_gemini_key_here
# Or switch anytime:
# AI_PROVIDER=groq
# GROQ_API_KEY=your_groq_key_here
# Or custom OpenAI-compatible API:
# AI_PROVIDER=custom
# AI_BASE_URL=https://api.example.com/v1
# AI_API_KEY=your_key
# AI_MODEL=your-model
```
*(Without an API key, the app still runs cleanly in deterministic data-grounded fallback mode.)*

### 2. Run Dev Servers
```bash
npm run dev
```
- Frontend (Vite + HMR): `http://localhost:5173`
- Backend + WebSocket: `http://localhost:4000`

### 3. Build & Run Production Locally
```bash
npm run build
npm start
```

### 4. Multi-Instance Redis Scaling Test (G1)
```bash
docker compose up --build
```
Starts Postgres, Redis, `app-1` (port 4001, simulator ON), and `app-2` (port 4002, simulator OFF receiving every live ball from `app-1` via Redis pub/sub).

---

## Testing & Verification

```bash
# Type-check server & client
npm run typecheck

# Unit + full API/WS contract integration tests (M1–M6)
npm test

# 50-client concurrent WebSocket fan-out (<1s) + reconnect replay test
npm run test:load

# Test against a LIVE deployed link:
TARGET_URL=https://your-app.onrender.com ADMIN_EMAIL=admin@krikbuzz.live ADMIN_PASSWORD=... npm run test:load
```

---

## Deployment (Free Tier — Stays Up Through 31 Jan)

### Option A: One-Click Render Blueprint (Recommended — includes WebSocket support)
1. Push this repo to GitHub.
2. On [Render](https://render.com), click **New → Blueprint** and select this repository (`render.yaml` is included).
3. Add optional env vars: `GEMINI_API_KEY`, `DATABASE_URL` (e.g., [Neon](https://neon.tech) free Postgres for persistent history across redeploys), and `REDIS_URL` (e.g., [Upstash](https://upstash.com) free Redis for G1).
4. Render builds the multi-stage `Dockerfile` and serves API + WebSocket + built React PWA on one HTTPS/WSS URL.

### Option B: Split Frontend (Vercel) + Backend (Render/Railway/Fly.io)
Deploy `client/` on Vercel with `VITE_API_URL=https://your-backend.onrender.com` and `VITE_WS_URL=wss://your-backend.onrender.com`.

---

## AI Usage Log

This project was built using Antigravity (Gemini) acting across product design, system architecture, full-stack TypeScript development, automated testing, and documentation review. Every architectural decision, security check, replay protocol, and AI grounding guardrail was reviewed, unit/integration tested, and verified before committing.

- **Runtime AI usage inside the app**:
  - Per-ball 1-line commentary (`server/src/ai/commentary.ts`) — strictly from single-ball JSON, async non-blocking, numeric-verified.
  - "Ask the match" Q&A (`server/src/ai/ask.ts`) — pre-LLM out-of-scope gate + fact-sheet grounding + post-LLM numeric verifier.
  - Chat moderation (`server/src/ai/moderation.ts`) — rule-based fast filter + LLM abuse classifier returning HTTP `422`.
  - Innings summaries (`server/src/ai/summary.ts`) — 3 grounded highlights at innings end.
- **Pluggable providers supported**: Google Gemini (default), Groq, OpenRouter, OpenAI, or any OpenAI-compatible API.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, ER schema, zero-gap reconnect replay protocol, AI grounding guardrails, and the 100,000-fan scaling analysis.
