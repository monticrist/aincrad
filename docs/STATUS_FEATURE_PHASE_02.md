# Feature-driven behavior — Phase 02

Scope: Phase 05 of the status roadmap. No schema changes or additional randomness for preference scoring.

## Field decisions

* A status determines response capability. A feature ranks actions; it does not change raw success chance, damage, weapon requirements or growth budget.
* Automatic, unpinned, unweighted balanced/opportunistic technique selection evaluates all unlocked techniques against the existing action rule and opening estimate. A safe legal option wins over unsafe cadence, then resistance/read avoidance and observed weakness, then trait preference. Aggressive retains its existing cadence semantics and selects its preferred rotation candidate first.
* Variety uses the previous **actually started** technique, not the enemy's read stack. Hypothetical actions never grant practice. Actual unsafe restraint/observation earns bounded existing evidence.
* A counterattacker may opt into the existing latency-aware reactive pipeline only if interrupt is unspecified and no explicit technique timeline/weights/pin controls that choice. An explicit false is binding; an explicit true remains binding within safety and usage rules. No interrupt bypasses a none/finisher HP rule.
* A hold-biased character may wait through one visible imminent attack aimed at itself instead of blindly attacking when there is no safe/permitted technique. Wait is at most five ticks and uses existing act/wait event without deliberate timeline-wait evasion bonus. Returning, reserve/relay, low HP, forced Switch, explicit timelines and aggressive/none/finisher modes are excluded. Real attacks can still hit and normal emergency checks continue.
* Disciplined party relay uses its original timetable and forced Switch behavior. This avoids presenting a reservation for one skill and replacing it with another on execution.
* Party protection and Switch partner selection rank candidates already eligible under mutual consent, existing position/HP/readiness constraints, and reserved/prepared priority. Trait weights only break valid priorities. Only autonomous NPC defaults carry field behavior preferences; a hired explicit plan takes precedence.

## Limits

The 43 traits are not all active systems. Social choices, exploration strategy, independent NPC persistent progression, trait evolution, raid-specific contextual choices and player selection of traits are separate future work. NPC default field cover/Switch preferences are implemented; NPC explicit technique timetables remain timetables. No global NPC XP or death state is added here. Existing precomputed tactical battle snapshots are unchanged.

Validation: targeted featureDecision tests cover safe alternatives, actual previous move, observed affinity, bounded wait, explicit interrupt, party eligibility, manual NPC plans, trace parity and no-skill policy. Local typecheck and full game-engine regression are required before integration.
