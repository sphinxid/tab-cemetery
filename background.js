// Default settings
const DEFAULT_SETTINGS = {
  timeoutMinutes: 60,
  whitelist: '',
  preventPinnedKilling: true,
  preventAudioKilling: true,
  cleanupDays: 7,
  debugMode: false
};

// Track last accessed time for tabs
const tabAccessTime = new Map();

// Track which tabs have content script injected to avoid re-injection
const injectedTabs = new Set();

// Debug logging helper
let debugEnabled = false;
function log(...args) {
  if (debugEnabled) {
    console.log('[Tab Cemetery]', ...args);
  }
}

// Flag to prevent resetting timestamps during initialization
// Now only used for the initial tab timestamp setup, NOT for blocking events
let isInitializing = false;

// Flag to track if extension has been initialized
let extensionInitialized = false;

// Promise that resolves when extension is initialized
let initializationPromise = null;

// Storage helper functions for tabAccessTime
// First, capture the original methods before wrapping them
const originalSet = tabAccessTime.set.bind(tabAccessTime);
const originalDelete = tabAccessTime.delete.bind(tabAccessTime);

// Debouncing mechanism to prevent race conditions
let saveTimeout = null;
let isSaving = false;
let pendingSave = false;
const SAVE_DELAY = 1000; // Wait 1 second after last change before saving

async function saveTabAccessTime() {
  // If already saving, mark that we have a pending save
  if (isSaving) {
    pendingSave = true;
    return;
  }

  // Clear any existing timeout
  if (saveTimeout) {
    clearTimeout(saveTimeout);
    saveTimeout = null;
  }

  isSaving = true;
  const obj = Object.fromEntries(tabAccessTime);

  await new Promise((resolve) => {
    chrome.storage.local.set({ tabAccessTime: obj }, resolve);
  });
  log('Saved tabAccessTime to storage:', tabAccessTime.size, 'tabs');

  isSaving = false;

  // If there was a pending save while we were saving, do it now
  if (pendingSave) {
    pendingSave = false;
    await saveTabAccessTime();
  }
}

// Debounced save - waits for activity to settle before saving
function scheduleSave() {
  if (saveTimeout) {
    clearTimeout(saveTimeout);
  }
  saveTimeout = setTimeout(() => {
    saveTabAccessTime().catch(err => log('Error saving tabAccessTime:', err));
  }, SAVE_DELAY);
}

async function loadTabAccessTime() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['tabAccessTime'], (result) => {
      const stored = result.tabAccessTime || {};
      // Convert object back to Map (use originalSet to avoid triggering save)
      for (const [tabId, timestamp] of Object.entries(stored)) {
        originalSet(parseInt(tabId), timestamp);
      }
      log('Loaded tabAccessTime from storage:', tabAccessTime.size, 'tabs');
      resolve();
    });
  });
}

async function cleanupOrphanedTabs() {
  const tabs = await chrome.tabs.query({});
  const actualTabIds = new Set(tabs.map(t => t.id));

  let removed = 0;
  for (const tabId of tabAccessTime.keys()) {
    if (!actualTabIds.has(tabId)) {
      tabAccessTime.delete(tabId);
      removed++;
    }
  }

  if (removed > 0) {
    log('Cleaned up', removed, 'orphaned tab(s) from storage');
    await saveTabAccessTime();
  }
}

// Wrapper for tabAccessTime.set that also persists to storage (debounced)
tabAccessTime.set = function(key, value) {
  const result = originalSet(key, value);
  // Schedule a debounced save
  scheduleSave();
  return result;
};

tabAccessTime.delete = function(key) {
  const result = originalDelete(key);
  // Schedule a debounced save
  scheduleSave();
  return result;
};

// Initialize extension
chrome.runtime.onStartup.addListener(async () => {
  await ensureInitialized();
});

chrome.runtime.onInstalled.addListener(async (details) => {
  await ensureInitialized();

  // Reload all tabs to inject fresh content scripts
  // This prevents "Extension context invalidated" errors from old scripts
  if (details.reason === 'install' || details.reason === 'update') {
    log('Reloading all tabs to update content scripts...');
    try {
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) {
        // Skip special Chrome URLs and the new tab page
        if (tab.url && !tab.url.startsWith('chrome://') &&
            !tab.url.startsWith('chrome-extension://') &&
            !tab.url.startsWith('about:')) {
          chrome.tabs.reload(tab.id).catch(() => {
            // Tab might have been closed, ignore error
          });
        }
      }
      log(`Initiated reload for ${tabs.length} tabs`);
    } catch (error) {
      log('Error reloading tabs:', error.message);
    }
  }
});

/**
 * Ensure extension is initialized before running operations.
 * This is critical because the service worker can be terminated and restarted.
 */
async function ensureInitialized() {
  if (extensionInitialized) {
    return;
  }

  // If already initializing, wait for it to complete
  if (initializationPromise) {
    return initializationPromise;
  }

  // Start initialization
  initializationPromise = initializeExtension();
  await initializationPromise;
  initializationPromise = null;
}

async function initializeExtension() {
  log('Extension initializing...');
  isInitializing = true;

  // Initialize settings if not set (must complete before using settings)
  await new Promise((resolve) => {
    chrome.storage.local.get(['settings'], (result) => {
      if (!result.settings) {
        chrome.storage.local.set({ settings: DEFAULT_SETTINGS }, resolve);
      } else {
        resolve();
      }
    });
  });

  // Load debug mode setting
  const settings = await getSettings();
  debugEnabled = settings.debugMode === true;
  if (debugEnabled) {
    self.debugTabCemetery = async () => {
      const now = Date.now();
      log('=== Tab Cemetery Debug Info ===');
      log('Settings:', settings);
      log('Current time:', new Date(now).toISOString());
      log('\nTab access times:');
      for (const [tabId, accessTime] of tabAccessTime.entries()) {
        const inactiveMs = now - accessTime;
        const inactiveMins = Math.floor(inactiveMs / 60000);
        log(`  Tab ${tabId}: last accessed ${inactiveMins}m ago (${new Date(accessTime).toISOString()})`);
      }
      log('\nTotal tracked tabs:', tabAccessTime.size);
    };
    log('Debug mode enabled. Run debugTabCemetery() in console for diagnostics.');
  } else {
    delete self.debugTabCemetery;
  }

  // Load tab access times from storage (before initializing new tabs)
  await loadTabAccessTime();

  // Clean up orphaned tabs (tabs that were closed but still in storage)
  await cleanupOrphanedTabs();

  // Initialize access time for all existing tabs to now
  // Tabs already open when extension starts get a fresh timer
  const now = Date.now();

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tabAccessTime.has(tab.id)) {
      tabAccessTime.set(tab.id, now);
    }
  }

  log(`Initialized access time for ${tabs.length} tabs`);

  // Initialization complete - allow tab tracking to resume
  isInitializing = false;
  extensionInitialized = true;
  log('Initialization complete');
}

// IMPORTANT: Create alarms at the top level so they're always created
// when the service worker starts, not just during initialization
chrome.alarms.create('checkInactiveTabs', { periodInMinutes: 5 });
chrome.alarms.create('cleanupGraveyard', { periodInMinutes: 60 });
log('Alarms registered - check every 5 minutes, cleanup every 60 minutes');

// Keep-alive: Ping chrome.storage periodically to keep service worker alive
// This helps ensure the extension works even when console is closed
setInterval(() => {
  chrome.storage.local.get(['keepalive'], () => {
    // Silent read just to keep service worker active
  });
}, 20000); // Every 20 seconds
log('Keep-alive ping registered (every 20 seconds)');

// Track tab access
chrome.tabs.onActivated.addListener((activeInfo) => {
  tabAccessTime.set(activeInfo.tabId, Date.now());
  log(`Tab ${activeInfo.tabId} activated, timestamp updated`);
});

// FIXED: Only track real user activity, not page loads or auto-refreshes
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // Skip special Chrome URLs
  if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
    return;
  }

  // Inject content script ONCE per tab when page finishes loading
  // Don't re-inject on auto-refreshes or dynamic content loads
  if (changeInfo.status === 'complete' && !injectedTabs.has(tabId)) {
    // Mark as injected immediately to prevent race conditions
    injectedTabs.add(tabId);

    chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content.js']
    }).then(() => {
      log(`Content script injected into tab ${tabId}`);
    }).catch(err => {
      // Remove from injected set if injection failed
      injectedTabs.delete(tabId);

      // Silently ignore "already injected" errors
      if (err.message && err.message.includes('already initialized')) {
        log(`Content script already present in tab ${tabId}`);
        return;
      }

      // Log other errors (restricted pages, closed tabs, etc.)
      log('Could not inject content script:', err.message);
    });
  }

  // If URL changed, the page navigated - remove from injected set so we inject again
  if (changeInfo.url) {
    injectedTabs.delete(tabId);
    // ONLY update timestamp if user navigated while tab was active
    if (tab.active) {
      tabAccessTime.set(tabId, Date.now());
      log(`Tab ${tabId} navigated to new URL while active, timestamp updated`);
    }
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabAccessTime.delete(tabId);
  injectedTabs.delete(tabId);
  log(`Tab ${tabId} removed, tracking deleted`);
});

// Listen for user activity messages from content script
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === 'userActivity' && sender.tab) {
    tabAccessTime.set(sender.tab.id, Date.now());
    log(`Tab ${sender.tab.id} user activity detected via content script`);
  }

  // Handle content script connection/keepalive
  if (message.type === 'keepalive') {
    // Just acknowledge to keep content script alive
    return true;
  }
});

// Check for inactive tabs
chrome.alarms.onAlarm.addListener(async (alarm) => {
  log(`Alarm fired: ${alarm.name} at ${new Date().toISOString()}`);

  // CRITICAL: Ensure extension is initialized before running checks
  // Service worker may have been terminated and restarted
  await ensureInitialized();

  if (alarm.name === 'checkInactiveTabs') {
    await checkInactiveTabs();
  } else if (alarm.name === 'cleanupGraveyard') {
    await cleanupGraveyard();
  }
});

async function checkInactiveTabs() {
  // Ensure we have data loaded
  await ensureInitialized();

  const settings = await getSettings();
  const timeoutMs = settings.timeoutMinutes * 60 * 1000;
  const now = Date.now();

  log('Checking inactive tabs...', {
    timeoutMinutes: settings.timeoutMinutes,
    timeoutMs,
    currentTime: new Date(now).toISOString()
  });

  // Get all active tabs (one per window)
  const activeTabs = await chrome.tabs.query({ active: true });
  const activeTabIds = new Set(activeTabs.map(tab => tab.id));

  const tabs = await chrome.tabs.query({});
  log(`Found ${tabs.length} total tabs, ${activeTabIds.size} active tabs`);

  for (const tab of tabs) {
    // Skip special URLs
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      log(`Skipping special URL tab: ${tab.url}`);
      continue;
    }

    // Skip if this is the active tab in its window
    if (activeTabIds.has(tab.id)) {
      log(`Skipping active tab: ${tab.title} (${tab.url})`);
      continue;
    }

    const lastAccessed = tabAccessTime.get(tab.id);

    // FIXED: Warn about untracked tabs instead of silently defaulting to "now"
    if (!lastAccessed) {
      log(`WARNING: Tab ${tab.id} ("${tab.title}") has no access time! This should not happen.`);
      log(`  Initializing this tab's access time to now and skipping this check.`);
      tabAccessTime.set(tab.id, now);
      continue; // Skip this check, will catch it next time
    }

    const inactiveTime = now - lastAccessed;
    const inactiveMinutes = Math.floor(inactiveTime / 60000);

    log(`Tab "${tab.title}": inactive for ${inactiveMinutes}m (threshold: ${settings.timeoutMinutes}m)`);

    if (inactiveTime > timeoutMs) {
      // Check if tab should be spared
      if (shouldSpareTab(tab, settings)) {
        log(`Tab spared: ${tab.title} (pinned/audio/whitelist)`);
        continue;
      }

      // Kill the tab and save to graveyard
      log(`BURYING tab: ${tab.title}`);
      await buryTab(tab);
    }
  }
}

function shouldSpareTab(tab, settings) {
  // Check if pinned
  if (settings.preventPinnedKilling && tab.pinned) {
    return true;
  }

  // Check if playing audio
  if (settings.preventAudioKilling && tab.audible) {
    return true;
  }

  // Check whitelist
  if (settings.whitelist) {
    const url = tab.url;
    const lines = settings.whitelist.split('\n').filter(line => line.trim());

    for (let line of lines) {
      line = line.trim();

      // Try regex match
      if (line.startsWith('/') && line.endsWith('/')) {
        try {
          const regex = new RegExp(line.slice(1, -1));
          if (regex.test(url)) {
            return true;
          }
        } catch (e) {
          console.error('Invalid regex:', line);
        }
      } else {
        // Simple domain match
        try {
          const tabUrl = new URL(url);
          if (tabUrl.hostname.includes(line) || line.includes(tabUrl.hostname)) {
            return true;
          }
        } catch (e) {
          // Invalid URL, skip
        }
      }
    }
  }

  return false;
}

async function buryTab(tab) {
  // Get favicon
  let favicon = tab.favIconUrl;
  if (!favicon) {
    try {
      const url = new URL(tab.url);
      favicon = `https://www.google.com/s2/favicons?domain=${url.hostname}&sz=64`;
    } catch (e) {
      favicon = 'https://www.google.com/s2/favicons?domain=example.com&sz=64';
    }
  }

  const deadTab = {
    id: Date.now() + Math.random(),
    title: tab.title || 'Untitled',
    url: tab.url,
    favicon: favicon,
    timeOfDeath: Date.now()
  };

  // Save to graveyard - use Promise to ensure completion
  await new Promise((resolve) => {
    chrome.storage.local.get(['graveyard'], (result) => {
      const graveyard = result.graveyard || [];
      graveyard.unshift(deadTab); // Add to beginning

      // Limit graveyard size (max 500 entries)
      if (graveyard.length > 500) {
        graveyard.length = 500;
      }

      chrome.storage.local.set({ graveyard }, () => {
        resolve();
      });
    });
  });

  // Close the tab AFTER saving to storage
  await chrome.tabs.remove(tab.id).catch(() => {
    // Tab might already be closed
  });
}

async function cleanupGraveyard() {
  // Ensure we have settings loaded
  await ensureInitialized();

  const settings = await getSettings();
  const cleanupDays = settings.cleanupDays || 7;
  const cleanupMs = cleanupDays * 24 * 60 * 60 * 1000;
  const now = Date.now();

  chrome.storage.local.get(['graveyard'], (result) => {
    const graveyard = result.graveyard || [];

    const filtered = graveyard.filter(tab => {
      const age = now - tab.timeOfDeath;
      return age < cleanupMs;
    });

    if (filtered.length !== graveyard.length) {
      chrome.storage.local.set({ graveyard: filtered });
    }
  });
}

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['settings'], (result) => {
      resolve({ ...DEFAULT_SETTINGS, ...(result.settings || {}) });
    });
  });
}
