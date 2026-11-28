/**
 * js/main.js
 * ─────────────────────────────────────────────────────────────
 * Top-level initialization and utility functions.
 * Runs last — all other modules are already loaded.
 *
 * Responsibilities:
 *  - Footer year
 *  - Lucide icon final pass
 *  - no-js class removal
 *  - Scroll-to-top (future)
 *  - Any global listeners that don't belong elsewhere
 * ─────────────────────────────────────────────────────────────
 */

(function MainModule() {
  'use strict';

  /* ── FOOTER YEAR ──────────────────────────────────────────── */
  function setFooterYear() {
    var el = document.getElementById('footer-year');
    if (el) el.textContent = new Date().getFullYear();
  }

  /* ── LUCIDE ICONS FINAL PASS ──────────────────────────────── */
  function initIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  /* ── REMOVE no-js CLASS ───────────────────────────────────── */
  document.documentElement.classList.remove('no-js');

  /* ── PAGE VISIBILITY — pause typed animation (future) ─────── */
  /* Placeholder for future enhancement */

  /* ── MARK STAGGER CONTAINERS ─────────────────────────────── */
  /* Apply stagger-children class to grids that should stagger */
  function markStaggerContainers() {
    var grids = [
      'skills-grid',
      'projects-grid',
      'research-grid',
      'achievements-grid',
      'contact-cards'
    ];
    grids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.add('stagger-children');
    });
  }

  /* ── EXTERNAL LINK SAFETY ─────────────────────────────────── */
  /* Ensure all external links have rel=noopener noreferrer */
  function secureExternalLinks() {
    document.querySelectorAll('a[target="_blank"]').forEach(function (link) {
      var rel = link.getAttribute('rel') || '';
      if (!rel.includes('noopener'))  rel += ' noopener';
      if (!rel.includes('noreferrer')) rel += ' noreferrer';
      link.setAttribute('rel', rel.trim());
    });
  }

  /* ── INIT ─────────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    setFooterYear();
    markStaggerContainers();

    /* Final icon pass after all dynamic content renders */
    setTimeout(function () {
      initIcons();
      secureExternalLinks();
    }, 50);
  });

  /* One more pass after everything is loaded (images, scripts) */
  window.addEventListener('load', function () {
    initIcons();
    secureExternalLinks();
  });

})();
