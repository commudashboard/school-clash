// ค่าตั้งต้น Firebase Spark (ฟรี ไม่ต้องผูกบัตรเครดิต) สำหรับโหมดเล่นออนไลน์ของ ศึกโรงเรียน (Phase 4–5)
// วิธีตั้งค่าภายใน 3 นาที:
// 1. เข้า https://console.firebase.google.com/ -> Create Project (เลือกแผน Spark ฟรี)
// 2. เปิด Authentication -> Sign-in method -> Anonymous -> Enable
// 3. เปิด Realtime Database -> Create Database -> กด Rules แล้ววางเนื้อหาจากไฟล์ database.rules.json
// 4. ไปที่ Project Settings -> Your apps -> Web (</>) -> คัดลอกค่ามาแทนที่ด้านล่าง
(function (root) {
  'use strict';

  const FIREBASE_CONFIG = {
    apiKey: '',
    authDomain: '',
    databaseURL: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  };

  // ตรวจสอบว่าผู้ใช้กรอกค่า Firebase ครบพร้อมออนไลน์จริงหรือยัง
  function isConfigured(cfg) {
    const target = cfg || FIREBASE_CONFIG;
    return Boolean(
      target &&
      typeof target.apiKey === 'string' && target.apiKey.trim().length > 8 &&
      typeof target.databaseURL === 'string' && /^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)\/?$/i.test(target.databaseURL.trim()) &&
      typeof target.projectId === 'string' && target.projectId.trim().length > 2
    );
  }

  const api = {
    FIREBASE_CONFIG: FIREBASE_CONFIG,
    isConfigured: isConfigured
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SchoolClashFirebaseConfig = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
