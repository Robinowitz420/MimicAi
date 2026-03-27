// Background service worker - handles data transfer and downloads

chrome.runtime.onInstalled.addListener(() => {
  console.log('[MimicAI] Extension installed');
});

// Track export state
let currentExport = null;

// Single message router (MV3): handles both content-script events and popup requests
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[MimicAI Background] Received message:', message.type);

  switch (message.type) {
    // From content script (page -> content.js -> runtime)
    case 'STORE_READY':
      handleStoreReady(message.payload);
      break;

    case 'PROGRESS_UPDATE':
      handleProgressUpdate(message.payload);
      break;

    case 'EXPORT_COMPLETE':
      handleExportComplete(message.payload);
      break;

    case 'EXPORT_ERROR':
      handleExportError(message.payload);
      break;

    // From popup
    case 'GET_CURRENT_STATUS':
      sendResponse(currentExport);
      return false;

    case 'START_EXPORT': {
      // Forward to active WhatsApp Web tab
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (tab && tab.url && tab.url.includes('web.whatsapp.com')) {
          chrome.tabs.sendMessage(tab.id, message, () => {
            if (chrome.runtime.lastError) {
              sendResponse({ error: 'Could not connect to WhatsApp Web' });
            } else {
              currentExport = { isExporting: true, progress: null };
              sendResponse({ success: true });
            }
          });
        } else {
          sendResponse({ error: 'Please open WhatsApp Web first' });
        }
      });
      return true; // keep the message channel open for async sendResponse
    }
  }

  return false;
});

function handleStoreReady(payload) {
  currentExport = {
    ready: payload.ready,
    chatCount: payload.chatCount,
    isExporting: payload.isExporting,
    progress: null,
    error: payload.error ?? null
  };
  
  // Update extension badge
  if (payload.ready) {
    chrome.action.setBadgeText({ text: '✓' });
    chrome.action.setBadgeBackgroundColor({ color: '#10B981' });
  } else {
    chrome.action.setBadgeText({ text: '!' });
    chrome.action.setBadgeBackgroundColor({ color: '#EF4444' });
  }
  
  // Notify any open popups
  chrome.runtime.sendMessage({
    type: 'STATUS_UPDATE',
    payload: currentExport
  }).catch(() => {
    // Popup might not be open
  });
}

function handleProgressUpdate(payload) {
  if (currentExport) {
    currentExport.progress = payload;
  }
  
  // Notify popup
  chrome.runtime.sendMessage({
    type: 'STATUS_UPDATE',
    payload: currentExport
  }).catch(() => {});
}

function handleExportComplete(payload) {
  console.log('[MimicAI] Export complete:', payload.totalChats, 'chats');
  
  if (currentExport) {
    currentExport.isExporting = false;
    currentExport.progress = null;
    currentExport.complete = payload;
  }
  
  // Download the JSON file
  downloadExport(payload);
  
  // Update badge
  chrome.action.setBadgeText({ text: '✓' });
  chrome.action.setBadgeBackgroundColor({ color: '#10B981' });
  
  // Notify popup
  chrome.runtime.sendMessage({
    type: 'STATUS_UPDATE',
    payload: currentExport
  }).catch(() => {});
}

function handleExportError(payload) {
  console.error('[MimicAI] Export error:', payload.error);
  
  if (currentExport) {
    currentExport.isExporting = false;
    currentExport.progress = null;
    currentExport.error = payload.error;
  }
  
  // Update badge
  chrome.action.setBadgeText({ text: '!' });
  chrome.action.setBadgeBackgroundColor({ color: '#EF4444' });
  
  // Notify popup
  chrome.runtime.sendMessage({
    type: 'STATUS_UPDATE',
    payload: currentExport
  }).catch(() => {});
}

function downloadExport(data) {
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `whatsapp_export_${timestamp}.json`;
  
  chrome.downloads.download({
    url: url,
    filename: filename,
    saveAs: true
  }, (downloadId) => {
    console.log('[MimicAI] Download started:', downloadId);
    
    // Clean up the blob URL after download
    chrome.downloads.onChanged.addListener(function delta(delta) {
      if (delta.id === downloadId && delta.state && delta.state.current === 'complete') {
        URL.revokeObjectURL(url);
        chrome.downloads.onChanged.removeListener(delta);
      }
    });
  });
}
