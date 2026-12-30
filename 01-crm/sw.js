var CACHE_NAME = 'crm-v20261230zone1';
var URLS_TO_CACHE = [
  './image-591.js?v=20261230zone1',
  './image-591.css?v=20261230zone1',
  './crm-data.js?v=20261230maint1',
  './crm-period.js?v=20261230maint1',
  './crm-privacy.js?v=20261230maint1',
  './crm-compat.js?v=20261230compat1',
  './crm-access.js?v=20261230access1',
  './buyer-import-worker.js?v=20261226net1',
  './inventory-feed-scope.js?v=20261203scope1',
  './customer-storage-worker.js',
  './performance-filter.js?v=20261128perf5',
  './buyer-cost.html',
  './buyer-cost.css?v=20261122split',
  './buyer-cost.js?v=20261122split',
  './editing-idle.js?v=20261203smooth1',
  './vendor/lz-string-1.5.0.min.js',
  './customer-storage.js?v=20261230data1',
  './buyer-helper-update.js?v=20261221guard',
  './buyer-helper-update.css?v=20261118tabs401',
  './reminder-engine.js?v=20261008prefs307',
  './schedule-reminders.js?v=20261230safe1',
  './schedule-reminders.css?v=20261008prefs307',
  './dashboard-actions.js?v=20261007actions286',
  './dashboard-actions.css?v=20261118tabs401',
  './common-tools.js?v=20261121buyer-icon',
  './common-tools.css?v=20261007instant283',
  './daily-search-notice.js?v=20261230flow1',
  './daily-search-notice.css?v=20261229report1',
  './template-archive.js?v=20261007drag289',
  './template-archive.css?v=20261007drag289',
  './bulk-search.js?v=20261223diag1',
  './bulk-search.css?v=20261204stages1',
  './daily-search-report.js?v=20261230compat1',
  './daily-search-report.css?v=20261118tabs401',
  './',
  './index.html','./customer-search.js?v=20261230data1',
  './seller-layout.js?v=20261118tabs401',
  './inventory-market.css?v=20261222insights1',
  './inventory-market-engine.js?v=20261220history',
  './inventory-market.js?v=20261230speed1',
  './buyer-match.css?v=20261223drop1',
  './buyer-match-engine.js?v=20261220history',
  './buyer-demands.js?v=20261230maint1',
  './buyer-results.js?v=20261226net1',
  './buyer-grouping.js?v=20261222insights1',
  './buyer-schedule.js?v=20261230flow1',
  './buyer-match.js?v=20261230compat1',
  './ui-foundation.css?v=20261005audit210',
  './responsive-layout.css?v=20261202income1',
  './detail-properties.js?v=20261230maint1',
  './edit-layout.js?v=20261230maint1',
  './deal-metrics.js?v=20261230data1',
  './property-purpose.js?v=20261128deal4',
  './schedule-property.js?v=20261230data1',
  './sync-notice.js?v=20261005audit210',
  './image-storage.js?v=20260928sync1',
  './image-redaction.js?v=20260928sync1',
  './image-studio.js?v=20261230text1',
  './image-layouts.js?v=20260928sync1',
  './brand-banner.js?v=20260928sync1',
  './portrait-matting.js?v=20260928sync1',
  './image-ai.js?v=20261005audit210',
  './image-ai-editor.js?v=20261005audit210',
  './image-ai-licenses.txt',
  './image-enhance.js?v=20261005audit210',
  './image-composer.js?v=20261230zone1',
  './image-composer.css?v=20261230text1',
  './area-editor.js?v=20261118tabs401',
  './area-editor.css?v=20261005audit210',
  './transcript-parser.js?v=20260917audit1',
  './transcript-import.js?v=20261221land3',
  './transcript-import.css?v=20261221land2'
];

self.addEventListener('install', function(e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(URLS_TO_CACHE);
    }).catch(function(error) { console.warn('離線快取未完成；仍可連線使用新版', error); })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async function(current) {
      var complete = (await Promise.all(URLS_TO_CACHE.map(function(url) { return current.match(url); }))).every(Boolean);
      if (!complete) return;
      return caches.keys().then(function(names) {
      return Promise.all(
        names.filter(function(n) { return /^crm-v/.test(n) && n !== CACHE_NAME; })
             .map(function(n) { return caches.delete(n); })
      );
      });
    }).then(function() {
      return caches.open('crm-model-photo-ai-v1').then(function(cache) {
        return cache.keys().then(function(keys) {
          return Promise.all(keys.filter(function(key) { return new URL(key.url).pathname.endsWith('/realesrgan-x4.onnx'); }).map(function(key) { return cache.delete(key); }));
        });
      });
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function(e) {
  // Google Apps Script 請求不走快取
  if (e.request.url.includes('script.google.com') || e.request.url.includes('drive.google.com')) {
    return;
  }
  // 只快取 GET 且同源的請求
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (!/^https?:$/.test(url.protocol) || url.origin !== self.location.origin) return;
  // Large feeds, downloads and cache-busting responses must not fill app storage.
  if (!e.request.mode.includes('navigate') && !/\.(?:js|css|html|png|svg|ico|woff2?)$/.test(url.pathname)) return;
  if (url.pathname.includes('/downloads/') || url.pathname.includes('/data/')) return;
  e.respondWith(
    fetch(e.request).then(function(resp) {
      // 只快取 2xx 且非 opaque 的回應
      if (resp && resp.ok && resp.type === 'basic') {
        var clone = resp.clone();
        e.waitUntil(caches.open(CACHE_NAME).then(function(cache) { return cache.put(e.request, clone); }).catch(function(error) { console.warn('離線快取未寫入', error); }));
      }
      return resp;
    }).catch(function() {
      // 離線時用快取，找不到就回 503
      return caches.match(e.request).then(function(cached) {
        return cached || new Response('離線且無快取', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
