var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
/* BK Murali Quiz 118.1.8 Service Worker - Instant Offline-First App Shell + iOS 12.8 & AdGuard Safe */
const CACHE_NAME = "murali-quiz-v118-1-8";
const CACHE_PREFIX = "murali-quiz-v";
const SHELL_VERSION = "118.1.8";
const APP_SHELL = new URL("./index.html", self.registration.scope).href;
function safeCacheAdd_(cache, url) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            yield cache.add(new Request(url, { cache: "reload" }));
        }
        catch (e) {
            try {
                yield cache.add(url);
            }
            catch (_) { }
        }
    });
}
function isValidHtmlResponse_(response, reqUrl) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!response || !response.ok || response.status !== 200)
            return false;
        const lowerUrl = String(reqUrl || "").toLowerCase();
        if (lowerUrl.includes("adguard") || lowerUrl.includes("userscript") || lowerUrl.endsWith(".js"))
            return false;
        const ct = (response.headers && response.headers.get("content-type")) || "";
        if (!ct.toLowerCase().includes("text/html"))
            return false;
        try {
            const html = yield response.clone().text();
            return html.includes('name="mq-app-shell"') && !/<script[^>]+src=["'][^"']*(?:local\.adguard|adguard\.com|adguard\.org|userscript\.html)/i.test(html);
        }
        catch (e) {
            return false;
        }
    });
}
self.addEventListener("install", event => {
    // Do not force a new Service Worker to take over an exam already in progress.
    event.waitUntil((() => __awaiter(void 0, void 0, void 0, function* () {
        const cache = yield caches.open(CACHE_NAME);
        const shell = yield fetch(new Request(APP_SHELL, { cache: "reload" }));
        if (!(yield isValidHtmlResponse_(shell, APP_SHELL)) || !(yield shell.clone().text()).includes('const APP_VERSION = "' + SHELL_VERSION + '"'))
            throw new Error("Matching app shell unavailable; retry on next update check");
        yield cache.put(APP_SHELL, shell);
        yield safeCacheAdd_(cache, "./manifest.json");
    }))());
});
self.addEventListener("activate", event => {
    event.waitUntil((() => __awaiter(void 0, void 0, void 0, function* () {
        const keys = yield caches.keys();
        yield Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
        // Existing pages keep their original controller until the next navigation.
    }))());
});
self.addEventListener("fetch", event => {
    const req = event.request;
    if (req.method !== "GET")
        return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin)
        return; // never intercept AdGuard/Google/CDN responses
    const appUrl = new URL(APP_SHELL);
    const isPage = url.pathname === appUrl.pathname || url.pathname === new URL("./", appUrl).pathname;
    if (req.mode === "navigate" && !isPage)
        return;
    // Keep the network refresh alive even if the offline shell wins the race.
    const fromNet = isPage ? fetch(req, { cache: "no-store" }).then((response) => __awaiter(void 0, void 0, void 0, function* () {
        if ((yield isValidHtmlResponse_(response, req.url)) && (yield response.clone().text()).includes('const APP_VERSION = "' + SHELL_VERSION + '"')) {
            try { const pageCache = yield caches.open(CACHE_NAME); yield pageCache.put("./index.html", response.clone()); } catch (_) { }
        }
        return response;
    })) : null;
    if (fromNet) event.waitUntil(fromNet.then(() => {}, () => {}));
    event.respondWith((() => __awaiter(void 0, void 0, void 0, function* () {
        const cache = yield caches.open(CACHE_NAME);
        if (isPage) {
            const cached = (yield cache.match("./index.html", { ignoreSearch: true })) || (yield cache.match(req, { ignoreSearch: true }));
            // Prefer the latest HTML. Offline/slow network still uses the app shell.
            if (cached) {
                const outcome = yield Promise.race([
                    fromNet.then(r => ({ ok: true, r }), () => ({ ok: false })),
                    new Promise(resolve => setTimeout(() => resolve({ ok: false }), 2600))
                ]);
                if (outcome.ok && (yield isValidHtmlResponse_(outcome.r, req.url)))
                    return outcome.r;
                fromNet.catch(() => { });
                return cached;
            }
            const response = yield fromNet;
            if (yield isValidHtmlResponse_(response, req.url))
                return response;
            return new Response("BK Murali Quiz: सुरक्षित पेज लोड भएन। इन्टरनेट जाँचेर पुनः खोल्नुहोस्।", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
        const cached = yield cache.match(req);
        try {
            const response = yield fetch(req);
            if (response && response.ok) {
                cache.put(req, response.clone()).catch(() => { });
                return response;
            }
            return cached || response;
        }
        catch (e) {
            if (cached)
                return cached;
            throw e;
        }
    }))());
});
