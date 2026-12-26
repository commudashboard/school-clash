# Night Frequency — MMORPG Core Expansion (Priorities 1–5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) with strict TDD (`test-driven-development`) and `verification-before-completion`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver Priorities 1–5 from the Codex/User MMORPG readiness audit: persistent online quest progress (plus Pier questline & Platform team switches), Credits economy + NPC Shop + Potions + Storage Locker, 4-stat system (`STR/DEX/INT/VIT`) + Advanced Class Promotions + LV 1–100 Skill Tree + Skill Books, Combat Crit/Accuracy/Evasion + Gather Pull + Hotbar Drag & Custom Keybinds, and LV 1–100 Elite/Rare monster progression + Zone Quick-Warp.

**Architecture:** Keep `src/nf/*` 100% pure deterministic TypeScript (zero Three.js/DOM imports) so `server/nfServer.ts` (60Hz Authoritative WebSocket Server) and the browser client share the exact same combat, economy, storage, progression, and quest rules. Preserve 100% backward compatibility with all 55 existing Vitest tests and `server/checkOnline.ts` (32-player + 2v2 Relay + restart persistence).

**Tech Stack:** TypeScript, Three.js, Vite 6, Node.js (`ws`, `tsx`, `node:sqlite`), Vitest, WebAudio API.

**Spec:** User + Codex audit report (2026-12-26) Priorities 1–5 (`docs/night-frequency-phase3-th.md` continuation).

## Global Constraints
- `src/nf/*` must NEVER import `three` or touch `document`/`window` (enforced by `world.test.ts`).
- 30 FPS vs 60 FPS determinism must remain exact (`nextWorldRandom(state)` seeded PRNG only — NEVER `Math.random()` inside `src/nf/`).
- All 55 existing tests in `src/nf/*.test.ts` and `server/*.test.ts`, plus `server/checkOnline.ts`, must continue passing with exit code 0.
- All new client commands must be validated and rate-limited in `server/nfServer.ts` (including NPC proximity checks for shop/locker/promotion, finite-number validation, and anti-duplication guards).
- All UI text must be clear Thai, XSS-safe (`escapeHtml` / `textContent`), and keyboard/mouse friendly.

## Review Focus
1. **Economy/Storage Duplication:** Depositing, withdrawing, buying, or selling negative/NaN/overflow quantities or equipped/quest items must be rejected cleanly on both client and server.
2. **Quest Sync Across Rooms:** Joining another host's room must never wipe a veteran player's saved `questStage` or `flags`; creating a room with a saved online profile must restore both `questStage` and dead-boss states.
3. **Determinism with Crit/Evasion:** Using `state.rngState` for Crit/Accuracy/Evasion rolls must remain bit-for-bit identical at 30 FPS and 60 FPS and must not break baseline LV 1 damage expectations in `world.test.ts`.
4. **Platform Team Switches vs Pathfinding:** Adding the Zone 5 Platform North/South synchronized switches must NOT block the main Platform corridor (`X = 78..100, Z = -3..9`) exercised by `checkOnline.ts` and `world.test.ts`.
5. **Custom Keybinds & Hotbar Drag:** Rebinding keys must never hijack text inputs (`input, textarea, select`) or break `Escape` panel closing, and corrupted `localStorage` data must safely fall back to defaults.

---

### Task 1 (Priority 1): Persistent Online Quests, Pier Questline & Platform Sync Switches

**Files:**
- Modify: `src/nf/types.ts`, `src/nf/data/mapData.ts`, `src/nf/data/quests.ts`, `src/nf/world.ts`, `src/nf/progression.ts`, `src/nf/save.ts`, `server/nfServer.ts`
- Test: `src/nf/mmorpg.test.ts` (new), `server/checkOnline.ts`

**Interfaces:**
- `WorldFlags` gains `pierQuestStage: 'none' | 'hunt_smugglers' | 'defeat_crane' | 'done'`, `pierSmugglersKilled: number`, `platformSwitchNTimer: number`, `platformSwitchSTimer: number`, `platformVaultClaimed: boolean`.
- `WORLD_NPCS` gains `platform_switch_n` `(84.5, -8.5)` and `platform_switch_s` `(84.5, 8.5)`.
- `SavedProfile` in `server/nfServer.ts` persists `questStage`, `flags`, `credits`, `storage`, `learnedBooks`.

- [ ] **Step 1:** Write failing TDD tests in `src/nf/mmorpg.test.ts` covering Pier quest progression (`npc_fon` -> 3 smugglers -> `pier_crane_boss` -> reward), Platform dual-switch synchronization window (8s), and save/restore of all new flags.
- [ ] **Step 2:** Run `npx vitest run src/nf/mmorpg.test.ts` and verify RED failure.
- [ ] **Step 3:** Implement `WorldFlags`, Pier questline, Platform dual-switch vault event, `save.ts` persistence, and `server/nfServer.ts` online quest persistence (merge/restore on room create & join).
- [ ] **Step 4:** Re-run Vitest and confirm GREEN.

---

### Task 2 (Priority 2): Credits Currency, NPC Shop, Potions & Storage Locker

**Files:**
- Modify: `src/nf/types.ts`, `src/nf/data/items.ts`, `src/nf/progression.ts`, `src/nf/world.ts`, `src/nf/combat.ts`, `src/nf/save.ts`, `server/nfServer.ts`
- Test: `src/nf/mmorpg.test.ts`

**Interfaces:**
- `PlayerState` gains `credits: number`, `storage: InventoryEntry[]`, `potionCd: number`.
- `ItemDef` supports `category: 'consumable' | 'book'`, `price?: number`, `sellPrice?: number`, `healHp?: number`, `restoreStamina?: number`.
- Commands: `useConsumable`, `buyItem`, `sellItem`, `storageDeposit`, `storageWithdraw`.

- [ ] **Step 1:** Write failing TDD tests for enemy credit drops, potion usage + cooldown (`1.5s`), NPC buy/sell (rejecting invalid qty, insufficient credits, equipped items, quest items), and locker deposit/withdraw + persistence.
- [ ] **Step 2:** Run `npx vitest run src/nf/mmorpg.test.ts` and verify RED failure.
- [ ] **Step 3:** Implement items (`potion_hp_sm`, `potion_hp_lg`, `potion_stamina`, `potion_elixir`, shop catalog), `useConsumableItem`, `buyShopItem`, `sellInventoryItem`, `depositToStorage`, `withdrawFromStorage`, plus server validation.
- [ ] **Step 4:** Re-run Vitest and confirm GREEN.

---

### Task 3 (Priority 3): 4 Core Stats (STR/DEX/INT/VIT), Job Promotions, LV 1–100 Skill Tree & Skill Books

**Files:**
- Modify: `src/nf/types.ts`, `src/nf/training.ts`, `src/nf/data/items.ts`, `src/nf/combat.ts`, `src/nf/progression.ts`, `src/nf/save.ts`, `server/nfServer.ts`
- Test: `src/nf/mmorpg.test.ts`, `src/nf/training.test.ts`

**Interfaces:**
- `PlayerStats` adds `intellect: number` alongside `power` (STR), `agility` (DEX), `endurance` (VIT).
- `Training` adds `jobs: Record<WeaponKind, { tier: 1 | 2 | 3; branch: 'a' | 'b' | null }>`.
- `NODES` expands from 4 nodes (`0..3` preserved identically) to 10 nodes (`0..9`, LV 2 → LV 100).
- `PlayerState` adds `learnedBooks: string[]`; 4 Skill Books (`book_crit_focus`, `book_evasion_step`, `book_wave_mastery`, `book_iron_guard`).
- Commands: `promoteJob` (`branch?: 'a' | 'b'`), `useConsumable` (also learns Skill Books), `develop` supports choices `0..9`.

- [ ] **Step 1:** Write failing TDD tests for `intellect` allocation/respec, LV 20 Tier-2 branch promotion & LV 50 Tier-3 master promotion, LV 15–100 Skill Tree node prerequisites & bonuses, and Skill Book permanent learning (preventing duplicate consumption).
- [ ] **Step 2:** Run `npx vitest run src/nf/mmorpg.test.ts` and verify RED failure.
- [ ] **Step 3:** Implement expanded `Training`, `NODES[0..9]`, Job Promotion definitions & bonuses, Skill Books, and `DerivedStats` integration.
- [ ] **Step 4:** Run full `npm test` (confirming existing `training.test.ts` + new tests ALL pass).

---

### Task 4 (Priority 4 & 5 Core): Crit/Acc/Eva Combat, Gather Pull, LV 1–100 Elite/Rare Monsters & Zone Quick-Warp

**Files:**
- Modify: `src/nf/types.ts`, `src/nf/data/enemies.ts`, `src/nf/combat.ts`, `src/nf/ai.ts`, `src/nf/progression.ts`, `src/nf/world.ts`, `server/nfServer.ts`
- Test: `src/nf/mmorpg.test.ts`

**Interfaces:**
- `DerivedStats` adds `critRate`, `critMult`, `accuracy`, `evasion`, `skillPower`.
- `EnemyTemplate` & `EnemyState` add `level`, `tier: 'normal' | 'elite' | 'rare' | 'boss'`, `evasion`, `accuracy`, `creditReward`.
- New enemies: `market_elite_bruiser` (LV 12 Elite), `pier_elite_captain` (LV 42 Elite), `platform_conductor_elite` (LV 75 Elite), `platform_phantom_rare` (LV 95 Rare).
- Commands: `gatherPull` (`[G]`, 8s CD, 12m aggro + pull non-boss enemies), `warpZone` (quick-warp to unlocked safe landing point per zone).
- Events: `hit` gains `isCrit?: boolean`; new events `attackMiss`, `playerDodge`, `gatherPull`, `zoneWarp`.

- [ ] **Step 1:** Write failing TDD tests for deterministic Crit/Miss/Dodge scaling with DEX/INT/Books, `gatherPull` aggro & cooldown, Elite/Rare spawn stats & high-tier drops, and `warpZone` validation (blocked in Relay/attack).
- [ ] **Step 2:** Run `npx vitest run src/nf/mmorpg.test.ts` and verify RED failure.
- [ ] **Step 3:** Implement deterministic PRNG combat rolls, Gather Pull, LV 1–100 Elite/Rare enemies, and Zone Quick-Warp (with server sanitization).
- [ ] **Step 4:** Run full `npm test` and confirm 100% pass (all 55 original tests + all new MMORPG tests).

---

### Task 5: 3D Visuals, Interactive UI (Shop, Locker, LV 1–100 Tree, Hotbar Drag, Keybinds, Map Warp) & Verification

**Files:**
- Create: `src/nf-ui/keybinds.ts`
- Modify: `src/nf-render/NfScene.ts`, `src/nf-render/NfVfx.ts`, `src/nf-ui/NfHud.ts`, `src/nf-ui/NfPanels.ts`, `src/nf-ui/nf.css`, `src/main.ts`, `server/checkOnline.ts`

- [ ] **Step 1:** Add 3D visuals in `NfScene.ts` (Elite amber aura & Rare violet-cyan aura rings, Platform North/South synchronized switch pedestals + Vault beacon) and `NfVfx.ts` (`CRIT!`, `พลาด!`, `หลบได้!`, Gather Pull shockwave ring).
- [ ] **Step 2:** Add `src/nf-ui/keybinds.ts` (custom keybind store + hotbar skill order store with safe fallback), wire HTML5 drag-to-reorder on HUD skill buttons, quick potion buttons (`[R]`, `[T]`), Gather Pull button (`[G]`), Credits counter, and `⚙️ ปุ่มควบคุม` modal.
- [ ] **Step 3:** Upgrade `NfPanels.ts` with Shop (`shop`), Storage Locker (`storage`), 4-stat `STR/DEX/INT/VIT` + Job Promotion + 10-node LV 1–100 Skill Tree + Learned Books in `[K]`, Consumable/Book use buttons in `[I]`, and Quick-Warp buttons in `[M]`.
- [ ] **Step 4:** Extend `server/checkOnline.ts` to assert online quest flags + credits + storage locker survive server restart!
- [ ] **Step 5:** Run ALL 4 verification gates (`typecheck`, `test`, `build`, `test:online`), restart `npm run server` daemon, perform live Playwright Chrome 3D QA (`0 errors, 0 warnings`), dispatch independent Code Review subagent, commit & push to `main`, and sync Notion Hub.
