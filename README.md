# ⚡ RAN Academy: Overdrive

**Anime Night-Campus 2.5D Action Deckbuilder Roguelike** (*Hades × Slay the Spire × Persona 5 Cut-in*)

## จุดเด่นของเกม
- **Real-Time Action Combat (Hades Feel):** เดิน 8 ทิศ, Dash พุ่งหลบพร้อมภาพติดตา Afterimage + อมตะ `i-frame 0.22s`, ฟันคอมโบ 3 จังหวะพร้อม Hitstop, Screen Shake และเส้นฟันดาบ WebGL Additive
- **Live 4-Card Skill Hand (Slay the Spire):** ร่ายการ์ดสกิลสดในมือด้วยปุ่ม `1–4` หรือคลิก (ฟ้าผ่าลูกโซ่, พายุฟันกวาด, พุ่งแทงทะลุ, โล่สะท้อน, ใบมีดเพลิง, เร่งเครื่องคลั่ง และการ์ด Rare ดราฟต์อีก 4 แบบ)
- **Persona 5 Overdrive Cut-in:** เมื่อเกจ Overdrive เต็ม `100%` กด `Q` เพื่อหยุดเวลา 0.7 วิ ขึ้นฉาก Cut-in เต็มจอก่อนระเบิดสายฟ้ากวาดทั้งลาน!
- **Campus Run 5 โหนด & บอสหัวโจกดาดฟ้า:** เคลียร์เวฟ → เลือกการ์ดใหม่ 1 ใน 3 ใบ → เลือกเส้นทางบนแผนที่โรงเรียน (โรงอาหาร / ห้องพยาบาล / โถงกลาง / ร้านสหกรณ์อัปเกรด `+40%` / สนามฟุตบอล Elite / ดาดฟ้าบอส **พี่สิงห์เหล็ก 2 เฟส!**)

## วิธีรันและทดสอบ
```powershell
npm install
npm run dev       # เปิดเล่นระหว่างพัฒนาที่ http://127.0.0.1:5173
npm test          # รัน Unit Test (Vitest Pure Deterministic Logic)
npm run typecheck # ตรวจชนิดข้อมูล TypeScript
npm run build     # บิลด์โปรดักชันลง dist/
npm run preview   # ทดสอบเวอร์ชันบิลด์ที่ http://127.0.0.1:4173
```

## การควบคุม
- `WASD` / ปุ่มลูกศร: เดิน 8 ทิศ
- `คลิกซ้าย` หรือ `J`: คอมโบฟัน 3 จังหวะตามทิศเมาส์
- `Space` / `Shift` / `คลิกขวา`: Dash พุ่งหลบ (อมตะชั่วครู่ + ข้ามวงคลื่นบอสได้)
- `1`–`4` หรือคลิกที่การ์ด: ร่ายการ์ดสกิลสดในมือ
- `Q` / `E` หรือคลิกปุ่มทอง: ปลดปล่อย **Overdrive Cut-in Ultimate** เมื่อเกจเต็ม 100%
