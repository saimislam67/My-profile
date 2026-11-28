/**
 * js/projects.js
 * ─────────────────────────────────────────────────────────────
 * Dynamically renders:
 *  - Project filter buttons  (from unique categories in PROJECTS)
 *  - Project cards           (from PROJECTS data array)
 *  - Skills grid             (from SKILLS data array)
 *  - Research cards          (from RESEARCH data array)
 *  - Education timeline      (from EDUCATION data array)
 *  - Achievement cards       (from ACHIEVEMENTS data array)
 *  - Contact cards           (from CONTACT data array)
 *
 * Data sources: data/projects.js, data/skills.js, data/achievements.js
 * ─────────────────────────────────────────────────────────────
 */

(function RenderModule() {
  'use strict';

  /* ── HELPERS ─────────────────────────────────────────────── */

  function el(tag, className, html) {
    var elem = document.createElement(tag);
    if (className) elem.className = className;
    if (html)      elem.innerHTML = html;
    return elem;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    url = url.trim();
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:')) {
      return url;
    }
    return '';
  }

  function normalizeStatus(status) {
    if (!status) return '';
    var s = status.toLowerCase().replace(/\s+/g, '-');
    if (s === 'completed')   return 'completed';
    if (s === 'in-progress') return 'in-progress';
    if (s === 'planned')     return 'planned';
    return s;
  }


  /* ══════════════════════════════════════════════════════════
     1. SKILLS GRID
     ══════════════════════════════════════════════════════════ */
  function renderSkills() {
    var container = document.getElementById('skills-grid');
    if (!container) return;
    if (typeof SKILLS === 'undefined' || !SKILLS.length) {
      container.innerHTML = '<p class="placeholder-note" style="text-align:center;grid-column:1/-1;">Skills coming soon.</p>';
      return;
    }

    var fragment = document.createDocumentFragment();

    SKILLS.forEach(function (cat) {
      var card = el('div', 'skill-category-card reveal-fade');

      var titleEl = el('div', 'skill-category-title');
      titleEl.innerHTML =
        '<i data-lucide="' + escapeHtml(cat.icon || 'circle') + '"></i> ' +
        escapeHtml(cat.category);
      card.appendChild(titleEl);

      var tagsEl = el('div', 'skill-tags');
      (cat.skills || []).forEach(function (skill) {
        var tag = el('span', 'skill-tag', escapeHtml(skill));
        tagsEl.appendChild(tag);
      });

      card.appendChild(tagsEl);
      fragment.appendChild(card);
    });

    container.appendChild(fragment);
  }


  /* ══════════════════════════════════════════════════════════
     2. PROJECT FILTERS & CARDS
     ══════════════════════════════════════════════════════════ */
  var currentFilter = 'All';

  function getCategories() {
    var seen = {};
    var cats = ['All'];
    if (typeof PROJECTS !== 'undefined') {
      PROJECTS.forEach(function (p) {
        if (p.category && !seen[p.category]) {
          seen[p.category] = true;
          cats.push(p.category);
        }
      });
    }
    return cats;
  }

  function renderFilterButtons() {
    var container = document.getElementById('project-filters');
    if (!container) return;

    container.innerHTML = '';
    var categories = getCategories();
    var fragment   = document.createDocumentFragment();

    categories.forEach(function (cat) {
      var btn = el('button', 'filter-btn' + (cat === currentFilter ? ' active' : ''));
      btn.textContent = cat;
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', cat === currentFilter ? 'true' : 'false');
      btn.addEventListener('click', function () {
        currentFilter = cat;
        document.querySelectorAll('.filter-btn').forEach(function (b) {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
        renderProjectCards();
      });
      fragment.appendChild(btn);
    });

    container.appendChild(fragment);
  }

  function buildProjectCard(project) {
    var card = el('article', 'project-card reveal-up');
    card.setAttribute('data-category', escapeHtml(project.category || ''));

    /* ── Image / Placeholder ── */
    var imgUrl = project.image ? safeUrl(project.image) || project.image : '';
    if (imgUrl) {
      var img = document.createElement('img');
      img.src       = imgUrl;
      img.alt       = 'Screenshot of ' + escapeHtml(project.title);
      img.className = 'project-card-image';
      img.loading   = 'lazy';
      img.onerror   = function () {
        this.style.display = 'none';
        this.nextElementSibling && (this.nextElementSibling.style.display = 'flex');
      };
      card.appendChild(img);
    }

    /* Placeholder (always present, hidden if image exists) */
    var placeholder = el('div', 'project-card-image-placeholder');
    placeholder.style.display = imgUrl ? 'none' : 'flex';
    placeholder.innerHTML = '<i data-lucide="image" style="width:36px;height:36px;"></i>';
    card.appendChild(placeholder);

    /* ── Body ── */
    var body = el('div', 'project-card-body');

    /* Meta row */
    var meta = el('div', 'project-card-meta');
    if (project.category) {
      meta.appendChild(el('span', 'project-category-badge', escapeHtml(project.category)));
    }
    if (project.status) {
      var statusClass = 'project-status-badge status-' + normalizeStatus(project.status);
      meta.appendChild(el('span', statusClass, escapeHtml(project.status)));
    }
    body.appendChild(meta);

    /* Title */
    body.appendChild(el('h3', 'project-card-title', escapeHtml(project.title)));

    /* Description */
    if (project.description) {
      body.appendChild(el('p', 'project-card-description', escapeHtml(project.description)));
    }

    /* Tech tags */
    if (project.technologies && project.technologies.length) {
      var techList = el('div', 'project-tech-list');
      project.technologies.forEach(function (tech) {
        techList.appendChild(el('span', 'project-tech-tag', escapeHtml(tech)));
      });
      body.appendChild(techList);
    }

    /* Action buttons */
    var actions = el('div', 'project-card-actions');
    var githubUrl = safeUrl(project.github);
    var demoUrl   = safeUrl(project.demo);

    if (githubUrl) {
      var ghBtn = el('a', 'btn btn-ghost');
      ghBtn.href   = githubUrl;
      ghBtn.target = '_blank';
      ghBtn.rel    = 'noopener noreferrer';
      ghBtn.setAttribute('aria-label', 'View ' + escapeHtml(project.title) + ' on GitHub');
      ghBtn.innerHTML = '<i data-lucide="github"></i> GitHub';
      actions.appendChild(ghBtn);
    }

    if (demoUrl) {
      var demoBtn = el('a', 'btn btn-ghost');
      demoBtn.href   = demoUrl;
      demoBtn.target = '_blank';
      demoBtn.rel    = 'noopener noreferrer';
      demoBtn.setAttribute('aria-label', 'View live demo of ' + escapeHtml(project.title));
      demoBtn.innerHTML = '<i data-lucide="external-link"></i> Live Demo';
      actions.appendChild(demoBtn);
    }

    if (actions.children.length) {
      body.appendChild(actions);
    }

    card.appendChild(body);
    return card;
  }

  function renderProjectCards() {
    var container    = document.getElementById('projects-grid');
    var emptyMessage = document.getElementById('projects-empty');
    if (!container) return;

    container.innerHTML = '';

    var projects = typeof PROJECTS !== 'undefined' ? PROJECTS : [];
    var filtered = currentFilter === 'All'
      ? projects
      : projects.filter(function (p) { return p.category === currentFilter; });

    if (!filtered.length) {
      if (emptyMessage) emptyMessage.style.display = 'block';
      return;
    }

    if (emptyMessage) emptyMessage.style.display = 'none';

    var fragment = document.createDocumentFragment();
    filtered.forEach(function (project) {
      fragment.appendChild(buildProjectCard(project));
    });
    container.appendChild(fragment);

    /* Re-init Lucide icons for new elements */
    if (window.lucide) window.lucide.createIcons();

    /* Re-trigger scroll observer for new cards */
    if (window.observeRevealElements) window.observeRevealElements();
  }


  /* ══════════════════════════════════════════════════════════
     3. RESEARCH CARDS
     ══════════════════════════════════════════════════════════ */
  function renderResearch() {
    var container = document.getElementById('research-grid');
    if (!container) return;

    var items = typeof RESEARCH !== 'undefined' ? RESEARCH : [];
    if (!items.length) return;

    var fragment = document.createDocumentFragment();
    items.forEach(function (item) {
      var card = el('div', 'research-card reveal-up');

      var iconDiv = el('div', 'research-card-icon');
      iconDiv.innerHTML = '<i data-lucide="' + escapeHtml(item.icon || 'flask-conical') + '"></i>';
      card.appendChild(iconDiv);

      card.appendChild(el('h3', 'research-card-title', escapeHtml(item.title)));
      card.appendChild(el('p', 'research-card-desc', escapeHtml(item.description)));

      fragment.appendChild(card);
    });

    container.appendChild(fragment);
  }


  /* ══════════════════════════════════════════════════════════
     4. EDUCATION TIMELINE
     ══════════════════════════════════════════════════════════ */
  function renderEducation() {
    var container = document.getElementById('education-timeline');
    if (!container) return;

    var items = typeof EDUCATION !== 'undefined' ? EDUCATION : [];
    if (!items.length) return;

    var fragment = document.createDocumentFragment();
    items.forEach(function (item) {
      var timelineItem = el('div', 'timeline-item reveal-left');

      var dot = el('div', 'timeline-dot' + (item.current ? ' current' : ''));
      timelineItem.appendChild(dot);

      var card = el('div', 'timeline-card');

      card.appendChild(el('p', 'timeline-date', escapeHtml(item.date)));
      card.appendChild(el('p', 'timeline-institution', escapeHtml(item.institution)));
      card.appendChild(el('p', 'timeline-degree', escapeHtml(item.degree)));
      if (item.detail) {
        card.appendChild(el('p', 'timeline-detail', escapeHtml(item.detail)));
      }

      timelineItem.appendChild(card);
      fragment.appendChild(timelineItem);
    });

    container.appendChild(fragment);
  }


  /* ══════════════════════════════════════════════════════════
     5. ACHIEVEMENTS
     ══════════════════════════════════════════════════════════ */
  function renderAchievements() {
    var container    = document.getElementById('achievements-grid');
    var placeholder  = document.getElementById('achievements-placeholder');
    if (!container) return;

    var items = typeof ACHIEVEMENTS !== 'undefined' ? ACHIEVEMENTS : [];
    if (!items.length) {
      if (placeholder) placeholder.style.display = 'block';
      return;
    }

    if (placeholder) placeholder.style.display = 'none';

    var fragment = document.createDocumentFragment();
    items.forEach(function (item) {
      var card = el('div', 'achievement-card reveal-fade');

      var iconDiv = el('div', 'achievement-icon');
      iconDiv.innerHTML = '<i data-lucide="' + escapeHtml(item.icon || 'star') + '"></i>';
      card.appendChild(iconDiv);

      var body = el('div', 'achievement-body');
      body.appendChild(el('p', 'achievement-body-title', escapeHtml(item.title)));
      if (item.description) {
        body.appendChild(el('p', 'achievement-body-desc', escapeHtml(item.description)));
      }
      if (item.date) {
        body.appendChild(el('p', 'achievement-body-date', escapeHtml(item.date)));
      }

      card.appendChild(body);
      fragment.appendChild(card);
    });

    container.appendChild(fragment);
  }


  /* ══════════════════════════════════════════════════════════
     6. CONTACT CARDS
     ══════════════════════════════════════════════════════════ */
  function renderContact() {
    var container = document.getElementById('contact-cards');
    if (!container) return;

    var items = typeof CONTACT !== 'undefined' ? CONTACT : [];
    if (!items.length) return;

    var fragment = document.createDocumentFragment();
    items.forEach(function (item) {
      var href    = safeUrl(item.href) || '#';
      var isExt   = item.external;

      var card = document.createElement('a');
      card.className = 'contact-card reveal-up';
      card.href      = href;
      if (isExt) {
        card.target = '_blank';
        card.rel    = 'noopener noreferrer';
      }
      card.setAttribute('aria-label', escapeHtml(item.label));

      var iconDiv = el('div', 'contact-card-icon');
      iconDiv.innerHTML = '<i data-lucide="' + escapeHtml(item.icon || 'link') + '"></i>';
      card.appendChild(iconDiv);

      card.appendChild(el('span', 'contact-card-label', escapeHtml(item.label)));
      card.appendChild(el('span', 'contact-card-value', escapeHtml(item.value)));

      fragment.appendChild(card);
    });

    container.appendChild(fragment);
  }


  /* ══════════════════════════════════════════════════════════
     INIT — run on DOMContentLoaded
     ══════════════════════════════════════════════════════════ */
  document.addEventListener('DOMContentLoaded', function () {
    renderSkills();
    renderFilterButtons();
    renderProjectCards();
    renderResearch();
    renderEducation();
    renderAchievements();
    renderContact();

    /* Init Lucide icons after all dynamic content is in the DOM */
    if (window.lucide) {
      window.lucide.createIcons();
    } else {
      /* Lucide may load after DOMContentLoaded via defer; retry */
      window.addEventListener('load', function () {
        if (window.lucide) window.lucide.createIcons();
      });
    }
  });

})();
