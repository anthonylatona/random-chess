import { createService } from './service.js';
const dispatch = createService({ storage: chrome.storage.session, tabs: chrome.tabs });
// Remove the retired feature's data; it is never consulted during selection.
chrome.storage.local.remove('dailyShuffleV1').catch(() => {});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  dispatch(message, sender).then(sendResponse);
  return true;
});
