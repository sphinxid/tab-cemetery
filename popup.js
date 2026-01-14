// Load settings on popup open
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  loadStats();

  // Timeout slider
  const timeoutSlider = document.getElementById('timeoutSlider');
  const timeoutValue = document.getElementById('timeoutValue');

  timeoutSlider.addEventListener('input', () => {
    const minutes = parseInt(timeoutSlider.value);
    if (minutes < 60) {
      timeoutValue.textContent = `${minutes}m`;
    } else {
      const hours = Math.floor(minutes / 60);
      const mins = minutes % 60;
      if (mins === 0) {
        timeoutValue.textContent = `${hours}h`;
      } else {
        timeoutValue.textContent = `${hours}h ${mins}m`;
      }
    }
  });

  // Cleanup slider
  const cleanupSlider = document.getElementById('cleanupSlider');
  const cleanupValue = document.getElementById('cleanupValue');

  cleanupSlider.addEventListener('input', () => {
    cleanupValue.textContent = cleanupSlider.value;
  });

  // Save button
  document.getElementById('saveBtn').addEventListener('click', saveSettings);

  // Open cemetery button
  document.getElementById('openCemeteryBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: 'newtab.html' });
  });
});

function loadSettings() {
  chrome.storage.local.get(['settings'], (result) => {
    const settings = result.settings || {};

    // Load timeout
    const timeout = settings.timeoutMinutes || 60;
    document.getElementById('timeoutSlider').value = timeout;

    // Update display value
    const timeoutValue = document.getElementById('timeoutValue');
    if (timeout < 60) {
      timeoutValue.textContent = `${timeout}m`;
    } else {
      const hours = Math.floor(timeout / 60);
      const mins = timeout % 60;
      if (mins === 0) {
        timeoutValue.textContent = `${hours}h`;
      } else {
        timeoutValue.textContent = `${hours}h ${mins}m`;
      }
    }

    // Load whitelist
    const whitelist = settings.whitelist || '';
    document.getElementById('whitelistInput').value = whitelist;

    // Load cleanup days
    const cleanupDays = settings.cleanupDays || 7;
    document.getElementById('cleanupSlider').value = cleanupDays;
    document.getElementById('cleanupValue').textContent = cleanupDays;

    // Load toggles
    document.getElementById('preventPinned').checked = settings.preventPinnedKilling !== false;
    document.getElementById('preventAudio').checked = settings.preventAudioKilling !== false;
    document.getElementById('debugMode').checked = settings.debugMode === true;
  });
}

function loadStats() {
  chrome.storage.local.get(['graveyard'], (result) => {
    const graveyard = result.graveyard || [];

    // Update buried count
    document.getElementById('buriedCount').textContent = graveyard.length;

    // Update RAM saved
    const mbSaved = graveyard.length * 50;
    document.getElementById('ramSaved').textContent = `${mbSaved} MB`;
  });
}

function saveSettings() {
  const timeoutMinutes = parseInt(document.getElementById('timeoutSlider').value);
  const whitelist = document.getElementById('whitelistInput').value;
  const cleanupDays = parseInt(document.getElementById('cleanupSlider').value);
  const preventPinned = document.getElementById('preventPinned').checked;
  const preventAudio = document.getElementById('preventAudio').checked;

  const settings = {
    timeoutMinutes: timeoutMinutes,
    whitelist: whitelist,
    cleanupDays: cleanupDays,
    preventPinnedKilling: preventPinned,
    preventAudioKilling: preventAudio,
    debugMode: document.getElementById('debugMode').checked
  };

  chrome.storage.local.set({ settings }, () => {
    // Show save confirmation
    const saveBtn = document.getElementById('saveBtn');
    const originalText = saveBtn.textContent;
    saveBtn.textContent = '✓ Saved!';
    saveBtn.classList.add('btn-success');

    setTimeout(() => {
      saveBtn.textContent = originalText;
      saveBtn.classList.remove('btn-success');
    }, 1500);
  });
}
