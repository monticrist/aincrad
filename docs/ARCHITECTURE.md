# AINCRAD — Technical Architecture

## 1. Shape: modular monolith

```
apps/web              React 19 + Vite. Presentation only. Never authoritative.
apps/server           Fastify 5 (REST; WebSocket from M4). Auth, persistence, activity worker.
packages/game-engine  Pure TypeScript simulation: RNG, XP, growth packages, proficiency, activities, (M4) combat.
packages/game-data    Static content + balance config (floors, weapons, skills, archetypes). Versioned.
packages/shared       API contracts (zod), i18n strings (ko), shared enums.
docs/                 Design, architecture, canon, UI system.
tests/e2e             Playwright browser verification.
```

Rules
- `game-engine` imports only `game-data` and `shared`. No I/O, no clock, no `Math.random`. Time and seeds are inputs.
- The server is authoritative: clients send *intents* (create character, choose package index, start activity).
  The server computes every outcome. The client never sends XP, damage, items, or results.
- Browser storage holds nothing authoritative (only UI preferences).

## 2. Runtime stack

| Concern | Choice | Reason |
|---|---|---|
| Language | TypeScript everywhere | Shared contracts |
| HTTP | Fastify 5 + `@fastify/cookie`, `@fastify/rate-limit` | Fast, schema-friendly |
| Validation | zod 4 | Same schemas on client and server |
| DB | PostgreSQL | Required |
| ORM | Drizzle ORM | Typed SQL, first-class support for both `pg` and PGlite |
| Local/test DB | PGlite (Postgres compiled to WASM) | Real Postgres semantics (transactions, partial unique indexes, `FOR UPDATE`) without Docker |
| Auth | Google OAuth 2.0 / OIDC authorization-code flow, ID token verified with `jose` against Google JWKS | No heavy auth framework |
| Sessions | Random 256-bit token, SHA-256 hash stored in `sessions`, HTTP-only `SameSite=Lax` `Secure` (prod) cookie | Server-side revocation |
| Build | Vite (web), tsup (server bundle incl. workspace packages) | |
| Tests | Vitest (unit + API via `fastify.inject` on in-memory PGlite), Playwright (browser) | |

`DATABASE_URL` selects the driver: `postgres://…` → node-postgres pool; `pglite://./data/pglite` or `pglite://memory`
→ embedded PGlite. Production must use real PostgreSQL.

## 3. Identity model

```
accounts (1) ──< auth_identities   (provider='google', subject=sub)  — login identity
accounts (1) ──< sessions
accounts (1) ──< characters        — status alive|dead; partial unique index (account_id) WHERE status='alive'
accounts (1) ──< account_knowledge  — survives character death
characters (1) ──< character_skills, level_up_choices, character_events, activities(0..1)
world_floors                        — shared world progression
```

Account ID ≠ character ID. Multiple characters per account are supported by the schema; the single-living rule is a
constraint, not a structural limitation (drop/relax the partial index to allow more later).

## 4. Database schema (Milestone 1)

| Table | Key columns | Notes |
|---|---|---|
| `accounts` | `id uuid pk`, `display_name`, `email`, `role` (`player`/`admin`), `created_at` | |
| `auth_identities` | `provider`, `subject` (unique pair), `account_id` | Google `sub` |
| `sessions` | `token_hash pk`, `account_id`, `expires_at`, `created_at` | Expired rows ignored/purged |
| `characters` | `id uuid pk`, `account_id`, `name` (unique among living, case-insensitive), `status`, `level`, `xp`, `hp`, `max_hp`, `col`, `attributes jsonb`, `starting_weapon`, `rng_seed`, `floor`, `died_at`, `version int` | `version` = optimistic concurrency counter |
| `character_skills` | `(character_id, skill_id) pk`, `proficiency int 0..1000`, `slot int null`, `recent_use jsonb` | `recent_use` feeds repetition decay |
| `level_up_choices` | `id`, `character_id`, `level`, `options jsonb`, `status pending/resolved`, `chosen_index`, `resolved_at` | unique `(character_id, level)` |
| `activities` | `character_id pk`, `type`, `params jsonb`, `started_at`, `checkpoint_at`, `rng_state`, `bouts_done` | PK ⇒ one activity per character |
| `character_events` | `id bigserial`, `character_id`, `type`, `payload jsonb`, `created_at` | Progress feed / audit trail |
| `account_knowledge` | `(account_id, fragment_id) pk`, `confidence`, `source`, `acquired_at` | Set semantics by PK (M3) |
| `world_floors` | `floor pk`, `state`, `opened_at`, `boss_defeated_at` | |
| `audit_log` | `id`, `account_id`, `action`, `detail jsonb`, `ip`, `created_at` | Security-relevant actions |

Migrations: `drizzle-kit generate` → SQL files in `apps/server/drizzle/`, applied at boot by `drizzle-orm` migrator
(both drivers) and by `npm run db:migrate`.

## 5. Activity simulation (idle pipeline)

```
start activity ─► activities row {checkpoint_at = now, rng_state = seed}
                                     │
      ┌──────── settle(characterId, now) ◄── on any read of the character
      │                              ◄── background worker every WORKER_INTERVAL for overdue rows
      ▼
 BEGIN; SELECT … FROM characters WHERE id=$1 FOR UPDATE;      ← serializes concurrent settlements
 bouts = floor((now − checkpoint_at) / BOUT_SECONDS)  (capped per pass; remainder stays for next pass)
 engine.simulateBouts(state, bouts, rng)  →  {xpGained, proficiencyChanges, events, stopReason?}
 apply XP → levels → INSERT level_up_choices (ON CONFLICT DO NOTHING)
 UPDATE characters …, version = version+1; UPDATE activities SET checkpoint_at += bouts×BOUT, rng_state=…
 INSERT character_events …
 COMMIT
```

Properties
- **No double rewards:** checkpoint and rewards move in the same transaction.
- **Restart-safe:** state is in the DB; after a restart the worker settles everything overdue.
- **Deterministic:** RNG state is persisted; same checkpoint + same bouts ⇒ same results.
- **Cheap:** inactive characters cost nothing until read or until the worker's batched pass.
- **Stops** on death / withdrawal / exhaustion / unavailability (engine returns `stopReason`, row deleted).

## 6. Combat engine interfaces (defined now, implemented M4)

```ts
interface CombatInit {
  rulesVersion: string;           // e.g. "combat-0.1"
  seed: number;
  map: BattlefieldMap;            // grid/continuous 2D, obstacles, zones
  combatants: CombatantInit[];    // players, NPC adventurers, monsters — same model
  tactics: TacticalState;         // raid-level + per-party directives
}
interface Command {               // the ONLY player input during combat
  atTick: number;                 // applied at tick boundary, ordered by (tick, priority, seq)
  issuerAccountId: string;
  scope: { kind: 'raid' } | { kind: 'party'; partyId: string };
  category: DirectiveCategory;    // formation | offense | defense | targetPriority | switch | swordSkill | mechanic | recovery | withdrawal
  directiveId: string;            // must be unlocked by knowledge
}
interface CombatEngine {
  init(init: CombatInit): CombatState;
  step(state: CombatState, commands: Command[]): { state: CombatState; events: CombatEvent[] };
  observe(state: CombatState, viewer: Viewer): ObservableState;   // strips hidden boss data
}
// Replay = init + ordered command log + rulesVersion ⇒ identical event stream.
```
Decision making: utility AI per combatant (scored actions with explainable factor breakdowns), parameterized by
attributes, skills, directives and known fragments. No LLM in the combat loop.

## 7. Security
- All mutating routes require a valid session; character routes verify ownership (`character.account_id = session.account_id`).
- Rate limiting globally and tighter on auth and mutating routes.
- OAuth `state` + PKCE (`code_verifier` in a short-lived signed HTTP-only cookie); nonce checked in the ID token.
- Development login (`/api/auth/dev-login`) exists only when `NODE_ENV !== 'production'` **and** `DEV_LOGIN=true`;
  the server refuses to start in production with `DEV_LOGIN=true`.
- Secrets from environment only. `.env.example` has placeholders.
- `audit_log` records logins, character creation/death, level choices.

## 8. Deployment target
Single Node process (API + worker) behind HTTPS reverse proxy, PostgreSQL managed or on the VPS. See `docs/DEPLOYMENT.md`.
Health: `GET /api/health` (DB round-trip). Docker image builds web + server; server serves the built SPA.
