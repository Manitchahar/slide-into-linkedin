// Sets the toolbar badge from content-script status messages. Nothing leaves the browser.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'lar-badge') return;
  const opts = sender.tab ? { tabId: sender.tab.id } : {};
  chrome.action.setBadgeText({ ...opts, text: msg.text || '' });
  chrome.action.setBadgeBackgroundColor({ ...opts, color: msg.on ? '#0a7d32' : '#777777' });
});
