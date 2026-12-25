# คืนคลื่นซ้อน (Night Frequency) — Phase 2 Implementation Plan

**Goal:** Expand the playable Phase 1 prototype into a 4-weapon, 4-zone, 2–4 player Authoritative Co-op 3D Action RPG with dynamic tidal routes, full volunteer faction outfits, party HUD/chat, ally VFX reduction, shared Sound Trace (`Q`) single-trigger locking, and support/tank reward sharing.

## Deliverables
1. **4 Weapons × 4 Skills (`src/nf/data/weapons.ts`, `src/nf/combat.ts`):**
   - `baton` (กระบองพับคู่): Combo 3 (`12/14/24`) + `1` ตัดจังหวะ, `2` กวาดปากซอย, `3` รับแล้วคืน (0.6s Parry + Counter + +30 ST), `4` ปิดวง (double 360° spin + pull inward + circle Trace).
   - `railgun` (เครื่องยิงหมุดแม่เหล็ก): Ranged `12m` (`11/12/22`, 3rd shot pierces `10m×1m` line & stops at walls + line Trace) + `1` หมุดหน่วง (-35% slow 2s), `2` เจาะแนว (0.65s charge, 5-target pierce line + Trace), `3` สายสะดุด (2-pin tripwire zone), `4` ถอนหมุด (recall spikes along return path).
   - `shield` (โล่ล้อเหล็ก): 2 edge bashes + 3rd `2.5m` ground slam (circle Trace) + `1` เบียดทาง (shove crowd away from allies), `2` ตั้งแนว (75% frontal guard + reflect), `3` เรียกสายตา (6.5m taunt + self shield), `4` ป้อมเคลื่อนที่ (4s mobile frontal barrier protecting allies).
   - `tuning_fork` (ส้อมเสียงยาว): 2 pulses + 3rd target-centered `2m` circle up to `9m` (circle Trace) + `1` ปรับคลื่น (AoE heal self + allies), `2` ตัดสัญญาณ (cleanse + interrupt), `3` เสียงต่ำ (-35% enemy damage zone), `4` ประสาน (AoE shield ring for party + Trace).
2. **Zone 4: ท่าเรือศิลาเวหา (`src/nf/data/mapData.ts`, `src/nf/nav.ts`, `src/nf-render/NfScene.ts`):**
   - Extends world to `X: -22..78` (`100m × 30m`) seamlessly east of the Futsal Court.
   - **Dynamic Tidal Cycle (`tidePhase` 0..1):** Low-lying wooden pier walkways are passable at Low Tide and submerged/blocked at High Tide, forcing route adaptation across upper crane bridges.
   - **NPC “ฝน” (Fon — Tape Runner):** Clue dialogue + Pier quest & weapon rack access; new Pier enemies + Crane Operator mini-boss.
3. **Full Dressing & 3 Volunteer Factions (`src/nf/data/items.ts`, `src/nf-render/NfActorRig.ts`):**
   - Distinct 3D meshes for all 4 weapons (Dual Batons, Magnetic Railgun, Iron Wheel Shield, Long Tuning Fork), faction emblem outfits (`ช่างสะพาน` / `นักจดเสียง` / `หน่วยไฟท้าย`), and custom `.glb` accessory hook (`public/assets/models/custom/`).
4. **Authoritative Co-op Server & Client (`server/nfServer.ts`, `src/nf/multiplayer.ts`, `src/nf/netClient.ts`, `src/nf-ui/NfHud.ts`, `src/nf-ui/NfPanels.ts`):**
   - Pure multi-player world simulation supporting `players: PlayerState[]` (`1..4` players), per-player cooldowns/stamina/traces, **shared Sound Trace `Q` single-trigger atomic lock**, and **contribution tracking (`damageDealt`, `healingDone`, `damageBlocked`)** so healers and tanks receive full EXP & loot!
   - Authoritative Node.js WebSocket server (`npm run server`, port `8787`) validating movement, attacks, skills, shared `Q`, and persisting player profiles server-side.
   - Client Co-op Panel `[P]` (Create Room / Join 4-digit Room Code), Party HUD (teammates HP/weapon/role), Party Chat, Shared `Q` permission toggle, and Ally VFX Reduction toggle (enemy danger telegraphs always remain 100% visible).
5. **Verification:** Vitest suite (all 4 weapons × 4 skills, wall-stopped railgun, tidal pathing, multiplayer simultaneous-`Q` single-trigger, healer/tank shared rewards), independent Reviewer Subagent audit, and live 2-tab Playwright Chrome Co-op verification (`0 errors, 0 warnings`).
