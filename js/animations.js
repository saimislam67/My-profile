/**
 * js/animations.js
 * ─────────────────────────────────────────────────────────────
 * Scroll-based reveal animations using IntersectionObserver
 * + GSAP for hero entrance and staggered children.
 *
 * Strategy:
 *  - Hero entrance: GSAP timeline (runs once on load)
 *  - Scroll reveals: IntersectionObserver (lightweight, no GSAP needed)
 *  - Stagger children: IntersectionObserver + inline transition-delay
 *  - All effects respect prefers-reduced-motion
 * ─────────────────────────────────────────────────────────────
 */

(function AnimationsModule() {
  'use strict';

  var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── TYPED TEXT for hero subtitle ─────────────────────────── */
  var typedStrings = [
    'CSE Student @ CUET',
    'C/C++ Programmer',
    'JavaScript Developer',
    'Web Enthusiast',
    'Future Software Engineer'
  ];

  function startTyped() {
    var el     = document.getElementById('typed-text');
    if (!el) return;

    var strIdx  = 0;
    var charIdx = 0;
    var deleting = false;
    var pauseMs  = 1600;
    var typeMs   = 80;
    var deleteMs = 40;

    function tick() {
      var current = typedStrings[strIdx];

      if (!deleting) {
        charIdx++;
        el.textContent = current.slice(0, charIdx);
        if (charIdx === current.length) {
          deleting = true;
          setTimeout(tick, pauseMs);
          return;
        }
      } else {
        charIdx--;
        el.textContent = current.slice(0, charIdx);
        if (charIdx === 0) {
          deleting = false;
          strIdx = (strIdx + 1) % typedStrings.length;
        }
      }

      var delay = deleting ? deleteMs : typeMs;
      setTimeout(tick, delay);
    }

    tick();
  }


  /* ── GSAP HERO ENTRANCE ───────────────────────────────────── */
  function animateHeroGSAP() {
    if (typeof gsap === 'undefined') return;

    gsap.registerPlugin(typeof ScrollTrigger !== 'undefined' ? ScrollTrigger : {});

    var elements = document.querySelectorAll('.hero-content .reveal-up');
    if (!elements.length) return;

    gsap.set(elements, { opacity: 0, y: 24 });
    gsap.to(elements, {
      opacity:  1,
      y:        0,
      duration: 0.65,
      stagger:  0.12,
      ease:     'power2.out',
      clearProps: 'will-change',
      onComplete: function () {
        elements.forEach(function (el) { el.classList.add('animated'); });
      }
    });
  }

  /* Fallback hero reveal (no GSAP) */
  function animateHeroCSS() {
    var elements = document.querySelectorAll('.hero-content .reveal-up');
    elements.forEach(function (el, i) {
      setTimeout(function () {
        el.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
        el.classList.add('in-view');
      }, i * 110);
    });
  }


  /* ── INTERSECTION OBSERVER for scroll reveals ─────────────── */
  var observer;

  function createObserver() {
    if (!('IntersectionObserver' in window)) {
      /* Fallback: show everything immediately */
      document.querySelectorAll('.reveal-up, .reveal-fade, .reveal-left, .reveal-right')
        .forEach(function (el) { el.classList.add('in-view'); });
      return;
    }

    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in-view');
        entry.target.classList.add('animated');
        observer.unobserve(entry.target);
      });
    }, {
      rootMargin: '-40px 0px -40px 0px',
      threshold:  0.08
    });
  }

  function observeRevealElements() {
    if (!observer) return;
    var elements = document.querySelectorAll(
      '.reveal-up:not(.animated), .reveal-fade:not(.animated), ' +
      '.reveal-left:not(.animated), .reveal-right:not(.animated)'
    );
    elements.forEach(function (el) { observer.observe(el); });
  }

  /* Expose for projects.js to call after dynamic render */
  window.observeRevealElements = observeRevealElements;


  /* ── STAGGERED CHILDREN ───────────────────────────────────── */
  var staggerObserver;

  function observeStaggerContainers() {
    if (!('IntersectionObserver' in window)) return;

    staggerObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;

        var parent = entry.target;
        var children = Array.from(parent.children);

        children.forEach(function (child, i) {
          child.style.transitionDelay = (i * 60) + 'ms';
        });
        parent.classList.add('in-view');
        staggerObserver.unobserve(parent);
      });
    }, {
      rootMargin: '-40px 0px',
      threshold:  0.05
    });

    document.querySelectorAll('.stagger-children').forEach(function (el) {
      staggerObserver.observe(el);
    });
  }


  /* ── GSAP SCROLL TRIGGER (subtle section reveals) ─────────── */
  function setupScrollTrigger() {
    if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') return;
    gsap.registerPlugin(ScrollTrigger);

    /* Project cards stagger within the grid */
    ScrollTrigger.batch('.projects-grid .project-card', {
      onEnter: function (batch) {
        gsap.fromTo(batch,
          { opacity: 0, y: 32 },
          {
            opacity: 1, y: 0,
            stagger: 0.08,
            duration: 0.55,
            ease: 'power2.out',
            clearProps: 'will-change',
            onComplete: function () {
              batch.forEach(function (el) { el.classList.add('animated'); });
            }
          }
        );
      },
      once: true,
      start: 'top 90%'
    });

    /* Skills category stagger */
    ScrollTrigger.batch('.skill-category-card', {
      onEnter: function (batch) {
        gsap.fromTo(batch,
          { opacity: 0 },
          { opacity: 1, stagger: 0.07, duration: 0.5, ease: 'power1.out' }
        );
      },
      once: true,
      start: 'top 90%'
    });
  }


  /* ── INIT ─────────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {

    /* Start typed text regardless of motion preference */
    startTyped();

    if (prefersReducedMotion) {
      /* Show everything immediately — no animations */
      document.querySelectorAll(
        '.reveal-up, .reveal-fade, .reveal-left, .reveal-right'
      ).forEach(function (el) {
        el.classList.add('in-view', 'animated');
      });
      return;
    }

    /* Hero entrance */
    if (typeof gsap !== 'undefined') {
      animateHeroGSAP();
    } else {
      /* Wait for GSAP to load (it's deferred) */
      window.addEventListener('load', function () {
        if (typeof gsap !== 'undefined') {
          animateHeroGSAP();
        } else {
          animateHeroCSS();
        }
      });
      /* Animate immediately in CSS as well (won't double-fire) */
      animateHeroCSS();
    }

    /* Set up observers */
    createObserver();
    observeRevealElements();
    observeStaggerContainers();

    /* GSAP ScrollTrigger after full page load */
    window.addEventListener('load', function () {
      setupScrollTrigger();
    });

  });

})();
