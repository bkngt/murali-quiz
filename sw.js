/* BK Murali Quiz 120.2.0 — online-first verified shell, fast claim, offline-safe data. */
const CACHE_NAME = "murali-quiz-v120-2-0";
const CACHE_PREFIX = "murali-quiz-v";
const SHELL_VERSION = "120.2.0";
const APP_SHELL = new URL('./index.html', self.registration.scope).href;
const MANIFEST = new URL('./manifest.json', self.registration.scope).href;
const ROOT = new URL('./', self.registration.scope).pathname;
function validVersion(v) { return /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(String(v || '')); }
function compareVersions(a,b) { var x=String(a).split('.'),y=String(b).split('.'); for(var i=0;i<3;i++){var n=Number(x[i])-Number(y[i]);if(n)return n>0?1:-1;}return 0; }
function cacheName(v){return CACHE_PREFIX+v.replace(/\./g,'-');}
function cacheVersion(k){var v=k.slice(CACHE_PREFIX.length).replace(/-/g,'.');return k.indexOf(CACHE_PREFIX)===0&&validVersion(v)?v:null;}
function freshUrl(url){var u=new URL(url);u.searchParams.set('mq_net',Date.now()+'-'+Math.random().toString(36).slice(2));return u.href;}
function onlineFetch(url){
    var options={cache:'no-store',credentials:'same-origin'};
    var controller=typeof AbortController==='function'?new AbortController():null;
    if(controller)options.signal=controller.signal;
    var timer;var network=fetch(freshUrl(url),options);
    return Promise.race([network,new Promise(function(_,reject){timer=setTimeout(function(){if(controller)controller.abort();reject(new Error('Network timeout'));},12000);})]).then(function(r){clearTimeout(timer);return r;},function(e){clearTimeout(timer);throw e;});
}
function shellVersion(r){
    if(!r||!r.ok||r.status!==200||!(/text\/html/i.test(r.headers.get('content-type')||'')))return Promise.resolve(null);
    return r.clone().text().then(function(t){
        if(t.indexOf('name="mq-app-shell"')<0||/<script[^>]+src=["'][^"']*(?:local\.adguard|adguard\.com|adguard\.org|userscript\.html)/i.test(t))return null;
        var m=/\bconst APP_VERSION\s*=\s*["']([^"']+)["']/.exec(t);return m&&validVersion(m[1])?m[1]:null;
    }).catch(function(){return null;});
}
function manifestVersion(r){return r&&r.ok?r.clone().json().then(function(m){return validVersion(m.version)?m.version:null;}).catch(function(){return null;}):Promise.resolve(null);}
function storeShell(r,v){return caches.open(cacheName(v)).then(function(c){return c.put(APP_SHELL,r.clone());}).catch(function(){});}
function readLatestShell(){
    return caches.keys().then(function(keys){
        var versions=keys.filter(function(k){return cacheVersion(k)!==null;}).sort(function(a,b){return compareVersions(cacheVersion(b),cacheVersion(a));});
        function next(i){if(i>=versions.length)return Promise.resolve(null);return caches.open(versions[i]).then(function(c){return c.match(APP_SHELL,{ignoreSearch:true});}).then(function(r){return shellVersion(r).then(function(v){return v&&v===cacheVersion(versions[i])?{r:r,v:v}:next(i+1);});});}
        return next(0);
    }).catch(function(){return null;});
}
function networkShell(){return onlineFetch(APP_SHELL).then(function(r){return shellVersion(r).then(function(v){if(!v)throw new Error('Invalid app shell');return storeShell(r,v).then(function(){return {r:r,v:v};});});});}
function unavailable(){return new Response('BK Murali Quiz: सुरक्षित पेज लोड भएन। इन्टरनेट जाँचेर पुनः खोल्नुहोस्।',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}
self.addEventListener('install',function(event){
    event.waitUntil(Promise.all([onlineFetch(APP_SHELL),onlineFetch(MANIFEST)]).then(function(rs){
        return Promise.all([shellVersion(rs[0]),manifestVersion(rs[1])]).then(function(vs){
            if(vs[0]!==SHELL_VERSION||vs[1]!==SHELL_VERSION)throw new Error('Deployment not yet coherent');
            return caches.open(CACHE_NAME).then(function(c){return Promise.all([c.put(APP_SHELL,rs[0]),c.put(MANIFEST,rs[1])]);});
        });
    }).then(function(){
        // Safe takeover of fetch routing only. Never reload or message an existing page.
        // Existing exam/Chart/AI requests are in memory or cross-origin and remain untouched.
        return self.skipWaiting();
    }));
});
self.addEventListener('activate',function(event){
    // Retain two earlier complete shells and all newer shells; claim clients so version checks
    // immediately use the newly activated worker (page script still obeys all 11 exam/chart safety guards).
    event.waitUntil(caches.keys().then(function(keys){
        var older=keys.filter(function(k){var v=cacheVersion(k);return v&&compareVersions(v,SHELL_VERSION)<0;}).sort(function(a,b){return compareVersions(cacheVersion(b),cacheVersion(a));});
        return Promise.all(older.slice(2).map(function(k){return caches.delete(k);}));
    }).catch(function(){}).then(function(){
        return self.clients && typeof self.clients.claim==='function' ? self.clients.claim() : undefined;
    }).catch(function(){}));
});
self.addEventListener('fetch',function(event){
    var req=event.request;if(req.method!=='GET')return;
    var u=new URL(req.url);if(u.origin!==self.location.origin)return;
    var isPage=u.pathname===new URL(APP_SHELL).pathname||u.pathname===ROOT;
    var isManifest=u.pathname===new URL(MANIFEST).pathname;
    // Version probes must never silently return cached metadata or a stale HTML shell.
    if(u.searchParams.has('mq_update_probe')&&(isPage||isManifest)){
        event.respondWith(isPage?networkShell().then(function(x){return x.r;}).catch(unavailable):onlineFetch(MANIFEST).catch(unavailable));return;
    }
    if(req.mode==='navigate'&&!isPage)return;
    if(isPage){
        var launch=u.searchParams.get('mq_launch_version');
        var cache=readLatestShell();
        // A verified handoff may use the exact already-downloaded new shell immediately.
        // Ordinary starts always attempt the network, even if a cache exists.
        if(validVersion(launch)){
            event.respondWith(cache.then(function(c){if(c&&compareVersions(c.v,launch)>=0)return c.r;return pageFromNetwork(c); }));return;
        }
        var net=networkShell().catch(function(){return null;});
        event.waitUntil(net.then(function(){}));
        event.respondWith(cache.then(function(c){return choosePage(c,net);}));return;
    }
    if(isManifest){
        event.respondWith(onlineFetch(MANIFEST).then(function(r){if(!r.ok)throw Error('manifest unavailable');return r;}).catch(function(){return caches.open(CACHE_NAME).then(function(c){return c.match(MANIFEST);}).then(function(r){return r||unavailable();});}));return;
    }
    // Other same-origin assets retain ordinary network/fallback behaviour; no external API interception.
    event.respondWith(caches.open(CACHE_NAME).then(function(c){return fetch(req).then(function(r){if(r&&r.ok){c.put(req,r.clone()).catch(function(){});return r;}return c.match(req).then(function(old){return old||r;});}).catch(function(e){return c.match(req).then(function(old){if(old)return old;throw e;});});}));
    function pageFromNetwork(c){return choosePage(c,networkShell().catch(function(){return null;}));}
    function choosePage(c,net){
        // Allow up to 4.5s for fresh network shell on launch before falling back to saved shell; network fetch stays alive.
        var timer;var outcome=c?Promise.race([net,new Promise(function(resolve){timer=setTimeout(function(){resolve(null);},4500);})]):net;
        return outcome.then(function(n){clearTimeout(timer);if(n&&(!c||compareVersions(n.v,c.v)>=0))return n.r;if(c)return c.r;return unavailable();});
    }
});
