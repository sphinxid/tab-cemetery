/**
 * Tab Cemetery Content Script
 * Detects real user interaction with the page to accurately track tab activity.
 *
 * This solves the problem of false positives from auto-refreshes, dynamic content,
 * and background updates by only tracking actual user interaction.
 */

// Use IIFE to prevent variable declaration conflicts on multiple injections
// If already initialized, the IIFE will exit immediately without redeclaring consts
(function() {
  'use strict';

  // Prevent multiple injections of this script into the same page
  if (window.tabCemeteryInitialized) {
    // Already initialized, exit early
    return;
  }
  window.tabCemeteryInitialized = true;

  // Debounce time in milliseconds - wait this long after last activity before reporting
  const ACTIVITY_DEBOUNCE_MS = 1000;

  // Events that indicate user is actively using the page
  const USER_ACTIVITY_EVENTS = [
    'mousedown',    // Mouse click
    'keydown',      // Keyboard input
    'scroll',       // Scrolling (debounced)
    'touchstart',   // Touch interaction (mobile)
    'mousemove'     // Mouse movement (heavily debounced)
  ];

  let activityTimeout = null;
  let lastMousePosition = { x: 0, y: 0 };
  let mouseMoveTimeout = null;
  let urlCheckInterval = null;

  /**
   * Report user activity to the background script
   */
  function reportActivity() {
    // Use a flag to prevent multiple cleanup attempts
    if (window.tabCemeteryStopped) {
      return;
    }

    try {
      // First check if chrome object exists at all
      if (typeof chrome !== 'object' || chrome === null) {
        window.tabCemeteryStopped = true;
        cleanup();
        return;
      }

      // Check if chrome.runtime exists and has id
      if (!chrome.runtime || typeof chrome.runtime !== 'object') {
        window.tabCemeteryStopped = true;
        cleanup();
        return;
      }

      // Try to get the runtime ID - this will throw if context is invalidated
      const runtimeId = chrome.runtime && chrome.runtime.id;
      if (!runtimeId) {
        window.tabCemeteryStopped = true;
        cleanup();
        return;
      }

      // Try to send message
      chrome.runtime.sendMessage({
        type: 'userActivity',
        timestamp: Date.now()
      }).catch(err => {
        // Silently ignore - extension might be reloaded
        window.tabCemeteryStopped = true;
        cleanup();
      });
    } catch (error) {
      // Any error - stop tracking silently
      window.tabCemeteryStopped = true;
      cleanup();
    }
  }

  /**
   * Clean up event listeners and intervals
   */
  function cleanup() {
    // Prevent multiple cleanups
    if (window.tabCemeteryCleaned) {
      return;
    }
    window.tabCemeteryCleaned = true;

    try {
      if (urlCheckInterval) {
        clearInterval(urlCheckInterval);
        urlCheckInterval = null;
      }

      if (activityTimeout) {
        clearTimeout(activityTimeout);
        activityTimeout = null;
      }

      if (mouseMoveTimeout) {
        clearTimeout(mouseMoveTimeout);
        mouseMoveTimeout = null;
      }
    } catch (e) {
      // Ignore errors during cleanup
    }

    // Don't remove event listeners - let them naturally call reportActivity
    // which will check tabCemeteryStopped flag and return immediately
    // This prevents errors during listener removal
  }

  /**
   * Handle mouse movement with heavy debouncing
   * We only care if the mouse moves significantly, not every pixel
   */
  function handleMouseMove(event) {
    try {
      // Only report if mouse moved more than 50 pixels
      const deltaX = Math.abs(event.clientX - lastMousePosition.x);
      const deltaY = Math.abs(event.clientY - lastMousePosition.y);

      if (deltaX > 50 || deltaY > 50) {
        lastMousePosition = { x: event.clientX, y: event.clientY };

        if (mouseMoveTimeout) {
          clearTimeout(mouseMoveTimeout);
        }

        // Heavy debounce for mouse movement (2 seconds)
        mouseMoveTimeout = setTimeout(() => {
          reportActivity();
        }, 2000);
      }
    } catch (error) {
      // Extension context invalidated - stop tracking
      cleanup();
    }
  }

  /**
   * Handle user activity events with debouncing
   */
  function handleActivity(event) {
    try {
      // Clear existing timeout
      if (activityTimeout) {
        clearTimeout(activityTimeout);
      }

      // Set new timeout - only report if user stops interacting for 1 second
      activityTimeout = setTimeout(() => {
        reportActivity();
      }, ACTIVITY_DEBOUNCE_MS);
    } catch (error) {
      // Extension context invalidated - stop tracking
      cleanup();
    }
  }

  /**
   * Initialize event listeners
   */
  function initializeListeners() {
    // Add listeners for all user activity events
    USER_ACTIVITY_EVENTS.forEach(eventName => {
      if (eventName === 'mousemove') {
        // Mouse movement gets special handling with heavier debouncing
        document.addEventListener(eventName, handleMouseMove, { passive: true });
      } else {
        document.addEventListener(eventName, handleActivity, { passive: true });
      }
    });
  }

  /**
   * Keep content script alive and handle page navigations
   */
  // Handle SPA (Single Page App) navigation
  // Use interval instead of MutationObserver to avoid performance issues
  let lastUrl = location.href;
  urlCheckInterval = setInterval(() => {
    try {
      const url = location.href;
      if (url !== lastUrl) {
        lastUrl = url;
        // Page changed (SPA navigation), report activity
        reportActivity();
      }
    } catch (error) {
      // Extension context invalidated - stop tracking
      cleanup();
    }
  }, 1000); // Check every second

  // Global error handler to catch any extension context errors
  window.addEventListener('error', (event) => {
    const errorMsg = event.message || event.error?.message || '';
    if (errorMsg.includes('Extension context invalidated') ||
        errorMsg.includes('message port closed')) {
      window.tabCemeteryStopped = true;
      cleanup();
      // Try to prevent error from showing in console
      try {
        event.preventDefault();
      } catch (e) {}
    }
  }, true); // Use capture phase to catch errors early

  // Also handle unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason?.message || event.reason || '';
    if (typeof reason === 'string' && (
        reason.includes('Extension context invalidated') ||
        reason.includes('message port closed'))) {
      window.tabCemeteryStopped = true;
      cleanup();
      // Try to prevent error from showing in console
      try {
        event.preventDefault();
      } catch (e) {}
    }
  });

  // Initialize when page loads
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeListeners);
  } else {
    initializeListeners();
  }

  // DON'T report activity on script load - only report on actual user interaction
  // This prevents auto-refreshes from resetting the idle timer
})();
