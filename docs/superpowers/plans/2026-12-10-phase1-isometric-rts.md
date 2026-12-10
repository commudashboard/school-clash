# ศึกโรงเรียน (School Clash) — Phase 1 Isometric RTS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** สร้างเกม Phase 1 แนว Isometric RTS แนวนอน (`1280×720`) พร้อมชุดภาพ PNG ต้นฉบับสมจริง (อาคารโรงเรียน 4 แห่ง, โซนสถานที่สมจริง, ตัวละครนักเรียน/หัวโจก, อาวุธไม้/กระบอง), ระบบคุมทัพคลาสสิก, ร้านค้าไอเทม, สกิลหัวโจก, Minimap และบอท AI 3 ตัว

**Architecture:** แยกชั้นข้อมูลและตรรกะเกมล้วน (`js/config.js`, `js/maps.js`, `js/logic.js`, `js/bot.js`) ออกจากชั้นวาดภาพ Phaser 3 (`js/scenes/GameScene.js`) อย่างเด็ดขาด โดยตรรกะใช้พิกัด 2D `1600×1600` (Pure Function + Mulberry32 seed) แล้วชั้น Phaser แปลงเป็นมุมมอง 2:1 Isometric พร้อม Depth-Sorting และซ้อนภาพ PNG อาคาร/ตัวละคร/อาวุธจริงจาก `assets/`

**Tech Stack:** HTML5, CSS3, Vanilla JS (ES6+, ไม่มี build/npm), Phaser 3.80.1 (CDN), Google Fonts "Kanit", Python 3 + Pillow (สำหรับสคริปต์ตัดพื้นหลัง PNG ตอนสร้าง asset), Node.js (สำหรับรัน Unit Test และ Static Server ทดสอบ)

**Spec:** `d:\game\GAME_DESIGN.md`

## Global Constraints

- ทำงานเฉพาะ Phase 1 เท่านั้น (ยังไม่ทำฉากเมนู/ห้องออนไลน์/Firebase)
- ไม่ใช้ขั้นตอน build, ไม่ใช้ npm และไม่ใช้ bundler — เปิดผ่าน Static HTTP Server (`http://127.0.0.1:4173`) ได้ทันที
- โหลด Phaser 3.80.1 จาก CDN (`https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js`) และ Google Fonts `Kanit`
- ใช้เครื่องมือฟรีเท่านั้น ห้ามใช้บริการที่ต้องผูกบัตรเครดิต
- `js/config.js`, `js/maps.js`, `js/logic.js`, `js/bot.js` ห้ามอ้างอิง `Phaser` และห้ามใช้ `Math.random()` ตรง ๆ (ใช้ `GameLogic.nextRandom(rngState)` แบบ Mulberry32 เท่านั้น)
- คอมเมนต์ในโค้ดทุกไฟล์เขียนเป็นภาษาไทยทั้งหมด
- จอแนวนอนมาตรฐาน `1280×720` (`Phaser.Scale.FIT`, `CENTER_BOTH`)
- ภาพ PNG ใน `assets/` สร้างใหม่ทั้งหมด ตัดพื้นหลังโปร่งใสเรียบร้อย ห้ามใช้ชื่อ ภาพ หรือเสียงจาก School Wars ต้นฉบับ

## Review Focus

1. **การซื้ออาวุธ/ไอเทมเมื่อเลือกหลายตัวและเงินไม่พอหรือมีของดีกว่าอยู่แล้ว:** การกดซื้อ `wood` ห้ามลดขั้นตัวที่ถือ `baton` อยู่แล้ว, ต้องข้ามตัวที่มีของชิ้นนั้นแล้ว, ให้สิทธิ์หัวโจกก่อน และห้ามเงินติดลบ (pinned in Task 3)
2. **การถอยหัวโจกเลือดน้อยด้วยคำสั่ง `move` กลางวงล้อมศัตรู:** ยูนิตที่อยู่ในคำสั่ง `move` ต้องไม่หยุดหันไปสู้ตาม Auto-Aggro จนกว่าจะเดินถึงจุดหมาย เพื่อให้ผู้เล่นถอยกลับห้องพยาบาลได้จริง (pinned in Task 3)
3. **การยึดโซนที่ถูกแย่งและการตีฐานโรงเรียนแตกกลางเกม:** เมื่อมีศัตรูเดินเข้าวงยึด `115 px` ความคืบหน้าต้องหยุดชั่วคราวโดยไม่รีเซ็ตผิดพลาด และเมื่อฐานโรงเรียน HP ถึง `0` ต้องกำจัดฝ่ายนั้น ยกเลิกคำสั่งที่เล็งยูนิต/ฐานของฝ่ายนั้น และคืนโซนข้างเคียงกลับเป็นกลาง (pinned in Task 3)
4. **การกดซื้อ `recruit` ตอนเต็ม Pop Cap หรือกดซื้อ `drink` ตอนเลือดเต็ม:** ต้องไม่หักเงินผู้เล่นฟรี และส่ง event แจ้งเหตุผลให้ UI แสดงข้อความชัดเจน (pinned in Task 3)
5. **ความแม่นยำของเมาส์/กรอบเลือก/คลิกขวา/Minimap ขณะเลื่อนกล้องและซูม:** การแปลงพิกัดหน้าจอ ↔ พิกัดโลก `1600×1600` ต้องชดเชย camera scroll และ zoom ให้ตรงตำแหน่งยูนิตและจุดคลิกทุกค่าซูม `0.65×–1.4×` (pinned in Task 5)

---

## File Structure

- `assets/buildings/*.png` (9 ไฟล์): `school_red.png`, `school_blue.png`, `school_green.png`, `school_yellow.png`, `infirmary.png`, `cafeteria.png`, `shop_zone.png`, `football_field.png`, `tree.png`
- `assets/sprites/*.png` (10 ไฟล์): `student_red.png`, `student_blue.png`, `student_green.png`, `student_yellow.png`, `leader_red.png`, `leader_blue.png`, `leader_green.png`, `leader_yellow.png`, `weapon_wood.png`, `weapon_baton.png`
- `assets/icons/*.png` (3 ไฟล์): `icon_jacket.png`, `icon_shoes.png`, `icon_drink.png`
- `js/config.js`: ค่าตัวเลขเกมทั้งหมด (โรงเรียน 4 แห่ง, หัวโจกและสกิล, ค่าพลังยูนิต, โซน, ร้านค้า, บอท, พารามิเตอร์ Isometric)
- `js/maps.js`: ข้อมูล `map01` (9 โซนสมมาตร 4 มุม, เส้นถนน, ตำแหน่งต้นไม้ประดับ) และตัวแปลงพิกัด Isometric (`worldToIso`, `isoToWorld`)
- `js/logic.js`: ตรรกะเกมล้วน (`GameLogic`) แบบ Pure Functions ครบทุกกลไก RTS
- `js/bot.js`: สมองบอท AI ล้วน (`BotAI`) สำหรับ 3 บอทระดับปกติ
- `js/scenes/GameScene.js`: ฉากเรนเดอร์ Isometric Phaser 3, คุมทัพคลาสสิก, ร้านค้า HUD, สกิลหัวโจก, Minimap และหน้าสรุปผล
- `css/style.css`: สไตล์หน้าเว็บแนวนอน `1280×720`
- `index.html`: หน้าโหลด CDN Phaser 3, ฟอนต์ Kanit และสคริปต์ทั้งหมด

---

### Task 1: สร้างชุดภาพ PNG ต้นฉบับสมจริงและตัดพื้นหลังโปร่งใส (`assets/`)

**Files:**
- Create: `assets/buildings/school_red.png`, `school_blue.png`, `school_green.png`, `school_yellow.png`, `infirmary.png`, `cafeteria.png`, `shop_zone.png`, `football_field.png`, `tree.png`
- Create: `assets/sprites/student_red.png`, `student_blue.png`, `student_green.png`, `student_yellow.png`, `leader_red.png`, `leader_blue.png`, `leader_green.png`, `leader_yellow.png`, `weapon_wood.png`, `weapon_baton.png`
- Create: `assets/icons/icon_jacket.png`, `icon_shoes.png`, `icon_drink.png`
- Scratch helper: `<artifactDir>/scratch/cutout_assets.py`

**Interfaces:**
- Produces: ไฟล์ PNG พื้นหลังโปร่งใส (RGBA) ครบ 22 ไฟล์ตามชื่อไฟล์ด้านบน, ความกว้างอาคาร `256px` (`football_field.png` = `360px`, `tree.png` = `120px`), ความสูงนักเรียน `112px`, หัวโจก `140px`, อาวุธ `68px`, ไอคอน `64×64px` พร้อมตัดขอบโปร่งใสแน่น (tight alpha bbox) เพื่อให้ anchor เท้า/ฐานอาคารตรงเป๊ะใน Task 5

- [ ] **Step 1: สร้างภาพอาคารและโซน 9 ไฟล์ด้วย `image-generator`**
  สร้างภาพมุมมอง 2:1 Isometric game asset (สีสด คมชัด สไตล์เกม RTS สมจริงกึ่งอนิเมะ วางวัตถุเดี่ยวกลางพื้นหลังสีขาวล้วนบริสุทธิ์ ไม่มีเงาพื้น ไม่มีตัวหนังสือ) สำหรับโรงเรียน 4 สี, ห้องพยาบาล, โรงอาหาร, ร้านสหกรณ์, สนามฟุตบอลกลาง และต้นไม้

- [ ] **Step 2: สร้างภาพตัวละครนักเรียน 4 สี + หัวโจก 4 ตัว + อาวุธ 2 ชิ้น + ไอคอน 3 ชิ้นด้วย `image-generator`**
  สร้างตัวละครมุมเฉียง 3/4 isometric (นักเรียนชุดกาคุรันแต่งสีประจำโรงเรียน 4 สี, หัวโจก 4 คาแร็กเตอร์เด่นชัด, ไม้หน้าสาม, กระบองเหล็ก, เสื้อแจ็คเก็ต, รองเท้าผ้าใบ, น้ำดื่ม) บนพื้นหลังสีขาวล้วนบริสุทธิ์

- [ ] **Step 3: เขียนและรันสคริปต์ตัดพื้นหลังโปร่งใส + ปรับขนาดมาตรฐาน (`cutout_assets.py`)**
  ใช้ Pillow flood-fill จากขอบภาพทั้ง 4 ด้าน (ลบพื้นขาวเฉพาะรอบนอก ไม่เจาะสีขาวข้างในตัวอาคาร/เสื้อ) + edge feather/despill ลดขอบขาว + crop แน่นตาม alpha + resize ตามขนาดมาตรฐาน แล้วบันทึกทับลง `d:\game\assets\...`

- [ ] **Step 4: ตรวจสอบภาพ PNG ทั้ง 22 ไฟล์ด้วยสคริปต์และตรวจสายตาผ่าน Contact Sheet**
  Run: สคริปต์ตรวจว่าครบ 22 ไฟล์, โหมด `RGBA`, มุมทั้ง 4 มี alpha = `0`, และสร้าง Contact Sheet บนพื้นสีเข้ม `#1E293B` แล้วเปิดดูด้วย `read_file`
  Expected: ครบ 22 ไฟล์ พื้นหลังโปร่งใสสะอาด ไม่มีกรอบขาวค้างรอบตัวละครหรืออาคาร

---

### Task 2: สร้างไฟล์ตั้งค่าและข้อมูลแผนที่ Isometric (`js/config.js`, `js/maps.js`)

**Files:**
- Create: `d:\game\js\config.js`
- Create: `d:\game\js\maps.js`
- Test: `<artifactDir>/scratch/test_config_maps.js`

**Interfaces:**
- Produces:
  - `window.SchoolClashConfig` (`CONFIG`): `GAME_WIDTH: 1280`, `GAME_HEIGHT: 720`, `WORLD_SIZE: 1600`, `WORLD_MARGIN: 60`, `ISO_SCALE_X: 0.85`, `ISO_SCALE_Y: 0.425`, `MATCH_DURATION: 600`, `FIXED_DT: 0.05`, `STARTING_CASH: 120`, `SCHOOLS` (`lightning`, `iron`, `flower`, `wisdom`), `UNITS` (`student`, `leader`), `ZONES` (`school`, `heal`, `economy`, `center`), `SHOP_ITEMS` (`wood`, `baton`, `jacket`, `shoes`, `drink`, `recruit`), `COMBAT`, `BOT_DIFFICULTY`
  - `window.SchoolClashMaps` (`MAPS`, `worldToIso(wx, wy, config)`, `isoToWorld(ix, iy, config)`): `MAPS.map01` ที่มี 9 โซนสมมาตร 4 มุม, `roads` (คู่พิกัดถนนเชื่อมโซน), `trees` (พิกัดต้นไม้ประดับรอบนอกถนน)

- [ ] **Step 1: เขียน unit test ตรวจสอบ Config และความสมมาตรของ `map01` (failing test)**

```js
assert.strictEqual(CONFIG.GAME_WIDTH, 1280);
assert.strictEqual(CONFIG.GAME_HEIGHT, 720);
assert.strictEqual(CONFIG.MATCH_DURATION, 600);
assert.strictEqual(MAPS.map01.zones.length, 9);
// ตรวจระยะจากโรงเรียนทั้ง 4 มุมไปยังสนามฟุตบอลกลาง (800, 800) ต้องเท่ากันเป๊ะ
// ตรวจ worldToIso <-> isoToWorld แปลงกลับได้แม่นยำคลาดเคลื่อน < 1e-6
```

- [ ] **Step 2: รัน test เพื่อยืนยันว่า fail ก่อนสร้างไฟล์**
  Run: `node "<artifactDir>\scratch\test_config_maps.js"`
  Expected: FAIL (`Cannot find module`)

- [ ] **Step 3: สร้าง `d:\game\js\config.js` และ `d:\game\js\maps.js` ตามค่าใน Spec ข้อ 4**
  ประกาศค่าตัวเลขครบถ้วนแบบ `Object.freeze`, คอมเมนต์ภาษาไทย, รองรับโหลดได้ทั้งในเบราว์เซอร์ (`window.*`) และ Node (`module.exports`) เพื่อทดสอบโดยไม่ต้องมี Phaser

- [ ] **Step 4: รัน test เพื่อยืนยันว่าผ่านครบ**
  Run: `node "<artifactDir>\scratch\test_config_maps.js"`
  Expected: PASS ทุกข้อ

---

### Task 3: สร้าง Pure Isometric RTS Game Logic (`js/logic.js`)

**Files:**
- Create: `d:\game\js\logic.js`
- Test: `<artifactDir>/scratch/test_logic.js`

**Interfaces:**
- Consumes: `CONFIG` (`js/config.js`), `MAPS` (`js/maps.js`)
- Produces: `window.SchoolClashLogic` (`GameLogic`):
  - `nextRandom(rngState)` → `{ value, rngState }` (Mulberry32)
  - `createInitialState({ mapData, config, seed, players })` → `state` (JSON-serializable)
  - `getPopCap(state, slot, mapData, config)` → `number`
  - `getUnitCount(state, slot)` → `number`
  - `getUnitStats(state, unit, config)` → `{ maxHp, atk, range, speed, attackCooldown, damageReduce }`
  - `applyCommand(state, cmd, mapData, config)` → `newState` (รองรับ `cmd.type`: `'move'`, `'attackMove'`, `'attackUnit'`, `'attackZone'`, `'buyItem'`, `'useSkill'`)
  - `step(state, dt, mapData, config)` → `newState`
  - `getRankings(state, mapData)` → `Array<RankRow>`
  - `checkWinner(state, mapData)` → `slot | null`

- [ ] **Step 1: เขียนชุด Unit Test ครบทุกกลไกและ Review Focus 1–4 (`test_logic.js`)**

```js
// 1. ไม่มี Phaser และ Math.random ในโค้ด, state แปลง JSON ไป-กลับได้ 100%, pure immutability
// 2. สถานะเริ่มต้น: 4 โรงเรียน (slot 0-3), แต่ละฝ่ายมีหัวโจก 1 + นักเรียน 3, เงิน 120฿, 9 โซน
// 3. การเดิน normal `move` (Review Focus 2): หัวโจกเลือดน้อยที่สั่ง `move` ข้างศัตรูต้องเดินหนีตรงไปยังจุดหมายโดยไม่หยุดสู้จนกว่าจะถึง
// 4. Auto-Aggro & `attackMove`: ยูนิต `idle`/`attackMove` วิ่งเข้าตีศัตรูในระยะ 170px และสู้จนดาเมจลด HP จริง
// 5. ร้านค้า & อาวุธ (Review Focus 1 & 4):
//    - ซื้อ `wood` (50฿) -> ATK +6, ระยะ +8; ซื้อ `baton` (120฿) -> ทับ `wood`, ATK +13, โอกาสสตัน 20%
//    - ซื้อ `wood` ซ้ำใส่ตัวที่ถือ `baton` -> ห้ามลดขั้นและห้ามหักเงิน
//    - เลือก 3 ตัวแต่มีเงิน 100฿ กดซื้อ `wood` -> ติดให้หัวโจกก่อน + ลูกน้อง 1 ตัว เหลือเงิน 0฿ ไม่ติดลบ
//    - กดซื้อ `drink` ให้ตัวเลือดเต็ม หรือ `recruit` ตอนเต็ม Pop Cap -> ไม่หักเงินและออก event `shopDenied`
// 6. สกิลหัวโจกทั้ง 4 โรงเรียน + คูลดาวน์ 20 วิ + หัวโจกตายแล้วเกิดใหม่ใน 20 วิ
// 7. ยึดโซนกลาง (Review Focus 3): ยืน 4 วิยึดสำเร็จ, มีศัตรูในรัศมี 115px ความคืบหน้าหยุดค้างไม่พัง, ห้องพยาบาลฮีล +10 HP/วิ
// 8. ตีฐานโรงเรียนแตก (Review Focus 3): HP 500 -> 0 ฝ่ายนั้นถูกกำจัด, โซนข้างเคียงคืนเป็นกลาง, คำสั่งศัตรูที่เล็งฝ่ายนั้นกลับเป็น idle, เหลือฝ่ายเดียว checkWinner คืน slot ชนะ
```

- [ ] **Step 2: รัน test เพื่อยืนยันว่า fail**
  Run: `node "<artifactDir>\scratch\test_logic.js"`
  Expected: FAIL (`Cannot find module`)

- [ ] **Step 3: เขียน `d:\game\js\logic.js` ให้ครบทุกฟังก์ชันตามสเปกข้อ 4 และ 5.2**
  เน้นการคำนวณแบบ Pure Function (clone ก่อนแก้), Open-Plaza circular pushout + tangent slide รอบฐานอาคาร `75px`, Separation ระหว่างยูนิตไม่ให้ซ้อนทับ, คำนวณ Buff/Debuff/Stun, โซนฮีล/รายได้/ผลิตนักเรียนอัตโนมัติ และเงื่อนไขชนะ

- [ ] **Step 4: รัน test เพื่อยืนยันว่าผ่านครบทุกเคส**
  Run: `node "<artifactDir>\scratch\test_logic.js"`
  Expected: `ALL LOGIC TESTS PASSED` (exit code 0)

---

### Task 4: สร้างระบบบอท AI ล้วน (`js/bot.js`)

**Files:**
- Create: `d:\game\js\bot.js`
- Test: `<artifactDir>/scratch/test_bot.js`

**Interfaces:**
- Consumes: `CONFIG`, `MAPS`, `GameLogic`
- Produces: `window.SchoolClashBot` (`BotAI`):
  - `decideCommands(state, slot, mapData, config)` → `Array<Command>`
  - `tickBots(state, dt, mapData, config)` → `newState`

- [ ] **Step 1: เขียน unit test จำลองบอท 3 ตัวเล่นจริง 120 วินาที (`test_bot.js`)**

```js
// 1. ไม่มี Phaser และ Math.random ใน bot.js
// 2. จำลอง 120 วิ (2400 steps ที่ dt=0.05): บอทต้องซื้ออาวุธ/ไอเทมอย่างน้อย 3 ชิ้น, จ้างคนเพิ่ม, ยึดโซนกลางได้หลายแห่ง, เกิดการปะทะ/กดสกิลหัวโจก และ state ไม่มี NaN
// 3. ทดสอบสัญชาตญาณป้องกันฐาน: เมื่อศัตรูตีฐานบอท บอทต้องออกคำสั่งให้ยูนิตกลับมาตีศัตรูที่หน้าฐาน
```

- [ ] **Step 2: รัน test เพื่อยืนยันว่า fail**
  Run: `node "<artifactDir>\scratch\test_bot.js"`
  Expected: FAIL

- [ ] **Step 3: เขียน `d:\game\js\bot.js` ตามลำดับการตัดสินใจใน Spec ข้อ 4.7**
  รองรับ 4 พฤติกรรมหลัก: ป้องกันฐาน, บริหารเงินซื้อไม้/กระบอง/เกราะ/จ้างคน + กดสกิลหัวโจกเมื่อเข้าวงสู้, ถอยหัวโจกเลือดต่ำกว่า 35% ไปฮีลหรือซื้อน้ำดื่ม, ส่งกองกำลังยึดโซนกลางและบุกฐานศัตรูเมื่อสะสมคนพอ

- [ ] **Step 4: รัน test เพื่อยืนยันว่าผ่านครบ**
  Run: `node "<artifactDir>\scratch\test_bot.js"`
  Expected: `ALL BOT TESTS PASSED` (exit code 0)

---

### Task 5: สร้างหน้าจอ Phaser 3 Isometric RTS, คุมทัพคลาสสิก, ร้านค้า HUD และ Minimap (`index.html`, `css/style.css`, `js/scenes/GameScene.js`)

**Files:**
- Modify: `d:\game\index.html`
- Create: `d:\game\css\style.css`
- Create: `d:\game\js\scenes\GameScene.js`

**Interfaces:**
- Consumes: `window.SchoolClashConfig`, `window.SchoolClashMaps`, `window.SchoolClashLogic`, `window.SchoolClashBot`, ไฟล์ PNG ทั้ง 22 ไฟล์ใน `assets/`
- Produces: เกมแนวนอน `1280×720` ที่เล่นผ่าน `http://127.0.0.1:4173/index.html` ได้ทันที

- [ ] **Step 1: สร้าง `d:\game\css\style.css` และอัปเดต `d:\game\index.html`**
  โหลด Phaser 3.80.1 CDN, ฟอนต์ Kanit, favicon SVG, `config.js`, `maps.js`, `logic.js`, `bot.js`, `GameScene.js` และเปิดปิด contextmenu บน canvas เพื่อให้คลิกขวาในเกมไม่เด้งเมนูเบราว์เซอร์

- [ ] **Step 2: เขียน `d:\game\js\scenes\GameScene.js` ครบทุกองค์ประกอบของ Phase 1**
  - `preload()`: โหลดไฟล์ PNG ทั้ง 22 ไฟล์จาก `assets/`
  - **พื้นสนาม Isometric (`drawCampusGround`):** พื้นหญ้าวิทยาเขต, ถนนลาดยางเชื่อมทั้ง 9 โซนพร้อมเส้นประและทางม้าลาย, ลานคอนกรีตรอบอาคารและวงยึดโซน
  - **วัตถุในโลก (Depth-Sorted by `wx + wy`):** อาคารทั้ง 9 แห่งพร้อมป้ายชื่อและหลอดเลือดฐาน/หลอดยึดโซน, ต้นไม้ประดับ, ตัวละครนักเรียน/หัวโจกพร้อมเงาใต้เท้า, วงแหวนเลือกสีเขียว/ทอง, หลอดเลือดบนหัว, มงกุฎ/ออร่าหัวโจก, และ **Sprite อาวุธ (`weapon_wood` / `weapon_baton`) ซ้อนที่มือพร้อมแอนิเมชันเหวี่ยงฟาดตอนตี** + ตัวเลขดาเมจ/ฮีลเด้ง + ดาวสตัน
  - **กล้องและการควบคุม (Review Focus 5):** กล้องเลื่อนด้วย WASD/ลูกศร/ลากเมาส์กลาง + ซูมลูกกลิ้ง (`0.65×–1.4×`) + แปลงพิกัดจอ `camera.getWorldPoint(px, py)` → `isoToWorld` แม่นยำทุกค่าซูม; คลิก/ลากกรอบเลือกยูนิต, ดับเบิลคลิกเลือกทั้งหมดในจอ, คลิกขวาพื้น = `move`, คลิกขวาศัตรู/ฐาน = `attackUnit`/`attackZone`, `F`+คลิกหรือ `Shift`+คลิกขวา = `attackMove`, คีย์ลัด `A`, `H`, `Q`, `1–6`
  - **HUD แนวนอน (แยกกล้อง UI อิสระ `uiCamera` ไม่ซูมตามแผนที่):**
    - แถบบน: เวลาถอยหลัง, เงิน `💰`, จำนวนคน `👥`, สถานะ 4 โรงเรียน (จำนวนโซน + HP ฐาน)
    - แถบล่างซ้าย: ปุ่ม `[ทั้งหมด]`, `[หัวโจก]`, สวิตช์ `[โหมด: เดิน/ถอย | บุกตี]` สำหรับมือถือ/คลิกเดียว, ปุ่มสกิลหัวโจกพร้อมคูลดาวน์, สรุปตัวที่เลือกและอาวุธที่ถือ
    - แถบล่างกลาง: แถบร้านค้า 6 ช่องพร้อมไอคอน PNG และราคา (`🪵50฿`, `🏏120฿`, `🧥90฿`, `👟70฿`, `🧃40฿`, `👤60฿`)
    - แถบล่างขวา: **Minimap ทรงข้าวหลามตัด Isometric** แสดง 4 โรงเรียน, โซนกลาง, จุดยูนิตทุกตัว, กรอบกล้องปัจจุบัน และคลิก/ลากบน Minimap เพื่อย้ายกล้องได้ทันที
  - **หน้าสรุปผลชนะ/แพ้:** ตารางอันดับ 4 โรงเรียน (โซน, คิล, สถานะ), ปุ่ม **ดูบอทแข่งต่อ** (เมื่อแพ้ก่อนจบ) และปุ่ม **เล่นอีกครั้ง**

- [ ] **Step 3: ทดสอบรันจริงบน Chrome ผ่าน Playwright MCP (End-to-End Verification)**
  - เปิด `http://127.0.0.1:4173/index.html` ขนาด `1280×720`
  - ตรวจสอบ `0 console errors, 0 warnings` และทุกภาพ PNG ใน Texture Manager โหลดสมบูรณ์
  - ทดสอบ **Review Focus 5** (ซูมกล้อง `0.8×` + เลื่อนกล้อง → ลากกรอบเลือกยูนิต → คลิกขวาเดิน → คลิก Minimap ย้ายกล้อง)
  - ทดสอบกดซื้อ **ไม้หน้าสาม** และ **กระบองเหล็ก** + ตรวจว่าอาวุธปรากฏบนตัวละครจริง + กดใช้สกิลหัวโจก + ปล่อยบอทเล่นและปะทะกัน
  - ทดสอบหน้าสรุปผลชนะ/แพ้และปุ่มเล่นอีกครั้ง
  - บันทึกภาพหน้าจอ (`phase1_rts_main.png`, `phase1_rts_combat_weapons.png`, `phase1_rts_win.png`) และเปิดตรวจด้วย `read_file` ทีละภาพเพื่อยืนยันความสวยงามและความถูกต้องทุกจุด

---

## Self-Review Check (Completed)

1. **Spec coverage:** ครอบคลุมครบทุกหัวข้อของ Phase 1 ใน `GAME_DESIGN.md` (ข้อ 0, 4.1–4.7, 5.1–5.2, 6 Phase 1)
2. **Step scan:** ทุกขั้นระบุชื่อไฟล์, ชื่อฟังก์ชัน/อินเทอร์เฟซ, คำสั่งทดสอบ และผลลัพธ์ที่คาดหวังชัดเจน
3. **Type consistency:** ชื่อ global (`SchoolClashConfig`, `SchoolClashMaps`, `SchoolClashLogic`, `SchoolClashBot`), ชื่อคำสั่ง (`move`, `attackMove`, `attackUnit`, `attackZone`, `buyItem`, `useSkill`), ชื่อไฟล์ PNG และชื่อไอเทม (`wood`, `baton`, `jacket`, `shoes`, `drink`, `recruit`) ตรงกันตลอดทั้ง 5 Task
4. **Review Focus:** ครบ 5 จุดเสี่ยงสำคัญ และผูก test เฉพาะเจาะจงลงใน Task 3 และ Task 5 เรียบร้อย
5. **Proportion:** กระชับ ไม่คัดลอกโค้ดยาวลงแผน เน้นการตัดสินใจ, อินเทอร์เฟซ และเกณฑ์ทดสอบ
