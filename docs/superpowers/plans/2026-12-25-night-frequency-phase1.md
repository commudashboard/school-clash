# คืนคลื่นซ้อน (Night Frequency) — Phase 0 + Phase 1 Implementation Plan

> **Goal:** Build a playable, deterministic 3D Action RPG prototype ("คืนคลื่นซ้อน") inspired by classic school & martial arts online games (RAN Online), set in Thailand's Sila Weha port-town night college under an elevated railway, with a seamless 3-zone open world, realistic weighted animations, real-time modular 3D clothing/equipment swapping, the signature Sound Trace (`Q`) combat system, Lv 1–5 progression, 3 enemy archetypes + 2-phase Stationmaster Boss, local save persistence, and clean multiplayer-ready architecture.

**Architecture:** Pure deterministic fixed-timestep simulation (`src/nf/`, 60 Hz `FIXED_DT`, zero Three.js/DOM imports, Command-based input protocol, local-only 0.05s heavy hitstop) cleanly decoupled from Three.js 3D world/camera/rig rendering (`src/nf-render/`) and Thai MMORPG UI (`src/nf-ui/`).

**Tech Stack:** TypeScript 5.7, Three.js 0.188, Vite 6, Vitest 2, WebAudio SFX (`src/audio/sfx.ts`), Modular CC0 Quaternius `.glb` rigs (`public/assets/models/*.glb`).

**Specs:** `docs/ran-online-analysis-th.md`, `docs/night-frequency-prompt-th.txt`.

## Global Constraints
- Thai in-game UI, dialogues, items, skills, quests, and tooltips.
- Single seamless 3-zone connected map (`ลานวิทยุ` → `ตลาดใต้ราง` → `สนามฟุตซอลริมคลอง`) in true metric meters (`1 unit = 1m`).
- Camera: ~40° downward pitch, ~14m forward visibility, middle-mouse rotate, scroll zoom, automatic roof/wall occlusion fading.
- Controls: Left-click ground A* pathfinding, Left-click enemy auto-approach & attack, WASD override, `J` manual attack, `Tab` cycle target, `1–2` skills (hide unimplemented `3–4`), `Space` dash (3m / 0.25s / 0.15s i-frame / no wall clipping), `Q` Sound Trace replay, `F` interact/loot, `I` inventory & 3D outfit swap, `K` skills/stats, `M` map, `Esc` close/cancel, zero UI click-through.
- Combat: Twin Folding Batons (`12/14/24`, 1.2s combo reset; Skill 1 `ตัดจังหวะ` 15 ST / 2.5m / interrupt / 5s CD; Skill 2 `กวาดปากซอย` 25 ST / 150° / 3m / 35 dmg / 0.8m push / 0.28-0.12-0.35s / 7s CD), Sound Trace `Q` (3s / 0.4s warning / 60% dmg / single-use / dashed border + 3 ticks), local 0.05s hitstop on heavy hit only (never freeze world clock), identical hit counts at 30 FPS vs 60 FPS.
- Progression: Lv 1–5, stat points with preview + free respec at training dummy, Lv.3 skill mod choice (`+30°` vs `+1s` trace), 5 Scrap Metal guaranteed upgrade at Uncle Mek, Boss Cassette Tape finale with Phi Bua, 6-slot real-time 3D modular equipment (`weapon`, `top`, `bottom`, `shoes`, `back`, `hair`), local save (`nf_save_v1`), respawn at Radio Courtyard keeping items, Boss resets full HP, zero duplicate quest rewards.

## Tasks
1. **Task 1 (Phase 0):** Clean old card mode, expand WebAudio material SFX, create `src/nf/types.ts` + data modules (`weapons.ts`, `enemies.ts`, `items.ts`, `mapData.ts`, `quests.ts`).
2. **Task 2 (Phase 1A Logic):** Implement `src/nf/nav.ts` (grid A* pathfinding + wall sliding) and world simulation scaffold (`src/nf/world.ts`).
3. **Task 3 (Phase 1B Logic):** Implement `src/nf/combat.ts` (windup/active/recovery, hit-once-per-swing, Sound Trace `Q`, local hitstop) and `src/nf/ai.ts` (patrol, aggro/leash, safe-zone boundary, out-of-sight respawn, 3 enemies + 2-phase Boss + speakers).
4. **Task 4 (Phase 1C Logic):** Implement `src/nf/progression.ts` (EXP, Lv 1–5, stats/respec, Lv.3 mod, loot, craft, 6-slot equipment, quest state machine) and `src/nf/save.ts` (versioned LocalStorage save/load).
5. **Task 5 (Phase 1D Unit Tests):** Write comprehensive `src/nf/world.test.ts` covering full playthrough, miss/multi-hit, `Q` double-press/expiry, death/respawn, save/load, duplicate quest guard, wall collision, and 30 vs 60 FPS exact hit parity.
6. **Task 6 (Phase 1A–1B 3D Renderer):** Build `src/nf-render/NfActorRig.ts` (modular 3D clothing swap + footstep-synced & weighted dual-baton animation phase driver), `src/nf-render/NfScene.ts` (3-zone wet-night Thai campus with PBR textures, puddles, red radio tower, elevated rail market, futsal court, intro sequence), `src/nf-render/NfCamera.ts` (40° orbit/zoom + occlusion fade), and `src/nf-render/NfVfx.ts` (dashed Sound Trace + 3 ticks vs hatched enemy danger zones + rail track).
7. **Task 7 (Phase 1C UI & App Bootstrap):** Build `src/nf-ui/nf.css`, `src/nf-ui/NfCharacterCreate.ts`, `src/nf-ui/NfHud.ts`, `src/nf-ui/NfPanels.ts`, and wire `src/main.ts`.
8. **Task 8 (Phase 1D Verification):** Run `npm run typecheck`, `npm test`, `npm run build`, live Playwright Chrome 3D QA across all 3 zones, combat, `Q` replay, 3D clothing swap, Boss 2-phase, and 0 console errors/warnings.
