# Canon Reference & Adaptation Register

Purpose: separate what the Sword Art Online source material establishes from what this fan game invents.
No copyrighted illustrations, assets or extended novel text are imported. Short names (places, skills, monsters)
are referenced for fan-work fidelity only.

## Source priority
1. *Sword Art Online: Progressive* light novels (Reki Kawahara) — primary for floor design, settlements, early bosses.
2. Original *Sword Art Online* light novels, Aincrad arc (vol. 1–2, 8 short stories).
3. Official supplementary material (e.g. *Sword Art Online Material Edition*, official guidebooks).
4. Secondary references (fan wikis) — only as pointers to a primary citation, never as the sole source.

## Verification status legend
- **V** — Verified against a cited primary source (volume / chapter recorded).
- **R** — Recalled from the source material by the developer/assistant but **not yet checked against the text**.
  Must be verified before being presented to players as canon. Treat as provisional.
- **A** — Original gameplay adaptation. Not canon. Presented in-game without canon claims.

At Milestone 1 no item has been verified against a physical/ebook copy in this repository's history; therefore
canon items are marked **R** until someone records a citation. This is deliberate: we do not fabricate citations.

## Register

| # | Topic | Detail used in game | Status | Source / note |
|---|---|---|---|---|
| C01 | World | Aincrad is a floating castle of 100 floors; clearing a floor's boss opens the next | R | SAO vol. 1; Progressive vol. 1 |
| C02 | Floor 1 | Starting city: Town of Beginnings (はじまりの街) | R | SAO vol. 1 |
| C03 | Floor 1 | Tolbana — town nearest the floor-1 labyrinth, site of the first boss strategy meeting | R | Progressive vol. 1 |
| C04 | Floor 1 | Horunka village; quest involving Little Nepenthes and the Anneal Blade reward | R | Progressive vol. 1 |
| C05 | Floor 1 boss | Illfang the Kobold Lord, with Ruin Kobold Sentinels; weapon change from the expected weapon to a nodachi-type blade | R | Progressive vol. 1 / SAO vol. 1 retelling. Mechanic primitive "weapon change" (M5) |
| C06 | Monsters | Frenzy Boar (floor 1 field) | R | SAO anime ep. 1 / Progressive |
| C07 | Safe zones | Towns are safe zones (HP cannot be reduced by other players / monsters inside) | R | SAO vol. 1 |
| C08 | Travel | Teleport gates link activated floors' main towns | R | SAO vol. 1 |
| C09 | Combat | Sword Skills: system-assisted moves with a post-motion delay (stiffness) | R | SAO vol. 1, Progressive vol. 1 |
| C10 | Combat | Switch — swapping the front-line attacker after creating an opening | R | SAO vol. 1 |
| C11 | Skills | Skill slots limit equipped skills; slots increase with level | R | SAO vol. 1 / Progressive. Exact slot-unlock levels **unverified** → see A07 |
| C12 | Skills | Skill proficiency is tracked numerically with a maximum of 1000 ("complete") | R | SAO vol. 1 (Kirito's mastery). Verify wording |
| C13 | Skills | Extra Skills exist (e.g. Dual Blades, Holy Sword) and are rare/conditional | R | SAO vol. 1–2. Not implemented before M6 |
| C14 | Items | Healing potions / crystals; teleport crystals for emergency escape; anti-crystal areas exist | R | SAO vol. 1 |
| C15 | Economy | Currency is Col | R | SAO vol. 1 |
| C16 | Society | Information brokers sell intelligence (e.g. Argo the Rat) | R | Progressive vol. 1. Named NPCs **not** used without verification |
| C17 | Social | Parties (up to 6) and multi-party raid groups for floor bosses | R | SAO vol. 1 (party limit). Verify party/raid caps |
| C18 | System | The Cardinal System autonomously manages the world and generates quests | R | SAO vol. 1 / later volumes |
| C19 | Rules | HP 0 = permanent death | R | SAO vol. 1 |
| C20 | Rules | No conventional combat magic in Aincrad | R | SAO vol. 1 |
| C21 | Skills | One-Handed Sword Sword Skill names: Slant, Vertical, Horizontal, Rage Spike, Sonic Leap, Vertical Arc, Horizontal Square, Vorpal Strike | R | Novels/anime. Unlock thresholds are A08 |
| C22 | Skills | Rapier Sword Skill names: Linear; Star Splash | R | Progressive vol. 1 (Linear); SAO vol. 1 / anime (Star Splash). Other rapier/dagger/mace/spear skills are original (`canon: false`) |

## Original adaptations

| # | Adaptation | Why |
|---|---|---|
| A01 | 20 Football-Manager-style attributes (see GAME_DESIGN §4.2) | SAO exposes only STR/AGI-style stats; the game needs explainable autonomous behaviour |
| A02 | Three randomized growth packages per level | Build identity without manual stat micromanagement |
| A03 | Training Ground activity in the Town of Beginnings (safe, XP capped at low level) | Exercises the idle pipeline in Milestone 1; no canon basis |
| A04 | Activity simulation in discrete "bouts" | Engineering abstraction |
| A05 | Fragment-based knowledge and knowledge trading | Core pillar; inspired by information brokers (C16) |
| A06 | Account-level knowledge surviving character death | Roguelite structure; in canon death is final for the person |
| A07 | Skill slot unlock levels (configurable: 2 slots at Lv1, +1 at Lv6, 12, 20, 30, 40, 50 …) | Placeholder until C11 is verified |
| A08 | Sword Skill unlock proficiency thresholds | Not specified in canon |
| A09 | Starting weapon choice among five weapon types | Canon players receive a basic weapon; choice simplifies onboarding |
| A10 | Hierarchical raid command (raid leader → party leader), AI executes actions | Core design constraint of this game |
| A11 | Floors without documented canon content will be marked "original floor content" in data (`canon: false`) | Avoids fabricating canon |

## Process
- Any new content entry in `packages/game-data` carries `canonRef` (register IDs) or `canon: false`.
- Changing an item from R to V requires recording volume and chapter (and edition) in the Source column.
