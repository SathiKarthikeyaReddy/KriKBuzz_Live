# ARCHITECTURE.md — Krikbuzz Live

## 1. High-Level System Diagram

```mermaid
flowchart TB
    subgraph Clients["Clients (Mobile-first React 19 PWA)"]
        C1["Fan Browser / Phone"]
        C2["50+ Concurrent WS Clients"]
        SW["Service Worker\n(Offline Scorecard + Web Push)"]
    end

    subgraph Edge["HTTP & WebSocket Tier (Node.js 22 + Express + ws)"]
        API["REST API\n/api/auth, /matches, /predictions,\n/chat, /ask, /simulate, /push"]
        HUB1["WS Hub Instance 1\n/ws?matchId=<id>&since=<seq>"]
        HUB2["WS Hub Instance 2\n(Optional Horizontal Scale)"]
        SIM["Demo Ball Simulator\n(always-live, <= 2.5s/ball)"]
    end

    subgraph Data["Persistence & Fan-out"]
        DB[("PostgreSQL (prod)\nSQLite node:sqlite (dev/test)")]
        REDIS[("Redis Pub/Sub\n(G1 optional, memory fallback)")]
    end

    subgraph AI["Pluggable AI Layer (Non-blocking & Grounded)"]
        PROV["AiProvider Adapter\n(Gemini / Groq / OpenRouter / OpenAI / None)"]
        GUARD["Numeric Fact Verifier\n& Out-of-Scope Gate"]
    end

    C1 <-->|HTTPS JSON| API
    C1 <-->|WSS| HUB1
    C2 <-->|WSS| HUB2
    C1 --- SW

    SIM -->|atomic ball + seq| DB
    API --> DB
    HUB1 -->|replay missed seq| DB
    HUB2 -->|replay missed seq| DB

    API -->|publish events| REDIS
    SIM -->|publish balls| REDIS
    REDIS -->|pSubscribe krikbuzz:match:*| HUB1
    REDIS -->|pSubscribe krikbuzz:match:*| HUB2

    API --> GUARD --> PROV
    SIM -.->|async fire-and-forget| PROV
```

---

## 2. Relational Data Model

```mermaid
erDiagram
    USERS ||--o{ PREDICTIONS : places
    USERS ||--o{ CHAT_MESSAGES : sends
    MATCHES ||--o{ BALLS : records
    MATCHES ||--o{ PREDICTIONS : scopes
    MATCHES ||--o{ CHAT_MESSAGES : hosts
    MATCHES ||--o{ INNINGS_SUMMARIES : summarizes
    MATCHES ||--o{ PUSH_SUBSCRIPTIONS : notifies

    USERS {
        text id PK
        text email UK
        text name
        text password_hash "scrypt salt:hash"
        text role "fan | admin"
        text created_at
    }

    MATCHES {
        text id PK "always-live id: demo"
        text title
        text status "live | innings_break | completed"
        int max_overs
        int current_cycle "increments on loop"
        int current_innings "1 | 2"
        int target
        int last_seq "strictly monotonic forever"
        text result_text
    }

    BALLS {
        text id PK
        text match_id FK
        int cycle
        int seq "UNIQUE(match_id, seq)"
        int innings "1 | 2"
        int over_number
        int ball_in_over
        text display_over
        int runs_off_bat
        int extras
        text extra_type
        int total_runs
        int is_legal
        int is_wicket
        text commentary
        text commentary_source "ai | template"
    }

    PREDICTIONS {
        text id PK
        text match_id FK
        int cycle
        text user_id FK
        int innings
        int over_number
        text bucket "0-5 | 6-10 | 11+"
        int actual_runs
        text actual_bucket
        int points_awarded "10 | 3 | 0"
        int scored
    }

    CHAT_MESSAGES {
        text id PK
        text match_id FK
        text user_id FK
        text text
        text created_at
    }

    INNINGS_SUMMARIES {
        text id PK
        text match_id FK
        int cycle
        int innings
        text summary
        text highlights_json
        text source "ai | template"
    }
```

### Key Integrity Constraints
- **`UNIQUE (match_id, seq)`** on `balls`: Guarantees zero duplicate sequence numbers even under concurrent writes.
- **`UNIQUE (match_id, cycle, user_id, innings, over_number)`** on `predictions`: Database-enforced guarantee of at most one prediction per fan per over.
- **`CHECK (role IN ('fan', 'admin'))`** on `users`: Public signup always writes `'fan'` server-side.
- **Strictly monotonic `seq` across looping `demo` cycles**: When a demo match finishes both innings and loops, `current_cycle` increments while `last_seq` **never resets**. The scorecard computes strictly from the latest `cycle`, while `/balls?since=<seq>` and `/ws?since=<seq>` stay monotonic forever.

---

## 3. Core Engineering Decisions (Walkthrough Deep-Dives)

### A. How a Reconnecting Fan Gets Missed Balls (Zero Gaps, Zero Duplicates)
A naive implementation either queries the database first (missing balls emitted during the DB read) or subscribes to live broadcasts first (delivering live balls out of order before missed ones).

In `server/src/ws/hub.ts`, every socket uses a **4-step state machine**:
1. **Register in `replaying` state** in the match room with an empty `pendingLiveQueue` *before* querying the database. Any live ball broadcast during the query is buffered instead of lost.
2. **Query & replay missed balls** from the database (`WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`), tracking `lastSentSeq`.
3. **Emit `replay_complete`**, then **drain `pendingLiveQueue`** in order while dropping any message with `seq <= lastSentSeq`.
4. **Flip to `live` mode**. All subsequent live deliveries satisfy `seq > lastSentSeq` and are pushed immediately.

On the client (`client/src/api/ws.ts`), reconnects use **exponential backoff with jitter** and pass the latest received `seq` via `/ws?matchId=<id>&since=<lastSeq>`.

### B. How We Stop the AI From Inventing Stats
We use **3 layers of defense** in `server/src/ai/ask.ts`, `commentary.ts`, and `provider.ts`:
1. **Authoritative Fact Context**: The LLM never reads raw chat or guesses scores. `cricket/engine.ts` computes an exact JSON fact sheet directly from persisted `balls` (runs, wickets, legal-ball overs, CRR/RRR, batters, bowlers, extras, fall of wickets, over summaries).
2. **Pre-LLM Out-of-Scope Gate**: Regex guardrails immediately refuse questions our schema cannot answer (weather, pitch reports, player salary/age/auction price, career history, ball speed/telemetry, future win predictions) without calling the LLM.
3. **Post-LLM Numeric Verifier**: Every number token in the LLM output is extracted and checked against the set of numbers present in the supplied JSON fact sheet. If the LLM invents even a single ungrounded number, the output is discarded and replaced with our verified deterministic answer generator.

For **per-ball commentary**, the live ball is persisted and broadcast *immediately* with a crisp deterministic template line; LLM enrichment runs fire-and-forget asynchronously and pushes a `commentary` patch message when verified — so **AI latency or rate limits NEVER block the live feed**.

### C. Pluggable Multi-Provider AI Architecture
`server/src/ai/provider.ts` abstracts LLM calls behind a single `AiProvider` interface:
- `gemini` — Google Gemini REST API (`GEMINI_API_KEY`, default `gemini-3.5-flash-lite`)
- `groq` — OpenAI-compatible Groq endpoint (`GROQ_API_KEY`, default `llama-3.1-8b-instant`)
- `openrouter` — OpenRouter (`OPENROUTER_API_KEY`)
- `openai` / `custom` — Any OpenAI-compatible `AI_BASE_URL` + `AI_API_KEY` + `AI_MODEL`
- `none` — Pure deterministic grounded fallback

Setting `AI_PROVIDER=auto` selects the first configured key cleanly and falls back gracefully if quotas exhaust.

### D. What Breaks First at 100,000 Concurrent Fans (and How to Scale)
At 100,000 concurrent fans watching one match:
1. **First bottleneck — Single-node WebSocket memory & fan-out CPU**: 100k TLS sockets + `JSON.stringify` per fan exceeds one Node process's event loop and memory budget.
   - *Fix*: Pre-serialize each ball payload **once** as a UTF-8 `Buffer`, run 10–20 stateless WS gateway pods behind an L4/L7 load balancer (5k–10k sockets each), and connect them with **Redis Pub/Sub** (already implemented in `ws/pubsub.ts` — upgrade to **Redis Cluster** or **Kafka/NATS** for fan-out durability).
2. **Second bottleneck — Database thundering herd on reconnect spikes**: If a mobile tower blips and 15,000 fans reconnect with `?since=<seq>` simultaneously, Postgres receives 15k range queries in 1 second.
   - *Fix*: Cache the last ~100 deliveries of hot matches in a **Redis ring buffer/stream (`XREAD`)** or serve recent balls from an in-memory per-pod ring buffer backed by Postgres only for deep historical replays; add jittered client backoff (already implemented!).
3. **Third bottleneck — In-process rate limiter & chat broadcast storm**:
   - *Fix*: Move `SlidingWindowRateLimiter` to **Redis atomic Lua script / sorted set** so the 5 msgs / 10s limit is global across all pods; coalesce high-volume chat messages into 100–250ms micro-batches when chat velocity explodes.
4. **Fourth bottleneck — LLM rate limits & cost**:
   - *Fix*: Ball commentary is generated **once per ball** (only ~120–240 calls per T20 match regardless of viewer count!). Add semantic caching / TTL for identical "Ask the match" questions per `lastSeq` (e.g., 50,000 fans asking "who is the top scorer?" hit cache, not the LLM).

---

## 4. Trade-offs Made
| Decision | Benefit | Trade-off |
|---|---|---|
| Single `DatabaseAdapter` supporting both `pg` (Postgres) and `node:sqlite` | Zero-friction local dev & fast in-memory CI tests; real Postgres in prod | SQL must stick to portable ANSI syntax (`$1`..`$n` sequential params) |
| Server computes full scorecard from active `cycle`'s balls | Impossible for scorecard totals to drift out of sync with deliveries | Fine for T20 (~240 balls); for 5-day Tests, materialize snapshots every over |
| Monorepo Docker image serving API + WS + built SPA | Single free-tier service to host, same-origin cookies/WS, zero CORS pain | Static frontend isn't edge-CDN cached unless optionally split to Vercel |
| Rule-based moderation fast-path + LLM second pass | Instant HTTP 422 for obvious abuse even when AI key is absent/slow | Subtle sarcasm may rely on LLM availability (fails open on transient API errors) |
