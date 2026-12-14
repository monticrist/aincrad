# Combat Choreography — Animation Research & References

Practical gameplay animation principles researched and applied to SAO Rising's 2.5D oblique combat choreography.

## 1. Core Principles Applied to 2.5D Combat

- **Anticipation & Telegraphing (SAO Canon Sword Skill Pre-Motion & System Assist)**:
  - **SAO Canon Basis** (SAO Fandom Wiki *Sword Skills*, Tokyo Otaku Mode Otapedia, RENOTE, NamuWiki): every Sword Skill requires an explicit skill-specific **Pre-Motion (예비 동작 / 초기 자세)** as its activation trigger condition. The instant the Cardinal System recognizes that stance, **the weapon immediately ignites in the skill's signature color** (e.g., Slant: luminous sky/light blue `#3ce8ff`, Vertical: azure blue `#4cb5ff`, Horizontal: soft cyan `#58f4ea`, Vorpal Strike: blood-crimson `#ff364d` with double-blade thrust reach, Linear: crisp silver-cyan `#7af0ff`). Once locked and released, **System Assist** drives the character along the predetermined trajectory at blistering speed (`70–118 ms` approach), followed by brief post-motion stiffness.
  - Therefore `weaponPrep` snaps crisply into one of 7 anatomically distinct `PrepStanceKind` trigger silhouettes (`high_diagonal`, `overhead_twohand`, `low_hip_coil`, `inline_thrust`, `sprinter_crouch`, `en_garde`, `polearm_brace`) — including stance-specific off-hand arm placement (two-handed hilt lock, forward sighting, fencing rear counterbalance, polearm haft grip) — and immediately radiates a multi-layer weapon light aura (outer shadow bloom + colored mid-sheath + white-hot core + crossguard System-Lock star glint + converging energy motes).
- **Timing & Spacing (Asymmetric Curves)**:
  - Uniform linear or symmetric sine motion reads as robotic.
  - Fast-out / slow-in spacing on offensive dashes concentrates energy into impact frames; slow-out / curved-arc spacing on backstep retreats communicates weight, momentum bleed, and tactical reset.
- **Arcs & Weapon Planes**:
  - Natural limb and blade swings travel on curved arcs rather than straight point-to-point interpolation (except deliberate fencing/spear linear thrusts where the tip tracks a taut line while the rear hand counterbalances).
  - Each Sword Skill owns an explicit trajectory plane (diagonal, vertical, horizontal, linear, leaping, rhombic multi-hit).
- **Follow-Through & Overlapping Action**:
  - Secondary masses (coat hem, hair, rear arm, post-impact weapon inertia) lag behind torso acceleration and settle after foot touchdown.
  - Prevents characters from looking like rigid cardboard cutouts sliding on rails.
- **Pose-to-Pose Keyframing with Procedural Interpolation**:
  - Author clean silhouette keyframes for each of the 14 motion phases (`ready`, `anticipation`, `weaponPrep`, `activation`, `acceleration`, `approach`, `strike`, `impact`, `hitStop`, `followThrough`, `recovery`, `retreat`, `landing`, `transition`), then evaluate procedurally at any timestamp `t`.
- **Hit-Stop & Impact Framing**:
  - Brief local actor freeze frames (`35–110 ms` depending on weight/skill) let the eye register blade contact, squash/stretch, and recoil vector.
  - Reserved for meaningful contact; ordinary attacks stay crisp without constant whole-screen slowdown.
- **Continuous Interruption Transitions (No Idle Reset)**:
  - Standard game-animation pitfall: cancelling into a generic hit-react clip that snaps from pose 0.
  - Solution: capture the exact evaluated pose at `t_interrupt` (position, lean, crouch, weapon offset/angle, glow) and drive a sharp impulse + smooth recovery/collapse directly from that snapshot.
- **Multi-Character Choreography (Switch)**:
  - **SAO Canon Basis** (SAO Vol. 1, *Hopeful Chant*, and Reki Kawahara's explanation of 《Switch》): melee space against medium monsters is effectively 1-on-1 due to blade interference / friendly fire. Switch exploits an intentional combat break (Sword Skill post-motion + enemy knockback/stagger, or guarding a heavy blow) so the outgoing front-line fighter disengages backward against inertia while the incoming partner bursts past on a separated lateral lane to claim frontline aggro and chain the next Sword Skill (**Offensive Switch**) or intercept an incoming blow to protect a vulnerable/preparing ally (**Defensive Switch**).
  - **Single-World-Path & 4-Stage Forward Dash Law**: never compound formation-slot displacement on top of attack-reach displacement (which causes teleport spikes); anchor every Switch maneuver to the exact pre-Switch pixel (`resolvePreSwitchGroundPos`), and drive forward Switch dashes with a \(C^1\)-continuous 4-stage trapezoidal velocity profile (**Hold / 정지 → Snap Accel / 급가속 → Constant High-Speed Cruise / 유지 → Sharp Foot-Plant Brake / 정지**).
  - Overlapping trajectories with lateral separation (`+18 px` outgoing vs `-18 px` incoming) turn two moves into one readable martial exchange even with VFX disabled.
- **Combat Readability Without VFX**:
  - Silhouette clarity (limb spacing, weapon angle, torso lean, foot width, elevation above grounded shadow) must convey weapon type, preparation, hit reaction, and Switch role even when all trails, sparks, and glow are toggled off.

## 2. Reference Materials

- Project reference: `.claude/skills/impeccable/reference/animate.md` (continuity, easing, reduced motion, filmstrip motion review).
- Project reference: `.claude/skills/aincrad-combat-motion/SKILL.md` (existing SAO Rising motion grammar and invariants).
- Project reference: `docs/DESIGN.md` & `docs/DESIGN_TOKENS.md` (AINCRAD visual identity and UI rules).
- Steve Swink, *Game Feel: A Game Designer's Guide to Virtual Sensation* / "Principles of Virtual Sensation" (Game Developer) — impact framing, input-to-response clarity, polish vs mechanical readability.
- Masahiro Sakurai / Action Combat Impact Studies ("Improving the Combat 'Impact' of Action Games", Game Developer) — hit-stop duration scaling, anticipation/follow-through asymmetry, pose holding at contact apex.
- Richard Williams, *The Animator's Survival Kit* — weight transfer, anticipation/follow-through spacing, foot planting, and overlapping secondary motion.
- Frank Thomas & Ollie Johnston, *Disney Animation: The Illusion of Life* — 12 principles adapted to real-time procedural combat silhouettes.
