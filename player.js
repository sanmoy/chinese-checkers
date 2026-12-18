// Anonymous player ID for the per-player dashboard (docs/ANALYTICS.md, "Player ID").
// A random ID like PW2SHP2AM (P + 8 characters), created on first visit and kept in localStorage cc-player.
// It identifies a browser (or extension install), not a person, and holds no personal data.
// Loaded before analytics.js, which sends it as the GA user property player_id; main.js adds it to every event.
window.CC_PLAYER_ID = (function () {
  var id = null;
  try { id = localStorage.getItem('cc-player'); } catch (e) {}
  if (!/^P[0-9A-Z]{8}$/.test(id || '')) {
    id = 'P';
    for (var i = 0; i < 8; i++) id += '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'.charAt(Math.floor(Math.random() * 34));
    try { localStorage.setItem('cc-player', id); } catch (e) {}
  }
  return id;
})();
