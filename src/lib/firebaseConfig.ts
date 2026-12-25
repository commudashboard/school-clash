// ค่าตั้งต้น Firebase Spark (สิงคโปร์ asia-southeast1) ที่เก็บต่อจากโปรเจกต์เดิม
// ใช้สำหรับ Hosting และเตรียมรองรับ Cloud Save ใน M3
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export const FIREBASE_CONFIG: Readonly<FirebaseWebConfig> = Object.freeze({
  apiKey: 'AIzaSyBeAY4eBncheevhAf-sklzCbbi_s_sJVnk',
  authDomain: 'school-clash-rts-th-8ffda.firebaseapp.com',
  databaseURL: 'https://school-clash-rts-th-8ffda-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'school-clash-rts-th-8ffda',
  storageBucket: 'school-clash-rts-th-8ffda.firebasestorage.app',
  messagingSenderId: '53849296787',
  appId: '1:53849296787:web:5a2549a1d96d51ad2ae266'
});

export function isFirebaseConfigured(cfg: FirebaseWebConfig = FIREBASE_CONFIG): boolean {
  return Boolean(
    cfg &&
    cfg.apiKey.trim().length > 8 &&
    /^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)\/?$/i.test(cfg.databaseURL.trim()) &&
    cfg.projectId.trim().length > 2
  );
}
