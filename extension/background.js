// Toolbar button: open the game in a tab, or focus it if it is already open.
// No permissions needed: runtime.getContexts (Chrome 116+) lists this extension's own tabs.
const GAME_URL = chrome.runtime.getURL('index.html');

chrome.action.onClicked.addListener(async () => {
  const open = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [GAME_URL] });
  if (open.length) {
    await chrome.tabs.update(open[0].tabId, { active: true });
    await chrome.windows.update(open[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: GAME_URL });
  }
});

// First install: open the game straight away so the player sees it.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: GAME_URL });
});
