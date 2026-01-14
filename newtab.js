// Load and render graveyard
document.addEventListener('DOMContentLoaded', () => {
  loadViewPreference();
  loadGraveyard();

  // View toggle buttons
  document.getElementById('gridViewBtn').addEventListener('click', () => setView('grid'));
  document.getElementById('listViewBtn').addEventListener('click', () => setView('list'));

  // Settings button
  document.getElementById('settingsBtn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Exorcise all button
  document.getElementById('exorciseAllBtn').addEventListener('click', () => {
    if (confirm('Are you sure you want to permanently delete all buried tabs? This cannot be undone.')) {
      exorciseAll();
    }
  });
});

function loadViewPreference() {
  chrome.storage.local.get(['viewMode'], (result) => {
    const viewMode = result.viewMode || 'grid';
    setView(viewMode, false);
  });
}

function setView(mode, save = true) {
  const container = document.getElementById('graveyard');
  const gridBtn = document.getElementById('gridViewBtn');
  const listBtn = document.getElementById('listViewBtn');

  if (mode === 'grid') {
    container.className = 'graveyard-grid';
    gridBtn.classList.add('active');
    listBtn.classList.remove('active');
  } else {
    container.className = 'graveyard-list';
    gridBtn.classList.remove('active');
    listBtn.classList.add('active');
  }

  if (save) {
    chrome.storage.local.set({ viewMode: mode });
  }
}

function loadGraveyard() {
  chrome.storage.local.get(['graveyard'], (result) => {
    const graveyard = result.graveyard || [];
    renderGraveyard(graveyard);
  });
}

function renderGraveyard(graveyard) {
  const container = document.getElementById('graveyard');
  const ramSaved = document.getElementById('ramSaved');

  // Update RAM saved (approximately 50MB per tab)
  const mbSaved = graveyard.length * 50;
  ramSaved.textContent = `${mbSaved} MB`;

  if (graveyard.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🪦</div>
        <h2>The Cemetery is Empty</h2>
        <p>Your inactive tabs will rest here when they pass away.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = '';

  graveyard.forEach(tab => {
    const card = createGraveCard(tab);
    container.appendChild(card);
  });
}

function createGraveCard(tab) {
  const card = document.createElement('div');
  card.className = 'grave-card';
  card.dataset.id = tab.id;

  const relativeTime = getRelativeTime(tab.timeOfDeath);
  const displayTitle = truncateTitle(tab.title, 512);

  card.innerHTML = `
    <div class="card-header">
      <img src="${tab.favicon}" alt="" class="favicon">
      <div class="card-title">${escapeHtml(displayTitle)}</div>
      <button class="delete-btn" title="Delete permanently">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
        </svg>
      </button>
    </div>
    <div class="card-time">Buried ${relativeTime}</div>
  `;

  // Handle favicon error (fallback to Google favicon service)
  const favicon = card.querySelector('.favicon');
  favicon.addEventListener('error', () => {
    favicon.src = 'https://www.google.com/s2/favicons?domain=example.com&sz=64';
  });

  // Click on card to restore
  card.addEventListener('click', (e) => {
    // Don't restore if delete button was clicked
    if (e.target.closest('.delete-btn')) {
      return;
    }
    restoreTab(tab);
  });

  // Delete button
  const deleteBtn = card.querySelector('.delete-btn');
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteTab(tab.id);
  });

  return card;
}

function restoreTab(tab) {
  // Open the URL in a new tab
  chrome.tabs.create({ url: tab.url });

  // Remove from graveyard
  deleteTab(tab.id);
}

function deleteTab(tabId) {
  chrome.storage.local.get(['graveyard'], (result) => {
    const graveyard = result.graveyard || [];
    const filtered = graveyard.filter(tab => tab.id !== tabId);

    chrome.storage.local.set({ graveyard: filtered }, () => {
      loadGraveyard();
    });
  });
}

function exorciseAll() {
  chrome.storage.local.set({ graveyard: [] }, () => {
    loadGraveyard();
  });
}

function getRelativeTime(timestamp) {
  const now = Date.now();
  const diff = now - timestamp;

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) {
    return 'just now';
  } else if (minutes < 60) {
    return `${minutes} minute${minutes !== 1 ? 's' : ''} ago`;
  } else if (hours < 24) {
    return `${hours} hour${hours !== 1 ? 's' : ''} ago`;
  } else if (days < 7) {
    return `${days} day${days !== 1 ? 's' : ''} ago`;
  } else {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks !== 1 ? 's' : ''} ago`;
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function truncateTitle(title, maxLength) {
  if (title.length <= maxLength) {
    return title;
  }
  return title.substring(0, maxLength) + '...';
}
