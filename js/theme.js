/**
 * js/theme.js
 * ─────────────────────────────────────────────────────────────
 * Dark / Light theme toggle.
 * Persists preference in localStorage.
 * Runs before DOMContentLoaded to avoid flash of wrong theme.
 * ─────────────────────────────────────────────────────────────
 */

(function ThemeModule() {
  'use strict';

  const STORAGE_KEY = 'portfolio-theme';
  const DARK        = 'dark';
  const LIGHT       = 'light';

  /* Apply theme immediately (before paint) */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
  }

  function getStoredTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function getSystemTheme() {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? LIGHT : DARK;
  }

  /* Determine initial theme */
  const initialTheme = getStoredTheme() || getSystemTheme();
  applyTheme(initialTheme);

  /* Wire up the toggle button after DOM is ready */
  document.addEventListener('DOMContentLoaded', function () {
    const toggleBtn = document.getElementById('theme-toggle');
    if (!toggleBtn) return;

    toggleBtn.addEventListener('click', function () {
      const current = document.body.getAttribute('data-theme') || DARK;
      const next    = current === DARK ? LIGHT : DARK;
      applyTheme(next);
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
    });

    /* Sync if system preference changes */
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function (e) {
      if (!getStoredTheme()) {
        applyTheme(e.matches ? LIGHT : DARK);
      }
    });
  });
})();
