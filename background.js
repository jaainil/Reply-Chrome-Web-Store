// Create context menu on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'generateReply',
    title: '🚀 Generate Reply with ReplyBoost',
    contexts: ['selection']
  });
});

// Handle context menu click
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'generateReply') {
    // Check if settings are configured
    const settings = await chrome.storage.local.get(['provider', 'apiKey', 'model']);

    if (!settings.provider || !settings.apiKey || !settings.model) {
      // Open popup to configure settings
      chrome.action.openPopup();
      return;
    }

    // Send message to content script
    chrome.tabs.sendMessage(tab.id, {
      type: 'GENERATE_REPLY',
      text: info.selectionText
    });
  }
});

// Listen for messages from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'OPEN_SETTINGS') {
    chrome.action.openPopup();
  }

  if (message.type === 'SHOW_NOTIFICATION') {
    // Could implement chrome.notifications here if needed
    console.log('ReplyBoost:', message.text);
  }
});
