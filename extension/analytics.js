// Analytics transport for the CHROME EXTENSION: GA4 Measurement Protocol, same "Chinese Checkers" property as the
// website (569267137, stream 16531358923). tools/build-extension.sh packages this file as analytics.js in place of
// the website's gtag.js loader: Manifest V3 forbids remote code, so gtag.js can't run here. main.js is unchanged:
// it calls gtag('event', ...) and tags every event platform: 'extension'. See docs/ANALYTICS.md.
//
// Unlike gtag.js, the Measurement Protocol collects nothing by itself. This file sends a page_view on open and
// adds session_id / engagement_time_msec so GA can count sessions and active users.
// ?analytics=debug: log each event and mark it debug_mode (shows in GA DebugView). ?analytics=dry: log, don't send.
(function () {
  var MEASUREMENT_ID = 'G-MLQM8J8CDP';
  var API_SECRET = 'XupLx_dKQbG3YrTsSk53Bw';   // nickname "Chrome extension". GA Admin > Data streams > Chinese Checkers Web > Measurement Protocol API secrets
  var ENDPOINT = 'https://www.google-analytics.com/mp/collect?measurement_id=' + MEASUREMENT_ID + '&api_secret=' + API_SECRET;
  var SESSION_IDLE_MS = 30 * 60 * 1000;   // GA's default session timeout
  var mode = new URLSearchParams(location.search).get('analytics');
  var DEBUG = mode === 'debug' || mode === 'dry', DRY = mode === 'dry';

  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function save(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }

  // Anonymous per-install id, same shape as gtag's (random.timestamp). Stays on the device.
  function clientId() {
    var id = load('cc-cid');
    if (!id) {
      id = Math.floor(Math.random() * 2147483647) + '.' + Math.floor(Date.now() / 1000);
      save('cc-cid', id);
    }
    return id;
  }

  // A new session after 30 minutes without events, like gtag.
  function sessionId() {
    var now = Date.now(), s = null;
    try { s = JSON.parse(load('cc-session') || 'null'); } catch (e) {}
    if (!s || now - s.last > SESSION_IDLE_MS) s = { id: Math.floor(now / 1000) };
    s.last = now;
    save('cc-session', JSON.stringify(s));
    return String(s.id);
  }

  // Foreground time since the previous event (GA needs engagement_time_msec >= 1 to count an active user).
  var visibleSince = document.visibilityState === 'visible' ? Date.now() : 0, engagedMs = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') visibleSince = Date.now();
    else if (visibleSince) { engagedMs += Date.now() - visibleSince; visibleSince = 0; }
  });
  function takeEngagement() {
    var ms = engagedMs + (visibleSince ? Date.now() - visibleSince : 0);
    engagedMs = 0;
    if (visibleSince) visibleSince = Date.now();
    return Math.max(1, Math.min(ms, SESSION_IDLE_MS));
  }

  function send(name, params) {
    var p = Object.assign({}, params, {
      platform: 'extension',   // this file only ships in the extension build
      session_id: sessionId(),
      engagement_time_msec: takeEngagement(),
      page_location: location.origin + location.pathname,
      page_title: document.title,
      language: navigator.language,
      screen_resolution: screen.width + 'x' + screen.height,
    });
    delete p.transport_type;   // gtag-only option; the Measurement Protocol always posts in the background
    if (DEBUG) { p.debug_mode = 1; console.log('[analytics:mp]', name, p, window.CC_PLAYER_ID); }
    if (DRY) return;
    var body = { client_id: clientId(), events: [{ name: name, params: p }] };
    // player.js: same anonymous player ID as the website build, as the user property player_id
    if (window.CC_PLAYER_ID) body.user_properties = { player_id: { value: window.CC_PLAYER_ID } };
    body = JSON.stringify(body);
    try {
      // sendBeacon needs no host permission and survives the tab closing (game_abandoned on pagehide)
      if (!(navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, body))) {
        fetch(ENDPOINT, { method: 'POST', body: body, mode: 'no-cors', keepalive: true }).catch(function () {});
      }
    } catch (e) { /* analytics must never break the game */ }
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = function (cmd, name, params) {
    window.dataLayer.push(arguments);
    if (cmd === 'event') send(name, params || {});
  };

  send('page_view', { game_name: 'Chinese Checkers' });
})();
