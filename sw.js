// Service Worker สำหรับ PWA เกม ศึกโรงเรียน (School Clash + 3D Action RPG)
// ใช้ Network-First สำหรับโค้ดเกม และ Cache-First สำหรับไฟล์ภาพ PNG ภายในโปรเจกต์
const CACHE_NAME = 'school-clash-v3-cloud-1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './rpg.html',
  './manifest.json',
  './css/style.css',
  './css/rpg.css',
  './js/config.js',
  './js/maps.js',
  './js/logic.js',
  './js/bot.js',
  './js/sfx.js',
  './js/firebase-config.js',
  './js/net.js',
  './js/scenes/BootScene.js',
  './js/scenes/MenuScene.js',
  './js/scenes/SelectScene.js',
  './js/scenes/LobbyScene.js',
  './js/scenes/GameScene.js',
  './js/scenes/ResultScene.js',
  './js/rpg/rpg-config.js',
  './js/rpg/rpg-maps.js',
  './js/rpg/rpg-logic.js',
  './js/rpg/rpg-save.js',
  './js/rpg/rpg-cloud.js',
  './js/rpg/rpg-renderer.js',
  './js/rpg/rpg-hud.js',
  './js/rpg/rpg-main.js',
  './assets/icons/pwa_192.png',
  './assets/icons/pwa_512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE_URLS).catch(function () {
        return undefined;
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return undefined;
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // ไม่แคชคำขอภายนอก (Firebase / Google APIs / CDN อื่น) เพื่อป้องกันปัญหาซิงก์ออนไลน์
  if (url.origin !== self.location.origin) {
    return;
  }

  // ภาพ PNG ใช้ Cache-First + อัปเดตเบื้องหลัง
  if (url.pathname.endsWith('.png')) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (resp) {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
          }
          return resp;
        });
      })
    );
    return;
  }

  // โค้ดเกมและ HTML ใช้ Network-First แล้วค่อยถอยลงแคชเมื่อไม่มีเน็ต
  event.respondWith(
    fetch(req).then(function (resp) {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
      }
      return resp;
    }).catch(function () {
      return caches.match(req);
    })
  );
});
