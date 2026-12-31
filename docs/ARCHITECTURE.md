# AINCRAD — Technical Architecture

See [Combat phase 01](COMBAT_PHASE_01.md) for the current protocol, settlement guarantees and measurements.

## 1. Shape: modular monolith

```
apps/web              React 19 + Vite. Presentation only. Never authoritative.
apps/server           Fastify 5 (REST with interest and replay cursors). Auth, persistence, activity worker.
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
| Local/test DB | PGlite (Postgres compiled to WASM) | Real Postgres semantics (transactions, partial unique indexes, row locks) without Docker. It has one connection and takes transactions one after the other, so it hides every race and deadlock: `apps/server/test/crowd.api.test.ts` and the rest of the server tests also run on PostgreSQL (`TEST_DATABASE_URL`, `.github/workflows/render.yml`) |
| Auth | A name and a password (scrypt, Node's own `crypto`), or Google OAuth 2.0 / OIDC authorization-code flow, ID token verified with `jose` against Google JWKS | Playable without setting up anything elsewhere; no heavy auth framework |
| Sessions | Random 256-bit token, SHA-256 hash stored in `sessions`, HTTP-only `SameSite=Lax` `Secure` (prod) cookie | Server-side revocation |
| Build | Vite (web), tsup (server bundle incl. workspace packages) | |
| Tests | Vitest (unit + API via `fastify.inject` on in-memory PGlite), Playwright (browser) | |

`DATABASE_URL` selects the driver: `postgres://…` → node-postgres pool; `pglite://./data/pglite` or `pglite://memory`
→ embedded PGlite. Production must use real PostgreSQL.

## 3. Identity model

```
accounts (1) ──< auth_identities   (provider='google', subject=sub | provider='password', subject=name)  — login identity
accounts (1) ──< sessions
accounts (1) ──< characters        — status alive|dead; partial unique index (account_id) WHERE status='alive'
accounts (1) ──< account_knowledge  — survives character death
characters (1) ──< character_skills, level_up_choices, character_events, activities(0..1)
world_floors                        — shared world progression
accounts.invited_by                 — whose link brought it here (A81); account_days, door_days: how many came, on which days
```

Account ID ≠ character ID. Multiple characters per account are supported by the schema; the single-living rule is a
constraint, not a structural limitation (drop/relax the partial index to allow more later).

## 4. Database schema (Milestone 1)

| Table | Key columns | Notes |
|---|---|---|
| `accounts` | `id uuid pk`, `display_name`, `email`, `role` (`player`/`admin`), `created_at` | |
| `auth_identities` | `provider`, `subject` (unique pair), `account_id`, `secret_hash` | Google `sub`; for `password` the name as compared (NFKC, lower case) and `scrypt$N$r$p$salt$key` |
| `sessions` | `token_hash pk`, `account_id`, `expires_at`, `created_at` | Expired rows ignored/purged |
| `characters` | `id uuid pk`, `account_id`, `name` (unique among living, case-insensitive), `status`, `level`, `xp`, `hp`, `max_hp`, `col`, `attributes jsonb`, `starting_weapon`, `rng_seed`, `floor`, `town`, `last_seen_at`, `seeking jsonb`, `died_at`, `version int` | `version` = optimistic concurrency counter. `town`: the town of that floor last reached, null for the gate town (`services/towns.ts` `townOf`). `opening`: how far a new character is in its first story, `meet` / `together` / `farewell`, null when over and for every character from before (A61). `luck`: tries at enhancing that a cake's luck still goes with (A70) |
| `character_skills` | `(character_id, skill_id) pk`, `proficiency int 0..1000`, `slot int null`, `recent_use jsonb` | `recent_use` feeds repetition decay |
| `level_up_choices` | `id`, `character_id`, `level`, `kind growth/way`, `options jsonb`, `status pending/resolved`, `chosen_index`, `resolved_at` | unique `(character_id, level, kind)`; learnt ways also in `characters.ways` (A67) |
| `activities` | `character_id pk`, `type`, `params jsonb`, `started_at`, `checkpoint_at`, `rng_state`, `bouts_done` | PK ⇒ one activity per character |
| `absences` | `character_id pk`, `from_at`, `back_at`, `sums jsonb`, `ending jsonb`, `peril`, `moment jsonb` | What a hunt came to while nobody was looking (A62), added up as it is settled, with the one bout that came nearest to a death (up to about 40 KB for a party of six). `back_at` null: still away. One row per character at most; gone once read, with the next activity, or with the acknowledgement of a death. The dashboard says only that there is one (`away`); `GET /api/away` has it, `POST /api/away/read` closes it |
| `character_events` | `id bigserial`, `character_id`, `type`, `payload jsonb`, `created_at` | Progress feed / audit trail. `created_at` is when it happened by the server's clock, not when it was written: a long absence is settled at once, and the feed is shown in the order of events. A purchase or sale keeps the name of the press that asked for it (`payload.request`): one that comes twice because its answer got lost is done once (`doneBefore`) |
| `account_knowledge` | `(account_id, fragment_id) pk`, `observations int >0`, `confidence`, `source`, `acquired_at`, `changed_at` | Set by PK; counts raise confidence (M3). `accounts.knowledge_seen_at` marks 새로 발견 |
| `auctions` | `id`, `seller_character_id`, `item_id`, `quantity`, `start_price`, `buyout_price`, `current_bid`, `bidder_character_id`, `bids`, `status open/sold/expired/cancelled`, `ends_at`, `settled_at` | Item and bid Col held in escrow on the row (M3) |
| `info_listings` | `id`, `seller_account_id`, `subject_kind monster/area`, `subject_id`, `fragments jsonb [{id, observations}]`, `price`, `sales`, `status` | Snapshot at listing time; sold as copies (M3) |
| `info_purchases` | `(listing_id, buyer_account_id) pk`, `price`, `new_fragments` | One purchase per account (M3) |
| `parties` | `id`, `leader_character_id`, `name`, `status forming/in_battle/disbanded`, `tactics jsonb`, `purpose`, `entry open/ask/closed`, `area_id`, `min_level`, `wanted` | One directive per category (M4). From `purpose` on: the leader's notice (A57). A party is on its leader's floor (`characters.floor`) |
| `party_members` | `id`, `party_id`, `character_id` (unique) xor `npc_id`, `role`, optional `npc_plan`, `fee`, `words` | `fee`: what a companion agreed to when hired (A53). `words`: the line a player left on the eve of the raid (A71, `services/eve.ts`), empty again once it has set out. One party per character. The party leader sets each hired NPC's opening delay and cycle with `POST /api/party/npc-plan` while forming. Combat stores a snapshot of this plan. |
| `party_letters` | `id`, `party_id`, `character_id` (unique pair), `kind ask/invite`, `role`, `created_at` | A question to a party or an invitation to it, until it is answered or 72 h old (A57, `services/partyPeople.ts`). Who leaves, dies or is let go is one place: `services/partyRoster.ts` |
| `battles` | `id`, `party_id`, `encounter_id`, `rules_version`, `init jsonb`, `commands jsonb`, `status`, `started_at`, `ended_at`, `result jsonb`, `words jsonb` | `words`: what its players had said on the eve, as text and by unit (A71). State is recomputed from init + commands; the clock is `started_at` (M4). One simulation is shared by everybody watching (`encounterCache.ts`): it keeps moments of the last seconds, so that a request answered late or an order taking effect just before the newest tick goes on from there instead of from the first tick, and catches up on a long battle in turns. What never changes in a battle (`init`, some 70 KB for a full raid, who fights in it and who leads) is read once and kept as long as the row stays the version it was (`readBattle`) |
| `battle_replays` | `battle_id pk`, `replay bytea` | A battle that is over, as it went: final state, frames and events as gzipped lines of JSON (0.4 MB for a full raid). The worker writes it while the simulation is at hand; looking back then costs 0.2 s instead of fighting it all again (16 s, on a small server minutes). A battle without a row is worked out again from `init` and `commands` (`services/replays.ts`) |
| `raids` | `id`, `leader_character_id`, `name`, `floor`, `encounter_id`, `status forming/in_battle/disbanded`, `starts_at`, `companies jsonb` | Parties join via `parties.raid_id`; `battles.raid_id` links a raid battle (M5). `starts_at` = the booked slot, unique per encounter among raids not disbanded (A41); the worker sends raids out (`keepAppointments`) `companies` = the towns asked along, in the order they were asked (A64): their people are drawn up anew at every look and at departure (`services/companies.ts`), never stored |
| `character_quests` | `(character_id, quest_id) pk`, `step`, `step_at`, `have`, `seeking`, `branch`, `opened jsonb`, `read`, `ending`, `status active/done`, `started_at`, `updated_at` | Personal; lost with the character (M5). How far the open step's goal has come, the scenes that opened with the choices made there, how many of them have been read (A46) |
| `quest_notices` | `fragment_id pk`, `quest_id`, `author`, `created_at` | What players put up about a story, once for good; anybody in a town may copy it (A46) |
| `character_chests` | `(character_id, chest_id) pk`, `state seek/left/open`, `at` | Personal: a chest (A68) opened, or what was decided about a sealed one. No row: shut. The notes in them are read across all characters of the account, so the rows of the dead stay. |
| `character_errands` | `(character_id, errand_id) pk`, `taken`, `visits` | Personal; lost with the character. Errands taken on or put down again, and how far each has told its story: `visits` stops counting once there is nothing new to say. What an errand wants is counted in the pack, not here (A49) |
| `tactic_presets` | `id`, `account_id`, `name` (unique per account), `tactics jsonb` | Account-level (M5) |
| `battle_participants` | `id`, `battle_id`, `character_id`, `account_id`, `unit_id` | Who may watch; whose results apply (M4) |
| `world_floors` | `floor pk`, `state`, `opened_at`, `boss_defeated_at` | |
| `world_steps` | `(floor, step) pk`, `state jsonb` | How a floor stands in one step of six hours (A55, [WORLD.md](WORLD.md)). Written once, by whoever comes first, after every hunt on a troubled ground has been settled up to the end of the step before |
| `world_deeds` | `(character_id, step, area_id) pk`, `kills`, `late` | What each character did where, for the next step to be worked out from. `late`: hunted in an earlier step and only heard of in this one. Rows older than `BALANCE.world.catchUp` steps are deleted when a step closes |
| `world_thanks` | `(character_id, incident) pk`, `kills`, `claimed_at` | Thanks for having lent a hand, taken once in the town it concerns |
| `town_works` | `(work, round) pk`, `people`, `need`, `given`, `since`, `way`, `paid_at`, `from_step`, `until_step` | A round of a town's joint work (A85, [WORLD.md](WORLD.md) §9): the first builds it, later ones keep it up. It stands from a step that is not written yet, so a hunt finds the same ground whenever it is settled |
| `town_work_gifts` | `(work, round, character_id) pk`, `amount`, `way`, `name`, `first_at` | What each has given to a round and the way they are for; the name stays as it was that day. Sums of others are never sent |
| `audit_log` | `id`, `account_id`, `action`, `detail jsonb`, `ip`, `created_at` | Security-relevant actions; `ip` is emptied after 90 days (A83) |

Migrations: `drizzle-kit generate` → SQL files in `apps/server/drizzle/`, applied at boot by `drizzle-orm` migrator
(both drivers) and by `npm run db:migrate`.

### Personal combat ratings

Migration `0002_attack_familiarity` adds `characters.attack_familiarity` as JSONB. Sparse records hold
`{ value, seen }` by weapon type and side (`use` or `face`), pattern and unique Sword Skill ID.
The technique map is optional so saves made before individual tracking load with zero uses. The old
`attributes.skillExecution` key retains its value as learning aptitude. Historical casts cannot be inferred.

Equipment types map to `WEAPON_SKILLS`. Each entry in `SWORD_SKILLS` points to its parent by `weaponSkillId`.
The existing `character_skills` row stores shared 0–1000 proficiency across items of a type. The server
validates requested techniques against the slotted weapon skill and current unlocks. Practice is settled
with the activity checkpoint under the character lock. The pure engine
uses the previous rating for the current action, then persists the updated counts. Public views expose rounded
effects and relevant categories only. Monster-specific categories appear after observation. Account knowledge
and dead characters' records never seed a new character's practice.

## 5. Activity simulation (idle pipeline)

```
start activity ─► activities row {checkpoint_at = now, rng_state = seed}
                                     │
      ┌──────── settle(characterId, now) ◄── on any read of the character
      │                              ◄── background worker every WORKER_INTERVAL for overdue rows
      ▼
 BEGIN; SELECT … FROM characters … FOR NO KEY UPDATE;          ← serializes concurrent settlements
 bouts = floor((now − checkpoint_at) / BOUT_SECONDS)  (capped per pass; remainder stays for next pass)
 engine.simulateBouts(state, bouts, rng)  →  {xpGained, proficiencyChanges, events, stopReason?}
 apply XP → levels → INSERT level_up_choices (ON CONFLICT DO NOTHING)
 UPDATE characters …, version = version+1; UPDATE activities SET checkpoint_at += bouts×BOUT, rng_state=…
 INSERT character_events …
 COMMIT
```

Properties
- **No double rewards:** checkpoint and rewards move in the same transaction.
- **Restart-safe:** state is in the DB; after a restart the worker settles externally visible activities. Private field hunts catch up on demand.
- **Deterministic:** RNG state is persisted; same checkpoint + same bouts ⇒ same results.
- **Cheap:** inactive characters cost nothing until read or until the worker's batched pass.
- **In turns:** a night away is a second or more of work on one thread. The engine hands a hunt over bout by bout
  (`huntInTurns`) and the server pauses between bouts (`inTurns`, `turns.ts`), so other players and the host's health check
  are answered meanwhile; the settling transaction stays open and nothing in the result depends on where it paused.
- **In line:** a settling transaction holds a database connection for as long as it works. So that a dozen players coming
  back at once do not take them all, hunts with more than an hour due are worked out one after the other (`longPassBouts`,
  `longPassesAtOnce`); the others, and whoever asks for the same account again, wait without a connection (`settleAccount`).
- **Called home (A41):** a raid's call reaches a hunt at its own hour, `noticeMinutes` before the start, whoever settles it
  and however late: the hunt is settled up to the call, turned for home, and settled on from there. A server that slept
  through the call still finds everybody home in time.
- **The worker's order:** battles that are over, raids whose hour has come, auctions, replays to write down, then the
  hunting (at most `workerStretchSeconds` a pass) and the adventurers. A step or a single row that fails is logged and
  keeps none of the others waiting.
- **Party hunting (A30):** at settlement `huntPartyFor` adds the party's hired NPCs and members who are alive and hunting
  on the same ground (not walking to or from it), built from *their* stored policy/state as stand-ins (read-only; their own row is
  settled by their own pass). Companion HP is carried in `activities.state.allyHp`. Each character's fate is
  decided only in its own simulation.
- **Walking (A44):** the road is part of the hunt. `activities.state.phase` is `approach`, `hunting` or `returning`, and
  `state.walk` says where on which road the character is (`game-engine/roads.ts`, pure geometry). A walk between towns is
  the same activity with `params.travelTo`. Arriving sets `characters.town` in the settling transaction.
- **Party information (A44):** `services/towns.ts` `partyWord` reads what the others in the party know, players' accounts and
  hired NPCs alike. The simulation gets it as `HuntState.told`, the screens through `sharedFacts` with the teller's name.
  It is never written to the listener's `account_knowledge`.
- **Rests and camps (A48)** are part of the hunt's state (`HuntState.camp`, `pantry`, `life`), rolled from the same RNG, so the
  number of settlements does not change them. The engine reports what the camp used, cooked and caught (`HuntResult.camp`);
  the server moves the items and the life skill's proficiency in the settling transaction. `restRules.ts` is public: the
  screens explain a setting with the arithmetic the hunt decides by.
- **Stories (A46)** move on in the same transaction. A hunt run with `opts.deeds` lists what each bout came to (kills, cells,
  minutes on the ground); `followHunt` (`services/questLog.ts`) walks through them in order (`throughHunt`, pure), so scenes
  open at the same moment however often one looks in. Waiting and deadlines are worked out on read (`passTime`). What a
  story changes in the hunt itself is handed to it: `quarry` (a named monster that may show itself), `spare` (creatures to walk
  around). A quest the character has not heard of answers `not_found` like one that does not exist.
- **Errands (A49)** have no progress of their own: how many full lots lie in the pack (`lotsIn`, pure) is worked out on read, so a
  hunt settled at once or in pieces cannot disagree. After a settlement `followErrands` (`services/errands.ts`) only tells when
  the first lot came together, at the end of the bout that did it (`filledAt`, from the same deeds as the stories, which carry
  what went into the pack). `hearErrands` runs wherever a character comes into a town, and has one person speak up. What each
  takes and gives is `ERRAND_LOTS` in `balance.ts`, kept out of `BALANCE` because that object goes to the browser.
- **Stops** on death / withdrawal / exhaustion / unavailability / the stress limit (engine returns `stopReason`, row deleted).
- **One rule set (A32):** `POST /api/party/battle` no longer starts skirmishes (`hunt_together`; bosses →
  `raid_required`); raids still run `launch()` in `battle.ts`. `game-engine/timing.ts` (`swingMs`, `stepMs`,
  `planTimetable`) is shared by the engine, the server (`services/timeline.ts` → `MemberTimelineView` on party
  members and companions) and the web party timeline.

## 6. Combat engine interfaces (defined now, implemented M4)

```ts
interface CombatInit {
  rulesVersion: string;           // combat-0.7. Earlier snapshots retain their original rules.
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

**What keeps a full raid cheap.** 48 fighters, ten ticks a second and three people watching have to fit into a tenth of a
processor (the free plan). Three things that look like taste are not, and `battleCopy.test.ts` holds them:
- Every fighter is a record of one build: `toUnit` writes out every field, unused ones as undefined, and none is ever deleted.
  The engine reads fighters' fields some hundred thousand times a tick, and that costs several times as much once they come in
  more than a few builds. A new optional field of `Unit` belongs into that list (the type check asks for it).
- A state is copied with `copyCombat`, never `structuredClone`: that takes several times as long, and it makes every text anew, which
  slows down each later look-up by name.
- `init` is never written to, and a copy shares with the original what no battle writes to (techniques, patterns, traits).

Whoever changes the engine for speed compares before and after with `scripts/flow-fingerprint.mjs --check` (every released rules
version), `combat-fingerprint.mjs` and `decision-fingerprint.mjs`: not one value may differ.

## 7. Security
- All mutating routes require a valid session; character routes verify ownership (`character.account_id = session.account_id`).
- Rate limiting globally and tighter on auth and mutating routes.
- Passwords: scrypt with a salt of its own, one computed at a time; the same answer and the same work for an unknown name;
  wrong guesses are counted per address and per name (ten in ten minutes). Off with `PASSWORD_LOGIN=false`. No e-mail
  address is collected, so a forgotten password cannot be reset; the sign-up form says so.
- OAuth `state` + PKCE (`code_verifier` in a short-lived signed HTTP-only cookie); nonce checked in the ID token.
- Development login (`/api/auth/dev-login`) exists only when `NODE_ENV !== 'production'` **and** `DEV_LOGIN=true`;
  the server refuses to start in production with `DEV_LOGIN=true`.
- Secrets from environment only. `.env.example` has placeholders.
- `audit_log` records logins, character creation/death, level choices.

- New password accounts are counted per address and day (`SIGNUPS_PER_DAY`), and closed once there is Google (`PASSWORD_SIGNUP`).

### Little traffic between server and database (2026-12-31)
A free database allows 5 GB a month out of it, and a page asks every 15 seconds. Three things are large and read with nearly every
question: the state of the running hunt, the careers of the hired people, and all that an account knows. `db/kept.ts` keeps what it
last read of them and asks the database only whether the line is still the same (`xmin` and `ctid` say so, whoever wrote it); what has
changed is sent. What it gives out is a copy, with the keys in the order the database has them, so that a hunt comes out the same
from either (`kept.api.test.ts`). Weighed with `scripts/db-traffic.mjs`, one at the screen with a party of six: 13.6 MB an hour for a
new character and 13.2 for one who knows two floors; before it was 82 to 96.

### Many at once
- Every row lock is `FOR NO KEY UPDATE`. `FOR UPDATE` would also hold up inserts that merely refer to the row (an event about
  another character), and two such requests can wait for each other for good.
- Locks are taken in the same order where it can be had: floor, characters by id, parties by id, raid, battle. Where it cannot
  (an auction's bidders, a death that ends auctions), PostgreSQL ends one of the two and `openDb` starts that transaction over;
  the player notices nothing. So the work of a transaction must touch nothing but `tx` and its own variables.
- What there is one of (a name, a raid's hour) is guarded by a unique index; the slower one's violation is answered as
  what it means (`mapDbError`), never as a server error.

## 8. Deployment target
Single Node process (API + worker) behind HTTPS reverse proxy, PostgreSQL managed or on the VPS. See `docs/DEPLOYMENT.md`;
`render.yaml` is the service as Render makes it.
Health: `GET /api/health` (DB round-trip). Docker image builds web + server; server serves the built SPA.
