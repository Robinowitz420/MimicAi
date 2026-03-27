// Content script - runs in the context of the WhatsApp Web page
// Injects the extraction script into the page context

(function() {
  'use strict';
  
  // Only inject once
  if (window.__mimicAIInjected) return;
  window.__mimicAIInjected = true;
  
  console.log('[MimicAI] Content script loaded');
  
  // Inject the extraction script into the page context
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('inject.js');
  script.onload = function() {
    this.remove();
  };
  (document.head || document.documentElement).appendChild(script);
  
  // Listen for messages from the injected script
  window.addEventListener('message', function(event) {
    // Only accept messages from this window
    if (event.source !== window) return;
    
    // Handle different message types
    if (event.data.type && event.data.type.startsWith('MIMICAI_')) {
      handleMimicAIMessage(event.data);
    }
  });
  
  function handleMimicAIMessage(data) {
    switch (data.type) {
      case 'MIMICAI_EXPORT_PROGRESS':
        // Forward progress to popup
        chrome.runtime.sendMessage({
          type: 'PROGRESS_UPDATE',
          payload: data.payload
        });
        break;
        
      case 'MIMICAI_EXPORT_COMPLETE':
        // Forward complete message to background
        chrome.runtime.sendMessage({
          type: 'EXPORT_COMPLETE',
          payload: data.payload
        });
        break;
        
      case 'MIMICAI_EXPORT_ERROR':
        // Forward error to popup
        chrome.runtime.sendMessage({
          type: 'EXPORT_ERROR',
          payload: data.payload
        });
        break;
        
      case 'MIMICAI_STORE_READY':
        // Notify that WhatsApp store is accessible
        chrome.runtime.sendMessage({
          type: 'STORE_READY',
          payload: data.payload
        });
        break;
    }
  }
  
  // Listen for messages from popup/background
  chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
    if (message.type === 'START_EXPORT') {
      // Forward to injected script
      window.postMessage({
        type: 'MIMICAI_START_EXPORT',
        payload: message.payload
      }, '*');
      sendResponse({ success: true });
      return false;
    } else if (message.type === 'GET_STATUS') {
      // Request status from injected script
      window.postMessage({
        type: 'MIMICAI_GET_STATUS'
      }, '*');
      sendResponse({ success: true });
      return false;
    }
    sendResponse({ success: false, error: 'Unknown message type' });
    return false;
  });
  
})();
