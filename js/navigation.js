/**
 * js/navigation.js
 * ─────────────────────────────────────────────────────────────
 * Handles:
 *  - Sticky nav background on scroll
 *  - Active nav link based on current section in viewport
 *  - Mobile hamburger menu open/close
 *  - Smooth scroll for all anchor links
 *  - Keyboard accessibility (Escape to close menu)
 * ─────────────────────────────────────────────────────────────
 */

(function NavigationModule() {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {

    const navHeader    = document.getElementById('nav-header');
    const navLinks     = document.getElementById('nav-links');
    const navOverlay   = document.getElementById('nav-overlay');
    const hamburger    = document.getElementById('nav-hamburger');
    const allNavLinks  = document.querySelectorAll('.nav-link');
    const sections     = document.querySelectorAll('section[id]');

    /* ── 1. NAV SCROLL BACKGROUND ─────────────────────────── */
    function updateNavBackground() {
      if (window.scrollY > 24) {
        navHeader.classList.add('scrolled');
      } else {
        navHeader.classList.remove('scrolled');
      }
    }

    window.addEventListener('scroll', updateNavBackground, { passive: true });
    updateNavBackground(); // run on load


    /* ── 2. ACTIVE SECTION INDICATOR ─────────────────────── */
    const navHeight = parseInt(getComputedStyle(document.documentElement)
      .getPropertyValue('--nav-height'), 10) || 64;

    function getActiveSection() {
      let active = null;
      sections.forEach(function (section) {
        const rect = section.getBoundingClientRect();
        // Section is "active" when its top is within the top half of the viewport
        if (rect.top <= navHeight + 60 && rect.bottom > navHeight) {
          active = section.getAttribute('id');
        }
      });
      return active;
    }

    function updateActiveLink() {
      const active = getActiveSection();
      allNavLinks.forEach(function (link) {
        const section = link.getAttribute('data-section');
        if (section === active) {
          link.classList.add('active');
          link.setAttribute('aria-current', 'page');
        } else {
          link.classList.remove('active');
          link.removeAttribute('aria-current');
        }
      });
    }

    window.addEventListener('scroll', updateActiveLink, { passive: true });
    updateActiveLink();


    /* ── 3. MOBILE MENU ───────────────────────────────────── */
    function openMenu() {
      navLinks.classList.add('open');
      navOverlay.classList.add('visible');
      navOverlay.setAttribute('aria-hidden', 'false');
      hamburger.classList.add('open');
      hamburger.setAttribute('aria-expanded', 'true');
      document.body.style.overflow = 'hidden';
    }

    function closeMenu() {
      navLinks.classList.remove('open');
      navOverlay.classList.remove('visible');
      navOverlay.setAttribute('aria-hidden', 'true');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }

    if (hamburger) {
      hamburger.addEventListener('click', function () {
        const isOpen = navLinks.classList.contains('open');
        isOpen ? closeMenu() : openMenu();
      });
    }

    if (navOverlay) {
      navOverlay.addEventListener('click', closeMenu);
    }

    /* Close menu when a link is clicked (mobile) */
    allNavLinks.forEach(function (link) {
      link.addEventListener('click', closeMenu);
    });

    /* Escape key closes menu */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenu();
    });


    /* ── 4. SMOOTH SCROLL for all hash links ─────────────── */
    document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
      anchor.addEventListener('click', function (e) {
        const target = document.querySelector(this.getAttribute('href'));
        if (!target) return;
        e.preventDefault();
        const top = target.getBoundingClientRect().top + window.scrollY - navHeight;
        window.scrollTo({ top: top, behavior: 'smooth' });
      });
    });

  }); // end DOMContentLoaded
})();
