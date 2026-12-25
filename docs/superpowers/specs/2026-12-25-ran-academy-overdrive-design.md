# RAN Academy: Overdrive — Design Specification

> **แนวเกม:** Anime Night-Campus 2.5D Action Deckbuilder Roguelike (**Hades × Slay the Spire × Persona 5 Cut-in**)
> **แพลตฟอร์ม:** เว็บเกม 60 fps บน PC และมือถือแนวนอน (`1280×720`)
> **Workspace:** `d:\game` (แทนที่โปรเจกต์เกมเดิม โดยเก็บไฟล์ที่ใช้ต่อได้ไว้ครบ)
> **Linear Project:** `P-ITT-5` (`ITT-36` ถึง `ITT-40`) · **Notion Hub:** `RAN Academy: Overdrive — Project Hub`

---

## 1. เป้าหมายและเหตุผลในการออกแบบ (Intent & Why)

เปลี่ยนทิศทางจากเกม 3D กล้องหมุน 360° (ซึ่งติดคอขวดเรื่องปั้นโมเดลและแอนิเมชันคนจริงหลายสิบท่า) มาเป็น **2.5D มุมมองเฉียงบนสไตล์ *Hades* ผสมระบบการ์ดสกิลสดในมือแบบ *Slay the Spire* และคัตอินท่าไม้ตายสไตล์ *Persona 5 / Honkai: Star Rail*** เพื่อให้ได้:

- **ภาพสวยและมีเอกลักษณ์ทันที:** ใช้ WebGL Bloom/Glow, พื้นลานโรงเรียนยามค่ำสะท้อนแสงโคมไฟนีออน-ส้ม, เส้นฟันเรืองแสง, UI เฉียงจัดจ้านสีดำ-แดง-ทอง-ฟ้า, และภาพ Cut-in อนิเมะคมชัด
- **แอนิเมชันลื่นและ "มันส์มือ" ตั้งแต่วันแรก:** Dash มีภาพติดตา Afterimage + i-frame, ฟันคอมโบมี Hitstop `45ms` + Screen Shake + ตัวเลขดาเมจเด้ง + อนุภาคประกายไฟ
- **เล่นสนุกจบลูปได้จริงในเวลาสั้น (1 รอบ = 5–8 นาที):** ไม่ต้องรอ 8 เฟสกว่าจะสนุก — ตั้งแต่ M1–M2 ก็เล่นลุยเวฟ กดการ์ด กดคัตอิน เลือกการ์ด 1 ใน 3 และตีบอสหัวโจกจนจบรอบได้จริง

### Non-Goals & Anti-Goals
- **Non-Goals (ยังไม่ทำในเวอร์ชันแรก):** Multiplayer PvP/Co-op เรียลไทม์, โหมดเนื้อเรื่องยาวหลายบท, ระบบเติมเงิน/ล็อกอินรหัสผ่าน
- **Anti-Goals:** ห้ามนำภาพการ์ตูนแบนจากภาค RTS เดิมกลับมาปน (ทำให้ภาพดูไม่สวยทันที), ห้ามปล่อยแอนิเมชันแข็งทื่อไร้ Hitstop/Feedback, ห้ามให้ Logic เกมผูกติดกับ PixiJS จนรัน Unit Test ไม่ได้

---

## 2. แนวทางเทคโนโลยีที่เลือก (Approach A)

- **Selected — แนวทาง A (`PixiJS 8 WebGL + TypeScript + Vite` + HTML/CSS Persona-Style HUD):**
  - ใช้ **PixiJS 8** (WebGL 2D Renderer) สำหรับสนาม 2.5D, ตัวละคร, แสงไฟโคมถนน, เอฟเฟกต์ Additive Slash/Lightning/Particles, วงเตือนสีแดงบนพื้น และเงา
  - ใช้ **HTML/CSS Overlay** สำหรับ Persona 5-style skewed HUD (การ์ดสกิล 4 ใบในมือ, หน้าจอดราฟต์ 3 ใบ, แผนที่โรงเรียน 5 โหนด, และฉาก Cut-in ท่าไม้ตายเต็มจอ) เพื่อความคมชัดของฟอนต์ไทย **Kanit** + แอนิเมชัน CSS 60fps ระดับเกมคอนโซล
  - แยก **Pure Deterministic Game Logic** (`src/game/`) ออกจาก PixiJS และ DOM 100% (ใช้ Mulberry32 PRNG) พร้อมรันเทสต์ใน Node/Vitest
  - *ข้อแลกเปลี่ยนเทียบกับแนวทาง B (Godot 4):* ใช้เว็บมาตรฐานรันและทดสอบภาพสดใน Playwright Chrome ได้ทันที, Deploy ขึ้น Firebase Hosting (`school-clash-rts-th-8ffda.web.app`) ให้เปิดเล่นบนมือถือ/PC ได้เลยโดยไม่ต้องติดตั้งเอนจินภายนอก

---

## 3. ผลการตรวจไฟล์เดิมใน `d:\game` (เก็บ vs ลบ)

### ✅ ไฟล์ที่เก็บและนำกลับมาใช้ต่อ (ไม่ต้องลบ)
| ไฟล์เดิม | นำไปใช้ทำอะไรใน RAN Academy: Overdrive |
|---|---|
| `assets/sprites/leader_red_sheet.png` + `leader_red.png` | **พระเอกเริ่มต้น "เสือ (Tiger)"** — สไปรต์อนิเมะ 8 เฟรมเสื้อคลุมกาคุรันแดง-ดำคุณภาพสูง (ย้ายไป `public/assets/sprites/`) |
| `js/sfx.js` | **ระบบเสียง WebAudio สังเคราะห์ 16 สูตร** พร้อมตัวกันเสียงแตก (พอร์ตเป็น `src/audio/sfx.ts` แล้วต่อยอดเสียงจั่วการ์ด/คัตอิน) |
| `.firebaserc`, `firebase.json`, `js/firebase-config.js`, `database.rules.json` | **โครงสร้าง Firebase Spark สิงคโปร์ (`school-clash-rts-th-8ffda`)** พร้อม Deploy Hosting และ Cloud Save |
| `manifest.json`, `assets/icons/pwa_192.png`, `assets/icons/pwa_512.png` | ฐานตั้งค่า PWA (ย้ายเข้า `public/` และปรับชื่อเกมเป็น `RAN Academy: Overdrive`) |
| `.gitignore` | เก็บและเพิ่ม `dist/` |

### ❌ ไฟล์เก่าที่จะลบ/แทนที่ (เพื่อความสะอาดและคุมคุณภาพภาพ)
- โค้ด Phaser RTS เก่าทั้งหมด (`index.html`, `css/style.css`, `js/config.js`, `js/maps.js`, `js/logic.js`, `js/bot.js`, `js/net.js`, `js/scenes/*`, `sw.js`)
- โค้ด Three.js RPG เก่าทั้งหมด (`rpg.html`, `css/rpg.css`, `js/rpg/*`, `docs/ITT-27-cloud-save.patch`, `docs/SCHOOL_RPG_HANDOFF.md`, `docs/tests/test-rpg-cloud.js`)
- ภาพการ์ตูนแบนเดิมที่ทำให้ภาพดูไม่สวย (`assets/buildings/*`, `assets/portraits/*`, `assets/icons/icon_*.png`, `assets/sprites/student_*`, `leader_blue/green/yellow*`, `weapon_*`)
- วิดีโอพรีวิวเก่า (`RAN_Academy_Online_Preview.mp4`) และเอกสารเก่า (`GAME_DESIGN.md`, `README.md`, `docs/superpowers/plans/2026-12-10-phase1-isometric-rts.md`) — แทนที่ด้วยเอกสารใหม่ของ `RAN Academy: Overdrive`

---

## 4. กติกาและระบบเกมหลัก (Core Gameplay Spec)

### 4.1 ตัวละครผู้เล่น: เสือ (Tiger) — นักเรียนสายบู๊ดาบ/สายฟ้า
- **ค่าเริ่มต้น:** `HP 120/120`, `SP 0/6` (เริ่มห้องได้ `3 SP`, เด้งอัตโนมัติ `+0.45 SP/วิ` และได้ `+0.35 SP` ทุกครั้งที่ฟันปกติโดนศัตรู), `Overdrive 0/100%` (ได้ `+5%` ต่อการฟันโดน, `+10%` ต่อการเล่นการ์ดสกิล)
- **การเคลื่อนที่และการต่อสู้ (Hades Feel):**
  - `WASD` / `Arrow Keys`: เดิน 8 ทิศ ความเร็ว `280 px/s`
  - `Space` / `Shift` / `คลิกขวา`: **Dash พุ่งหลบ** ระยะ `155 px` ใน `0.18s` (คูลดาวน์ `0.75s`), มี **i-frame อมตะ `0.22s`**, ทิ้งภาพติดตาสีแดงเพลิง **Afterimage 4 เงา**
  - `คลิกซ้าย` (หรือกดค้าง / ปุ่ม `J`): **คอมโบฟัน 3 จังหวะ** ทิศทางตามเมาส์ (หรือ Auto-aim ศัตรูใกล้สุดบนมือถือ):
    - จังหวะ 1: ฟันเฉียงซ้าย (`14 DMG`, กว้าง `100°`, ระยะ `92 px`)
    - จังหวะ 2: ฟันตวัดขวา (`16 DMG`, กว้าง `115°`, ระยะ `96 px`)
    - จังหวะ 3 (Finisher): ฟันหมุนวงกว้าง (`26 DMG`, กว้าง `180°`, ระยะ `112 px`, Knockback + Hitstop `55ms`!)

### 4.2 ระบบการ์ดสกิลสดในมือ (Live 4-Card Deck — Slay the Spire)
- เด็คเริ่มต้นมี **10 ใบ** (สับด้วย Mulberry32) จั่วขึ้นมือสูงสุด **4 ใบ** ตลอดการต่อสู้
- กดปุ่ม **`1` `2` `3` `4`** หรือคลิก/แตะที่การ์ดเพื่อร่ายทันทีตามทิศเมาส์/เป้าหมาย ใช้ `SP` ตามราคาการ์ด → การ์ดที่ใช้วนลงกองทิ้งแล้วจั่วใบใหม่ขึ้นมือใน `0.35s` (หมดกองจั่วจะสับกองทิ้งกลับมาอัตโนมัติ)

| การ์ด | ค่าร่าย SP | สี/สาย | เอฟเฟกต์ในสนาม |
|---|---:|---|---|
| **⚡ ฟ้าผ่าลูกโซ่ (Chain Volt)** | 2 SP | สายฟ้า | ยิงสายฟ้าชิ่งศัตรูสูงสุด 4 ตัว (`34 DMG` + ช็อตชะงัก `0.5s`) |
| **⚔️ พายุฟันกวาด (Crimson Cyclone)** | 2 SP | ดาบ | หมุนตัวฟัน 360° รอบตัว (`42 DMG` + ผลักศัตรูออก) |
| **🌀 พุ่งแทงทะลุ (Phantom Piercer)** | 1 SP | ความเร็ว | พุ่งทะลุแนวเส้นตรง `240 px` (`30 DMG` ทุกตัวที่ผ่าน + i-frame) |
| **🛡 โล่สะท้อน (Iron Counter)** | 1 SP | ป้องกัน | ได้เกราะ `28 Shield` นาน `4s` + สะท้อนดาเมจเมื่อโดนตี |
| **🔥 ใบมีดเพลิง (Blaze Arc)** | 2 SP | ไฟ | ส่งคลื่นดาบไฟพุ่งไกล `340 px` (`38 DMG` + เผาไหม้ `18 DMG/3s`) |
| **💨 จังหวะเร่งเครื่อง (Adrenaline)** | 1 SP | เสริมพลัง | เพิ่มความเร็วตี & เดิน `+35%` นาน `4s` + จั่วการ์ดรีเฟรชมือ |
| **⚡ โอเวอร์ไดรฟ์: อัสนีบาตทลายสถาบัน!** *(การ์ดทองพิเศษ)* | **Overdrive 100%** | **Ultimate** | **หยุดเวลา 0.7s ขึ้น Persona 5 Anime Cut-in เต็มจอ** → ระเบิดสายฟ้ากวาดทั้งลาน `110 DMG` + สตัน `1.5s`! |

### 4.3 ศัตรู, วงเตือนแดง, แผนที่ 5 โหนด & บอสหัวโจก (M2)
- **ศัตรู 3 แบบ:**
  1. **นักเรียนสายหมัด (Brawler):** `HP 55`, วิ่งเข้าตีระยะใกล้พร้อมแฟลชเตือนสั้น `0.35s`
  2. **รุ่นพี่ไม้เบสบอล (Bruiser):** `HP 105`, ขึ้น **วงกลมเตือนสีแดงบนพื้น (`0.85s`)** ก่อนทุบพื้นแรง `22 DMG`
  3. **นักวิ่งพุ่งชน (Striker):** `HP 70`, ขึ้น **เส้นเตือนสีแดงแนวยาว (`0.75s`)** แล้วพุ่งแทงความเร็วสูง `18 DMG`
- **บอสประจำด่าน: "หัวโจกดาดฟ้า — พี่สิงห์เหล็ก" (`HP 520`, 2 เฟส):**
  - เฟส 1: ทุบพื้นวงแดง + พุ่งชน 2 จังหวะ
  - เฟส 2 (`HP < 50%`): เปิดออร่าแดง ปล่อยคลื่นช็อกเวฟวงแหวนต้องกด `Space` Dash ข้าม!
- **โครงสร้าง 1 รอบการเล่น (Campus Run — 5 โหนดแบบ Slay the Spire):**
  1. โหนด 1: **ลานหน้าประตูโรงเรียน** (สู้เวฟ 2 รอบ → จบแล้วเลือกการ์ดใหม่ 1 ใน 3 ใบ)
  2. โหนด 2: แยก 2 ทาง — **โรงอาหาร (สู้เวฟได้การ์ด Rare)** หรือ **ห้องพยาบาล (ฟื้น HP 50% + เลือกการ์ด 1 ใบ)**
  3. โหนด 3: **โถงทางเดินกลาง** (สู้เวฟเข้มข้น → เลือกการ์ด 1 ใน 3 ใบ)
  4. โหนด 4: แยก 2 ทาง — **ร้านสหกรณ์ (อัปเกรดการ์ดในเด็ค +40% แรงขึ้น)** หรือ **สนามบอล (สู้ Elite ได้เงิน/การ์ดดี)**
  5. โหนด 5: **ดาดฟ้าสถาบัน — บอสหัวโจก!** (ชนะ → หน้าจอ Victory + คะแนนรอบ + เล่นรอบใหม่)

---

## 5. โครงสร้างไฟล์ใหม่ใน `d:\game`

```text
d:\game\
├── package.json              # Vite + TypeScript + PixiJS 8 + Vitest
├── tsconfig.json
├── vite.config.ts
├── index.html                # โหลดฟอนต์ Kanit + Orbitron + Canvas + Persona HUD overlay
├── firebase.json             # ชี้ public: "dist" สำหรับ deploy ขึ้น Firebase Hosting
├── .firebaserc               # school-clash-rts-th-8ffda (เก็บจากของเดิม)
├── database.rules.json       # เก็บจากของเดิม
├── public/
│   ├── manifest.json         # PWA Manifest (เก็บและอัปเดตชื่อ)
│   └── assets/
│       ├── icons/            # pwa_192.png, pwa_512.png (เก็บจากของเดิม)
│       ├── sprites/          # leader_red_sheet.png, leader_red.png (เก็บจากของเดิม) + สไปรต์อนิเมะใหม่
│       └── art/              # ภาพ Cut-in ท่าไม้ตาย + ภาพการ์ดอนิเมะ (สร้างใหม่ใน M1/M3)
└── src/
    ├── main.ts               # จุดเริ่มเกม เชื่อม PixiRenderer + GameLogic + HudUI + SFX
    ├── game/
    │   ├── types.ts          # ชนิดข้อมูล State, Unit, Card, Enemy, RunNode
    │   ├── cards.ts          # ข้อมูลการ์ดทั้งหมด (เด็คเริ่ม + การ์ดดราฟต์ + อัปเกรด)
    │   ├── logic.ts          # Pure Deterministic RTS/Action Deckbuilder Logic (Mulberry32, ไม่มี Pixi)
    │   └── logic.test.ts     # ชุด Unit Test ครบทุกสูตร (คอมโบ, i-frame, เด็ค, SP, Overdrive, บอส)
    ├── render/
    │   ├── PixiArena.ts      # PixiJS 8 WebGL 2.5D ลานโรงเรียนยามค่ำ, แสงโคมไฟ, Bloom, Slash, Afterimage
    │   └── VfxLayer.ts       # เส้นฟัน Additive, สายฟ้าลูกโซ่, วงเตือนแดง, อนุภาคซากุระ/ไฟ
    ├── ui/
    │   ├── HudOverlay.ts     # HUD สไตล์ Persona 5 (HP/SP/Overdrive, การ์ด 4 ใบ, 3-Card Draft, แผนที่ 5 โหนด)
    │   └── CutInOverlay.ts   # แอนิเมชันแถบเฉียง Anime Cut-in 0.7s เมื่อกดท่าไม้ตาย Overdrive
    ├── audio/
    │   └── sfx.ts            # พอร์ตจาก js/sfx.js เดิม + เพิ่มเสียงการ์ด/คัตอิน/Overdrive
    └── lib/
        └── firebaseConfig.ts # พอร์ตจาก js/firebase-config.js เดิม
```

---

## 6. ลำดับ Milestone (ตรงกับ Linear `P-ITT-5`)

- **M0 (`ITT-36`):** ล้างไฟล์เก่า เก็บไฟล์ที่ใช้ต่อได้ ตั้ง `Vite + TS + PixiJS 8`, พอร์ต `sfx.ts` + `firebaseConfig.ts`, แกน Pure Logic + ฉากลานโรงเรียนยามค่ำ 2.5D
- **M1 (`ITT-37`):** ระบบสู้ *Hades* (Dash Afterimage + คอมโบ 3 จังหวะ + Hitstop + เส้นฟัน Bloom) + การ์ดสด 4 ใบในมือ + **Persona 5 Overdrive Cut-in** + HUD เฉียง
- **M2 (`ITT-38`):** เวฟศัตรู 3 แบบ + วงเตือนแดง + บอสหัวโจกดาดฟ้า + หน้าจอเลือกการ์ด 1 ใน 3 + แผนที่โรงเรียน 5 โหนด (เล่นจบรอบสมบูรณ์)
- **M3 (`ITT-39`):** อาร์ตอนิเมะคุณภาพสูง (Cut-in เต็มจอ, ภาพการ์ด, สไปรต์ศัตรู/บอส), เสียงเต็มชุด, Meta-Progression & Local/Cloud Save
- **M4 (`ITT-40`):** ปุ่มควบคุมมือถือแนวนอน, Playwright Visual QA 60fps 0 errors, Deploy Firebase Hosting & Push GitHub
