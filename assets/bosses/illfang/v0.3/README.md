# Illfang rig v0.3 — detachable equipment

Derived from the v0.1 meshes and animations. The body retains the original 18-joint skeleton and 8,544 body triangles. Axe (172 triangles), shield (120) and spear (180) are separate rigid GLB meshes beneath named hand socket nodes, not part of the skinned body. Each phase retains six animation clips. Axe socket rotates 65 degrees about local X around the grip and aligns to the palm; shield offset is (0,-0.04,0.12)m in hand-local coordinates. Spear grip and baked IK are unchanged.

The stage runtime converts rigid equipment to compatible GPU bind-space buffers, retains equipment IDs, and supports optional hiddenEquipment for inspection. The opt-in raid-lab axe renderer uses v0.3; v0.1 is retained. Spear is still an independent review asset, not enabled in legacy sword-phase gameplay.

Local structural and deterministic sampling tests passed (48 samples across 12 clips); CPU idle preview inspected. Real-browser integration, dynamic detach/drop/throw, exact weapon contact alignment, smooth skin weighting and new hand/foot IK remain unverified or unfinished. No combat engine rules were changed.
