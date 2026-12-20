/* BK Murali Quiz 120.3.0 — AdGuard-safe, instant offline shell, reliable PWA install, zero-touch update. */
const CACHE_NAME = "murali-quiz-v120-3-0";
const CACHE_PREFIX = "murali-quiz-v";
const SHELL_VERSION = "120.3.0";
const APP_SHELL = new URL('./index.html', self.registration.scope).href;
const MANIFEST = new URL('./manifest.json', self.registration.scope).href;
const ICON_192 = new URL('./icon-192.png', self.registration.scope).href;
const ICON_512 = new URL('./icon-512.png', self.registration.scope).href;
const ROOT = new URL('./', self.registration.scope).pathname;

function validVersion(v) {
    return /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(String(v || ''));
}
function compareVersions(a, b) {
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < 3; i++) {
        var n = Number(x[i]) - Number(y[i]);
        if (n) return n > 0 ? 1 : -1;
    }
    return 0;
}
function cacheName(v) { return CACHE_PREFIX + v.replace(/\./g, '-'); }
function cacheVersion(k) {
    var v = k.slice(CACHE_PREFIX.length).replace(/-/g, '.');
    return k.indexOf(CACHE_PREFIX) === 0 && validVersion(v) ? v : null;
}
function freshUrl(url) {
    var u = new URL(url);
    u.searchParams.set('mq_net', Date.now() + '-' + Math.random().toString(36).slice(2));
    return u.href;
}
function fetchWithTimeout(url, timeoutMs, bustCache) {
    var options = { cache: bustCache ? 'no-store' : 'default', credentials: 'same-origin' };
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    if (controller) options.signal = controller.signal;
    var timer;
    var target = bustCache ? freshUrl(url) : url;
    var network = fetch(target, options);
    return Promise.race([
        network,
        new Promise(function(_, reject) {
            timer = setTimeout(function() {
                if (controller) controller.abort();
                reject(new Error('Network timeout'));
            }, timeoutMs || 15000);
        })
    ]).then(function(r) { clearTimeout(timer); return r; }, function(e) { clearTimeout(timer); throw e; });
}
function isValidHtmlShell(r) {
    if (!r || !r.ok || r.status !== 200) return Promise.resolve(null);
    var ct = r.headers.get('content-type') || '';
    if (ct && !/text\/html/i.test(ct)) return Promise.resolve(null);
    return r.clone().text().then(function(t) {
        // Never reject AdGuard/Private DNS/Ad-blocker injected scripts; only confirm this is our app shell.
        if (t.indexOf('name="mq-app-shell"') < 0 && t.indexOf('APP_VERSION') < 0) return null;
        var m = /\bconst APP_VERSION\s*=\s*["']([^"']+)["']/.exec(t);
        return (m && validVersion(m[1])) ? m[1] : SHELL_VERSION;
    }).catch(function() { return null; });
}
function storeShell(r, v) {
    var targetCache = validVersion(v) ? cacheName(v) : CACHE_NAME;
    return caches.open(targetCache).then(function(c) {
        return c.put(APP_SHELL, r.clone());
    }).catch(function() {});
}
function readLatestShell() {
    return caches.keys().then(function(keys) {
        var versions = keys.filter(function(k) { return cacheVersion(k) !== null; })
            .sort(function(a, b) { return compareVersions(cacheVersion(b), cacheVersion(a)); });
        function next(i) {
            if (i >= versions.length) return Promise.resolve(null);
            return caches.open(versions[i]).then(function(c) {
                return c.match(APP_SHELL, { ignoreSearch: true }).then(function(r) {
                    if (r) return r;
                    return c.match(new URL('./', self.registration.scope).href, { ignoreSearch: true });
                });
            }).then(function(r) {
                if (!r) return next(i + 1);
                return isValidHtmlShell(r).then(function(v) {
                    return v ? { r: r, v: v } : next(i + 1);
                });
            }).catch(function() { return next(i + 1); });
        }
        return next(0);
    }).catch(function() { return null; });
}
function networkShell(timeoutMs) {
    return fetchWithTimeout(APP_SHELL, timeoutMs || 15000, true).then(function(r) {
        return isValidHtmlShell(r).then(function(v) {
            if (!v) throw new Error('Invalid app shell');
            return storeShell(r, v).then(function() { return { r: r, v: v }; });
        });
    });
}
function offlineFallbackPage() {
    var html = '<!DOCTYPE html><html lang="ne"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BK Murali Quiz</title>' +
        '<style>body{font-family:system-ui,sans-serif;background:#fffdf8;color:#1e293b;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center}' +
        '.box{max-width:360px;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:24px;box-shadow:0 8px 24px rgba(0,0,0,.06)}' +
        'h2{margin:0 0 10px;color:#0284c7}p{margin:0 0 18px;line-height:1.6;font-size:15px}' +
        'button{background:#0284c7;color:#fff;border:none;border-radius:999px;padding:10px 22px;font-size:15px;font-weight:700;cursor:pointer}</style></head>' +
        '<body><div class="box"><h2>BK Murali Quiz</h2><p>पहिलो पटक एप लोड हुन इन्टरनेट आवश्यक छ। इन्टरनेट अन गरेर पुनः खोल्नुहोस्, त्यसपछि अफलाइनमा पनि सजिलै चल्नेछ।</p>' +
        '<button onclick="location.reload()">↻ पुनः प्रयास गर्नुहोस्</button></div></body></html>';
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('install', function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function(c) {
            var shellTask = fetchWithTimeout(APP_SHELL, 20000, true).catch(function() {
                return fetchWithTimeout(APP_SHELL, 15000, false);
            }).then(function(r) {
                if (r && r.ok) return c.put(APP_SHELL, r.clone());
            }).catch(function() {});

            var manifestTask = fetchWithTimeout(MANIFEST, 12000, true).catch(function() {
                return fetchWithTimeout(MANIFEST, 10000, false);
            }).then(function(r) {
                if (r && r.ok) return c.put(MANIFEST, r.clone());
            }).catch(function() {});

            var iconTasks = [ICON_192, ICON_512].map(function(u) {
                return fetchWithTimeout(u, 10000, false).then(function(r) {
                    if (r && r.ok) return c.put(u, r.clone());
                }).catch(function() {});
            });

            return Promise.all([shellTask, manifestTask].concat(iconTasks));
        }).then(function() {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function(event) {
    event.waitUntil(
        caches.keys().then(function(keys) {
            var older = keys.filter(function(k) {
                var v = cacheVersion(k);
                return v && compareVersions(v, SHELL_VERSION) < 0;
            }).sort(function(a, b) { return compareVersions(cacheVersion(b), cacheVersion(a)); });
            return Promise.all(older.slice(2).map(function(k) { return caches.delete(k); }));
        }).catch(function() {}).then(function() {
            return self.clients && typeof self.clients.claim === 'function' ? self.clients.claim() : undefined;
        }).catch(function() {})
    );
});

self.addEventListener('fetch', function(event) {
    var req = event.request;
    if (req.method !== 'GET') return;
    var u = new URL(req.url);
    if (u.origin !== self.location.origin) return;

    var isPage = u.pathname === new URL(APP_SHELL).pathname || u.pathname === ROOT || req.mode === 'navigate';
    var isManifest = u.pathname === new URL(MANIFEST).pathname;

    // Lightweight version probe for manifest.json always tries fresh network.
    if (u.searchParams.has('mq_update_probe') && isManifest) {
        event.respondWith(
            fetchWithTimeout(MANIFEST, 10000, true).catch(function() {
                return caches.open(CACHE_NAME).then(function(c) { return c.match(MANIFEST); }).then(function(r) {
                    return r || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
                });
            })
        );
        return;
    }

    if (isPage) {
        var launch = u.searchParams.get('mq_launch_version');
        var cachePromise = readLatestShell();
        if (validVersion(launch)) {
            event.respondWith(cachePromise.then(function(c) {
                if (c && compareVersions(c.v, launch) >= 0) return c.r;
                return networkShell(12000).then(function(n) { return n.r; }).catch(function() {
                    return c ? c.r : offlineFallbackPage();
                });
            }));
            return;
        }

        // Fast-launch strategy: if we have a cached shell, wait at most 1.8s for fresh network;
        // otherwise return cached shell immediately and finish updating cache in the background.
        var netPromise = networkShell(15000).catch(function() { return null; });
        event.waitUntil(netPromise.then(function() {}));
        event.respondWith(cachePromise.then(function(c) {
            if (!c) {
                return netPromise.then(function(n) { return n ? n.r : offlineFallbackPage(); });
            }
            var timer;
            return Promise.race([
                netPromise,
                new Promise(function(resolve) { timer = setTimeout(function() { resolve(null); }, 1800); })
            ]).then(function(n) {
                clearTimeout(timer);
                if (n && compareVersions(n.v, c.v) >= 0) return n.r;
                return c.r;
            });
        }));
        return;
    }

    if (isManifest) {
        event.respondWith(
            fetchWithTimeout(MANIFEST, 8000, false).then(function(r) {
                if (r && r.ok) {
                    caches.open(CACHE_NAME).then(function(c) { c.put(MANIFEST, r.clone()); }).catch(function() {});
                    return r;
                }
                throw new Error('manifest unavailable');
            }).catch(function() {
                return caches.open(CACHE_NAME).then(function(c) { return c.match(MANIFEST); }).then(function(r) {
                    return r || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
                });
            })
        );
        return;
    }

    // Same-origin static assets (icons, etc.): cache-first with background refresh
    event.respondWith(
        caches.open(CACHE_NAME).then(function(c) {
            return c.match(req, { ignoreSearch: true }).then(function(cached) {
                var net = fetch(req).then(function(r) {
                    if (r && r.ok) c.put(req, r.clone()).catch(function() {});
                    return r;
                }).catch(function() { return cached; });
                return cached || net;
            });
        })
    );
});
