/** Service worker: answers Juggle's page and the popup. It never fetches D2L itself. */
import { getChrome } from './chrome';
import { handleExternal, handleInternal } from './messages';

const chrome = getChrome();
const deps = { storage: chrome.storage, tabs: chrome.tabs, version: chrome.runtime.getManifest().version };

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  void handleExternal(message, sender, deps).then(sendResponse, () => sendResponse({ ok: false }));
  return true; // answering later
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void handleInternal(message, sender, { ...deps, selfId: chrome.runtime.id }).then(sendResponse, () => sendResponse({ ok: false }));
  return true;
});
