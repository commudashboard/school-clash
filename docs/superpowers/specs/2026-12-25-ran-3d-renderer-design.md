# RAN Academy: Overdrive — 3D RAN-Style Renderer Upgrade (Approach 1)

> **อนุมัติโดยผู้ใช้:** 2026-12-25 ("เอาแนวทางที่ 1 ... ลุยเลย ร่วมมือทำกับ codex")
> **เป้าหมาย:** เปลี่ยนชั้นแสดงผล (`src/render/`) จาก 2D cutout rig เป็น **Three.js 3D มุมมองเฉียงสูง ~48° แบบ RAN Online** พร้อมโมเดล 3D จริง + แอนิเมชัน 3D แท้ 22 ท่าผ่าน `THREE.AnimationMixer` โดยเก็บ Pure Logic (`src/game/`), Persona 5 HUD + Cut-in (`src/ui/`), และ WebAudio SFX (`src/audio/`) ไว้ 100%

---

## 1. เหตุผลและแนวทางที่เลือก
- **แนวทางที่เลือก (แนวทาง 1 — Three.js 3D + CC0 Quaternius `.glb` Models + 22 Real 3D Animations):**
  - แก้ปัญหาตัวละคร 2D ที่ดูเก๊ๆ กังๆ และปัญหา 3D กล่องแข็งทื่อในอดีต ด้วยการใช้โมเดล 3D Humanoid มีโครงกระดูกจริง 21 ข้อ (`Hips`, `Torso`, `Hand.R`, `UpperLeg.L/R` ฯลฯ) ผสานคลิปรวมแอนิเมชัน 3D จริง (`Idle_Sword`, `Run`, `Sword_Slash`, `Punch_Left`, `Punch_Right`, `Kick_Left`, `Kick_Right`, `Roll`, `HitRecieve`, `Death`) เล่นด้วย `THREE.AnimationMixer` + Crossfade `0.12s`
  - **ไม่เลือกแนวทาง 2 (Godot 4):** เพื่อคงเวิร์กโฟลว์เว็บ `Vite + TS` ที่รันได้ทันทีบน Chrome/มือถือ และเก็บระบบเกม+เทสต์ `10/10` ที่มีอยู่ครบ
  - **รองรับโมเดล Tripo3D / VRoid ภายหลัง:** แยกไฟล์ไว้ใน `public/assets/models/` ชัดเจน

## 2. การแมปโมเดล 3D (CC0 Public Domain — Quaternius)
| บทบาท | โมเดล `.glb` | อาวุธ 3D ติดกระดูก `Hand.R` | สไตล์สี & แอนิเมชันหลัก |
|---|---|---|---|
| **พระเอก (เสือ / Tiger)** | `hero_suit.glb` (`Suit.glb`) | `weapon_katana.glb` (+9 ออร่าสายฟ้า/ทอง) | เสื้อเชิ้ตขาว + เนกไทดำ + กางเกงดำแบบ RAN Online · `Idle_Sword`, `Run`, `Sword_Slash`, `Kick_Right`, `Roll` |
| **นักเรียนสายหมัด (Brawler)** | `enemy_brawler.glb` (`Punk.glb`) | หมัดเรืองแสงม่วง-แดง | `Run`, `Punch_Left`, `Punch_Right`, `Kick_Left`, `HitRecieve` |
| **นักวิ่งความเร็ว (Striker)** | `enemy_striker.glb` (`Casual.glb`) | `weapon_dagger.glb` คู่ (ซ้าย+ขวา) เรืองแสงฟ้า | `Run`, `Sword_Slash`, `Kick_Right`, `Roll` |
| **รุ่นพี่สายทุบ (Bruiser)** | `enemy_bruiser.glb` (`Swat.glb`) | `weapon_club.glb` เรืองแสงส้มทอง | `Run`, `Sword_Slash` (ง้างทุบวงแดง), `HitRecieve` |
| **บอสพี่สิงห์เหล็ก (Boss)** | `enemy_boss.glb` (`Adventurer.glb` 1.35×) | `weapon_greatsword.glb` เรืองแสงเพลิงแดง (+9!) | `Idle_Sword`, `Run`, `Sword_Slash`, `Kick_Right`, ออร่า Phase 2 |
| **Animation Pack (22 ท่า)** | `anims_humanoid.glb` (`cyberpunk/Character.glb`) | — | แชร์ AnimationClip เข้ากระดูกชื่อเดียวกัน 100% |

## 3. ฉาก 3D สไตล์ RAN Online & การแมปพิกัด
- **พิกัดโลก:** แปลงจาก Arena 2D (`0..1280`, `0..720`) เป็นพื้น 3D `X ∈ [-16, +16]`, `Z ∈ [-9, +9]` (1 หน่วย 3D ≈ `40 px` ใน `src/game/logic.ts`) เพื่อไม่ต้องแตะสูตรระยะ/ฟิสิกส์เดิมเลย!
- **กล้อง 3D เฉียงสูง ~48° แบบ RAN Online:** ตามตำแหน่งผู้เล่นอย่างนุ่มนวล (`lerp`) พร้อม Screen Shake และ Raycast เมาส์ลงระนาบพื้น `Y = 0` สำหรับทิศเล็งและฟัน
- **ฉากโรงเรียน 3D:** ถนนแอสฟัลต์มีเส้นถนน + ทางม้าลายขาว, ลานกระเบื้องอิฐหน้าสถาบัน (ตรงกับภาพอ้างอิง RAN Online!), เสาไฟถนน PointLight + เงาตกกระทบจริง (`PCFSoftShadowMap`), ซุ้มประตูโรงเรียน `⚡ RAN ACADEMY`, และโหมดดาดฟ้าพระจันทร์สีเลือดสำหรับด่านบอส
- **3D VFX:** เส้นฟันดาบโค้ง 3D Additive, สายฟ้าลูกโซ่ 3D, คลื่นดาบไฟ 3D, วงเตือนสีแดง/เส้นพุ่ง/คลื่นวงแหวน 3D บนพื้น, กลีบซากุระ 3D, และตัวเลขดาเมจเด้งชัด
