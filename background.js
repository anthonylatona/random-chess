import { createService } from './service.js';
const dispatch = createService({ tabs: chrome.tabs });
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  dispatch(message, sender).then(sendResponse);
  return true;
});
