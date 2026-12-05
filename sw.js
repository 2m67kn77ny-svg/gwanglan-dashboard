/* 광랜 대시보드 — PWA 서비스 워커
 * 캐시를 쓰지 않는다(실시간 IOMS 데이터를 항상 네트워크에서 그대로 받아온다).
 * 홈 화면 설치(설치 가능 조건)와 앱 창 표시만을 위한 최소 워커.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* no-op: 네트워크 요청을 가로채지 않는다 */ });
