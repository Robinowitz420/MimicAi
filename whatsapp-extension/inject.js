// Inject script - runs inside WhatsApp Web page context
// Has access to WhatsApp's internal JavaScript objects

(function() {
  'use strict';
  
  console.log('[MimicAI] Inject script loaded');
  
  // Store reference to WhatsApp's internal store
  let Store = null;
  let storePromise = null;
  let isExporting = false;
  let exportProgress = { current: 0, total: 0, chatName: '' };

  function findWebpackChunkArray() {
    // WhatsApp can change the global name; scan window for webpack chunk arrays
    const candidates = [];
    for (const k of Object.keys(window)) {
      if (!k.startsWith('webpackChunk')) continue;
      const v = window[k];
      if (Array.isArray(v) && typeof v.push === 'function') {
        candidates.push(k);
      }
    }

    // Prefer typical names if present
    if (candidates.includes('webpackChunkwhatsapp_web_client')) return window.webpackChunkwhatsapp_web_client;
    const prefer = candidates.find((k) => k.toLowerCase().includes('whatsapp'));
    if (prefer) return window[prefer];
    return candidates.length > 0 ? window[candidates[0]] : null;
  }
  
  // ========================================
  // STORE DETECTION & ACCESS
  // ========================================
  
  async function getStore() {
    if (Store) return Store;
    if (storePromise) return storePromise;

    storePromise = new Promise((resolve, reject) => {
      // Check if already cached
      if (Store) {
        resolve(Store);
        storePromise = null;
        return;
      }

      const webpackChunk = findWebpackChunkArray();
      if (!webpackChunk) {
        reject(new Error('WhatsApp Webpack chunk not found. Refresh WhatsApp Web and try again.'));
        return;
      }

      const timeout = setTimeout(() => {
        storePromise = null;
        reject(
          new Error(
            'Timed out locating WhatsApp internal store. Make sure WhatsApp Web is fully loaded (chat list visible), then refresh and try again.',
          ),
        );
      }, 30000);

      try {
        webpackChunk.push([
          ['mimicai_injection'],
          {},
          (req) => {
            // Search through all webpack modules
            for (let moduleId in req.c) {
              let module = req.c[moduleId].exports;
              
              if (!module) continue;
              
              // Heuristics: WhatsApp changes these frequently.
              // We prefer objects that look like collections with a `models` array.
              const looksLikeCollection = (c) => c && (Array.isArray(c.models) || Array.isArray(c._models));
              const hasChatCollection = (obj) =>
                obj &&
                (looksLikeCollection(obj.Chat) || looksLikeCollection(obj.ChatCollection) || looksLikeCollection(obj.ChatStore));
              const hasMsgCollection = (obj) =>
                obj &&
                (looksLikeCollection(obj.Msg) || looksLikeCollection(obj.MsgStore) || looksLikeCollection(obj.MsgCollection));

              if (hasChatCollection(module) && hasMsgCollection(module)) {
                Store = module;
                console.log('[MimicAI] Store found via direct export (heuristic)');
                clearTimeout(timeout);
                storePromise = null;
                resolve(Store);
                return;
              }
              
              // Check nested default export
              if (module.default && hasChatCollection(module.default) && hasMsgCollection(module.default)) {
                Store = module.default;
                console.log('[MimicAI] Store found via default export (heuristic)');
                clearTimeout(timeout);
                storePromise = null;
                resolve(Store);
                return;
              }
              
              // Check for Store object
              if (module.Store && hasChatCollection(module.Store) && hasMsgCollection(module.Store)) {
                Store = module.Store;
                console.log('[MimicAI] Store found via Store export (heuristic)');
                clearTimeout(timeout);
                storePromise = null;
                resolve(Store);
                return;
              }
            }
            
            // Fallback to searching for Store object in all window properties
            for (const k of Object.keys(window)) {
              const v = window[k];
              const storeObj = v?.Store ?? v;
              if (storeObj && typeof storeObj === 'object') {
                const looksLikeCollection = (c) => c && (Array.isArray(c.models) || Array.isArray(c._models));
                const hasChatCollection =
                  looksLikeCollection(storeObj.Chat) ||
                  looksLikeCollection(storeObj.ChatCollection) ||
                  looksLikeCollection(storeObj.ChatStore);
                const hasMsgCollection =
                  looksLikeCollection(storeObj.Msg) ||
                  looksLikeCollection(storeObj.MsgStore) ||
                  looksLikeCollection(storeObj.MsgCollection);
                if (hasChatCollection && hasMsgCollection) {
                  Store = storeObj;
                  console.log('[MimicAI] Store found via window property (heuristic)');
                  clearTimeout(timeout);
                  storePromise = null;
                  resolve(Store);
                  return;
                }
              }
            }
            
            clearTimeout(timeout);
            storePromise = null;
            reject(new Error('WhatsApp Store not found. WhatsApp may have updated.'));
          }
        ]);
      } catch (error) {
        clearTimeout(timeout);
        storePromise = null;
        reject(error);
      }
    });

    return storePromise;
  }
  
  // ========================================
  // UTILITY FUNCTIONS
  // ========================================
  
  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  function getTimestamp() {
    return Date.now();
  }
  
  // ========================================
  // MESSAGE SERIALIZATION
  // ========================================
  
  function serializeMessage(msg) {
    try {
      return {
        id: msg.id?._serialized || msg.id || null,
        from: msg.from || null,
        to: msg.to || null,
        fromMe: msg.isMe || msg.fromMe || false,
        text: msg.body || msg.caption || '',
        timestamp: msg.timestamp ? msg.timestamp * 1000 : getTimestamp(),
        type: msg.type || 'chat',
        hasMedia: !!(msg.mediaKey || msg.mediaData),
        mediaType: msg.type === 'image' ? 'image' : 
                   msg.type === 'video' ? 'video' : 
                   msg.type === 'audio' ? 'audio' :
                   msg.type === 'document' ? 'document' : null,
        location: msg.location || null,
        isForwarded: msg.isForwarded || false,
        isStarred: msg.isStarred || false,
        quotedMsgId: msg.quotedMsg?.id?._serialized || null,
        mentionedJidList: msg.mentionedJidList || [],
      };
    } catch (error) {
      console.error('[MimicAI] Error serializing message:', error);
      return null;
    }
  }
  
  // ========================================
  // PROGRESSIVE LOADING
  // ========================================
  
  async function loadFullChatHistory(chat, onProgress) {
    let loaded = 0;
    let attempts = 0;
    const maxAttempts = 100; // Safety limit
    
    try {
      while (attempts < maxAttempts) {
        const prevCount = chat.msgs?.length || 0;
        
        // Check if we can load more
        if (chat.msgs?.msgLoadState?.noEarlierMsgs) {
          console.log(`[MimicAI] Chat ${chat.name} fully loaded`);
          break;
        }
        
        // Try to load earlier messages
        if (chat.loadEarlierMsgs && typeof chat.loadEarlierMsgs === 'function') {
          await chat.loadEarlierMsgs();
          await delay(300 + Math.random() * 200); // Human-like delay
          
          const newCount = chat.msgs?.length || 0;
          
          if (newCount === prevCount) {
            // No new messages loaded, might be done
            attempts++;
            if (attempts > 3) break;
          } else {
            attempts = 0; // Reset attempts if making progress
            loaded = newCount;
            
            if (onProgress) {
              onProgress(loaded, chat.name);
            }
          }
        } else {
          break;
        }
      }
    } catch (error) {
      console.error(`[MimicAI] Error loading chat history:`, error);
    }
    
    return loaded;
  }
  
  // ========================================
  // EXPORT FUNCTIONS
  // ========================================
  
  async function exportChat(chat, includeFullHistory = true) {
    console.log(`[MimicAI] Exporting chat: ${chat.name}`);
    
    // Load full history if requested
    if (includeFullHistory) {
      await loadFullChatHistory(chat, (loaded, chatName) => {
        window.postMessage({
          type: 'MIMICAI_EXPORT_PROGRESS',
          payload: {
            chatName: chatName,
            loaded: loaded,
            phase: 'loading'
          }
        }, '*');
      });
    }
    
    // Get all messages
    const messages = [];
    const msgModels = chat.msgs?.models || [];
    
    // Process in chunks to avoid freezing
    const CHUNK_SIZE = 100;
    for (let i = 0; i < msgModels.length; i += CHUNK_SIZE) {
      const chunk = msgModels.slice(i, i + CHUNK_SIZE);
      
      for (const msg of chunk) {
        const serialized = serializeMessage(msg);
        if (serialized && serialized.text) {
          messages.push(serialized);
        }
      }
      
      await delay(50); // Small delay between chunks
    }
    
    return {
      chatId: chat.id?._serialized || chat.id,
      chatName: chat.name || chat.id,
      chatType: chat.isGroup ? 'group' : 'individual',
      contactId: chat.contact?.id?._serialized || null,
      timestamp: getTimestamp(),
      messageCount: messages.length,
      messages: messages
    };
  }
  
  async function exportAllChats(options = {}) {
    const {
      maxChats = null,
      includeFullHistory = true,
      selectedChats = null
    } = options;
    
    if (isExporting) {
      throw new Error('Export already in progress');
    }
    
    isExporting = true;
    
    try {
      // Get WhatsApp store
      const store = await getStore();
      
      if (!store.Chat) {
        throw new Error('Chat model not found in WhatsApp store');
      }
      
      const chats = store.Chat.models || [];
      const totalChats = selectedChats ? selectedChats.length : (maxChats || chats.length);
      
      console.log(`[MimicAI] Found ${chats.length} chats, exporting ${totalChats}`);
      
      const results = [];
      let processed = 0;
      
      for (const chat of chats) {
        // Skip if not in selected list
        if (selectedChats && !selectedChats.includes(chat.id?._serialized)) {
          continue;
        }
        
        // Skip if max reached
        if (maxChats && processed >= maxChats) {
          break;
        }
        
        try {
          const chatData = await exportChat(chat, includeFullHistory);
          results.push(chatData);
          processed++;
          
          // Send progress update
          window.postMessage({
            type: 'MIMICAI_EXPORT_PROGRESS',
            payload: {
              current: processed,
              total: totalChats,
              chatName: chatData.chatName,
              messageCount: chatData.messageCount,
              phase: 'exporting'
            }
          }, '*');
          
          // Delay between chats
          await delay(500 + Math.random() * 500);
          
        } catch (error) {
          console.error(`[MimicAI] Error exporting chat ${chat.name}:`, error);
          // Continue with next chat
        }
      }
      
      // Send completion message
      window.postMessage({
        type: 'MIMICAI_EXPORT_COMPLETE',
        payload: {
          totalChats: results.length,
          totalMessages: results.reduce((sum, c) => sum + c.messageCount, 0),
          timestamp: getTimestamp(),
          chats: results
        }
      }, '*');
      
      return results;
      
    } finally {
      isExporting = false;
    }
  }
  
  async function getChatList() {
    const store = await getStore();
    
    if (!store.Chat) {
      throw new Error('Chat model not found');
    }
    
    const chats = store.Chat.models || [];
    
    return chats.map(chat => ({
      id: chat.id?._serialized || chat.id,
      name: chat.name || chat.id,
      isGroup: chat.isGroup || false,
      unreadCount: chat.unreadCount || 0,
      timestamp: chat.timestamp ? chat.timestamp * 1000 : null,
      messageCount: chat.msgs?.length || 0
    }));
  }
  
  // ========================================
  // MESSAGE LISTENERS
  // ========================================
  
  window.addEventListener('message', async (event) => {
    if (event.source !== window) return;
    
    const { type, payload } = event.data;
    
    switch (type) {
      case 'MIMICAI_START_EXPORT':
        try {
          await exportAllChats(payload || {});
        } catch (error) {
          window.postMessage({
            type: 'MIMICAI_EXPORT_ERROR',
            payload: {
              error: error.message,
              stack: error.stack
            }
          }, '*');
        }
        break;
        
      case 'MIMICAI_GET_STATUS':
        try {
          const store = await getStore();
          const chats = store.Chat?.models || [];
          
          window.postMessage({
            type: 'MIMICAI_STORE_READY',
            payload: {
              ready: true,
              chatCount: chats.length,
              isExporting: isExporting
            }
          }, '*');
        } catch (error) {
          window.postMessage({
            type: 'MIMICAI_STORE_READY',
            payload: {
              ready: false,
              error: error.message
            }
          }, '*');
        }
        break;
        
      case 'MIMICAI_GET_CHAT_LIST':
        try {
          const chats = await getChatList();
          window.postMessage({
            type: 'MIMICAI_CHAT_LIST',
            payload: { chats }
          }, '*');
        } catch (error) {
          window.postMessage({
            type: 'MIMICAI_EXPORT_ERROR',
            payload: {
              error: error.message
            }
          }, '*');
        }
        break;
    }
  });
  
  // ========================================
  // INITIALIZATION
  // ========================================
  
  // Notify that inject script is ready
  setTimeout(() => {
    window.postMessage({
      type: 'MIMICAI_INJECT_READY'
    }, '*');
  }, 1000);

  // Periodic status ping so the popup doesn't remain stuck on "Checking..."
  // (WhatsApp can take a while to initialize its internal store)
  setInterval(async () => {
    try {
      const store = await getStore();
      const chats = store.Chat?.models || [];
      window.postMessage(
        {
          type: 'MIMICAI_STORE_READY',
          payload: {
            ready: true,
            chatCount: chats.length,
            isExporting: isExporting,
          },
        },
        '*',
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      window.postMessage(
        {
          type: 'MIMICAI_STORE_READY',
          payload: {
            ready: false,
            error: msg,
            isExporting: isExporting,
          },
        },
        '*',
      );
    }
  }, 3000);
  
  // Expose functions for debugging
  window.__MimicAI = {
    getStore,
    exportAllChats,
    exportChat,
    getChatList
  };
  
})();
