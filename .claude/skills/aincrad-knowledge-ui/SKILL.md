---
name: aincrad-knowledge-ui
description: Rules for AINCRAD's knowledge interfaces — fog-of-war maps, monster encyclopedia fragments, knowledge archive, information marketplace listings and purchase comparison. Use when building or changing any UI that shows map/monster/tactical knowledge or information trading. Extends aincrad-ui.
---

# AINCRAD Knowledge UI

Apply `aincrad-ui` first. Knowledge is a **set of fragments**, never a single progress number.

## Representation
- Map: grid of `MapKnowledgeCell`s (fog of war). Monsters: `MonsterKnowledgeGrid` of fact slots
  (habitat, attack types, range, targeting, movement, telegraphs, abilities, defenses, weak points,
  recovery windows, drops, retreat).
- A percentage may appear only as secondary text next to the fragment view, derived from the set.
- Fragment states (always icon + text, not color alone):
  - unknown → hatched plate, label "미확인", no hint of content, no count leaks by category name if that reveals
    the fact.
  - observed → steel outline, "관찰".
  - inferred → dashed bronze outline, "추정" with the observation it rests on.
  - verified → ivory text with bronze lozenge, "확인".
- Newly acquired fragments get a caution-lozenge "새로 발견" marker until viewed.
- Show which tactics a fragment unlocks or contributes to ("이 지식으로 열린 전술 2개"), linking to directives.

## Secrecy (security requirement, not style)
- Undiscovered fragments must not appear in DOM text, `title`/`aria-*`/`data-*` attributes, tooltips, CSS
  content, JS payloads, source maps or predictable IDs. Render unknown slots from a server-supplied count/slot
  list only. If the server did not send it, the client does not know it.

## Information trading
- Listing (`InformationListing`): floor/monster, fragment count offered, seller, price, listed time.
- Before purchase (`KnowledgeComparison`): offered N, you already have K, **genuinely new N−K**, price per new
  fragment. Contents of unowned fragments are never previewed.
- If N−K = 0, the buy button is disabled with "이미 모두 알고 있는 정보입니다".
- After purchase show exactly which slots changed state.
- Death screen and archive state that knowledge survives character death.
