// Popup UI controller

document.addEventListener('DOMContentLoaded', () => {
  const connectionStatus = document.getElementById('connectionStatus');
  const chatCount = document.getElementById('chatCount');
  const errorMessage = document.getElementById('errorMessage');
  const successMessage = document.getElementById('successMessage');
  const progressBar = document.getElementById('progressBar');
  const progressFill = document.getElementById('progressFill');
  const progressText = document.getElementById('progressText');
  const exportButton = document.getElementById('exportButton');
  const fullHistoryCheckbox = document.getElementById('fullHistory');
  const maxChatsInput = document.getElementById('maxChats');
  
  let currentStatus = null;
  
  // Check status on popup open
  checkStatus();
  
  // Listen for status updates
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'STATUS_UPDATE') {
      currentStatus = message.payload;
      updateUI(currentStatus);
    }
    return true;
  });
  
  // Export button click handler
  exportButton.addEventListener('click', () => {
    startExport();
  });
  
  function checkStatus() {
    chrome.runtime.sendMessage({ type: 'GET_CURRENT_STATUS' }, (response) => {
      if (response) {
        currentStatus = response;
        updateUI(response);
      }
    });
    
    // Also request status from content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (tab && tab.url && tab.url.includes('web.whatsapp.com')) {
        chrome.tabs.sendMessage(tab.id, { type: 'GET_STATUS' }, (response) => {
          if (chrome.runtime.lastError) {
            showError('Could not connect to WhatsApp Web. Please refresh the page.');
          }
        });
      } else {
        showError('Please open WhatsApp Web (web.whatsapp.com)');
        exportButton.disabled = true;
      }
    });
  }
  
  function updateUI(status) {
    if (!status) return;
    
    // Update connection status
    if (status.ready) {
      connectionStatus.textContent = 'Connected';
      connectionStatus.className = 'status-value status-connected';
      exportButton.disabled = status.isExporting;
    } else {
      connectionStatus.textContent = 'Not Ready';
      connectionStatus.className = 'status-value status-error';
      exportButton.disabled = true;
      
      if (status.error) {
        showError(status.error);
      }
    }
    
    // Update chat count
    if (status.chatCount !== undefined) {
      chatCount.textContent = status.chatCount;
    }
    
    // Update progress
    if (status.isExporting && status.progress) {
      progressBar.classList.add('active');
      const percent = status.progress.total > 0 
        ? Math.round((status.progress.current / status.progress.total) * 100)
        : 0;
      progressFill.style.width = `${percent}%`;
      progressText.textContent = `Exporting ${status.progress.chatName || ''} (${status.progress.current}/${status.progress.total})`;
      exportButton.disabled = true;
      exportButton.textContent = 'Exporting...';
    } else {
      progressBar.classList.remove('active');
      exportButton.textContent = 'Start Export';
    }
    
    // Show success message
    if (status.complete) {
      showSuccess(`Exported ${status.complete.totalChats} chats with ${status.complete.totalMessages} messages`);
    }
    
    // Show error
    if (status.error) {
      showError(status.error);
    }
  }
  
  function startExport() {
    const fullHistory = fullHistoryCheckbox.checked;
    const maxChats = parseInt(maxChatsInput.value, 10) || null;
    
    hideMessages();
    exportButton.disabled = true;
    exportButton.textContent = 'Starting...';
    
    chrome.runtime.sendMessage({
      type: 'START_EXPORT',
      payload: {
        includeFullHistory: fullHistory,
        maxChats: maxChats
      }
    }, (response) => {
      if (response && response.error) {
        showError(response.error);
        exportButton.disabled = false;
        exportButton.textContent = 'Start Export';
      } else if (response && response.success) {
        progressBar.classList.add('active');
        progressFill.style.width = '0%';
        progressText.textContent = 'Initializing export...';
      }
    });
  }
  
  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.add('active');
    successMessage.classList.remove('active');
  }
  
  function showSuccess(message) {
    successMessage.textContent = message;
    successMessage.classList.add('active');
    errorMessage.classList.remove('active');
    exportButton.disabled = false;
    exportButton.textContent = 'Export Again';
  }
  
  function hideMessages() {
    errorMessage.classList.remove('active');
    successMessage.classList.remove('active');
  }
});
