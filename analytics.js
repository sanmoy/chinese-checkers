// Analytics transport for the WEBSITE: Google Analytics 4 via gtag.js ("Chinese Checkers" property 569267137,
// stream 16531358923). Only nascentsoftware.com sends data; elsewhere gtag() just fills window.dataLayer.
// The Chrome extension build replaces this file with extension/analytics.js (Measurement Protocol), because
// Manifest V3 forbids loading gtag.js. Events themselves are sent from main.js (analytics section).
// Kept in a file, not an inline <script>, so the same index.html works in the extension. See docs/ANALYTICS.md.
window.dataLayer = window.dataLayer || [];
function gtag() { dataLayer.push(arguments); }

(function () {
  var GA_ID = 'G-MLQM8J8CDP';
  if (location.hostname !== 'nascentsoftware.com') return;
  var ga = document.createElement('script');
  ga.async = true;
  ga.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(ga);
  gtag('js', new Date());
  gtag('set', 'user_properties', { player_id: window.CC_PLAYER_ID });   // player.js
  // ?analytics=debug shows this browser's events in Analytics > Admin > DebugView
  gtag('config', GA_ID, /[?&]analytics=debug/.test(location.search) ? { debug_mode: true } : {});
})();
