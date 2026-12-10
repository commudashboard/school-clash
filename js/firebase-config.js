// ค่าตั้งต้น Firebase Spark (แผนฟรี) สำหรับโหมดเล่นออนไลน์ของ ศึกโรงเรียน (Phase 4–5)
// โปรเจกต์: school-clash-rts-th-8ffda (Realtime Database โซนสิงคโปร์ asia-southeast1 + Anonymous Auth)
// หมายเหตุ: ค่าในไฟล์นี้เป็นตัวระบุ Web App ฝั่งไคลเอนต์ ความปลอดภัยทั้งหมดคุมโดย Firebase Auth + database.rules.json
(function (root) {
  'use strict';

  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBeAY4eBncheevhAf-sklzCbbi_s_sJVnk',
    authDomain: 'school-clash-rts-th-8ffda.firebaseapp.com',
    databaseURL: 'https://school-clash-rts-th-8ffda-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'school-clash-rts-th-8ffda',
    storageBucket: 'school-clash-rts-th-8ffda.firebasestorage.app',
    messagingSenderId: '53849296787',
    appId: '1:53849296787:web:5a2549a1d96d51ad2ae266'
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
