(function PortfolioModule() {
  'use strict';

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    var node = document.createElement('i');
    node.setAttribute('data-lucide', name || 'circle');
    return node;
  }

  function safeLink(value) {
    try {
      var url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (_error) {
      return '';
    }
  }

  function safeImage(value) {
    if (typeof value === 'string' && /^\/uploads\/[a-f0-9-]+\.(jpg|png|webp|gif)$/i.test(value)) return value;
    return safeLink(value);
  }

  function addExternalLink(parent, href, label, iconName) {
    var safe = safeLink(href);
    if (!safe) return;
    var link = element('a', 'btn btn-ghost');
    link.href = safe;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.appendChild(icon(iconName));
    link.appendChild(document.createTextNode(' ' + label));
    parent.appendChild(link);
  }

  function renderProfile(profile) {
    if (!profile) return;
    document.title = profile.name + ' — Developer Portfolio';
    document.querySelector('meta[name="author"]').content = profile.name;
    document.getElementById('profile-name').textContent = profile.name;
    document.getElementById('footer-name').textContent = profile.name;
    document.getElementById('profile-introduction').textContent = profile.introduction;
    document.getElementById('profile-about').textContent = profile.about;
    document.getElementById('profile-academic').textContent = profile.academic_info;
    document.getElementById('profile-interests').textContent =
      'My current interests include web development, software engineering, and research.';

    var photo = document.querySelector('.about-image');
    var placeholder = document.querySelector('.about-image-placeholder');
    var photoUrl = safeImage(profile.image);
    if (photoUrl) {
      photo.src = photoUrl;
      photo.alt = 'Profile photo of ' + profile.name;
      photo.classList.remove('is-hidden');
      placeholder.classList.add('is-hidden');
      photo.addEventListener('error', function () {
        photo.classList.add('is-hidden');
        placeholder.classList.remove('is-hidden');
      }, { once: true });
    }

    document.querySelectorAll('[data-social]').forEach(function (link) {
      var type = link.getAttribute('data-social');
      var value = type === 'email' ? (profile.email ? 'mailto:' + profile.email : '') : profile[type];
      if (safeLink(value) || (type === 'email' && value.indexOf('mailto:') === 0)) {
        link.href = value;
        link.classList.remove('is-hidden');
      }
    });

    var contacts = document.getElementById('contact-cards');
    [
      { label: 'Email', value: profile.email, href: profile.email ? 'mailto:' + profile.email : '', icon: 'mail', external: false },
      { label: 'GitHub', value: profile.github, href: profile.github, icon: 'code-2', external: true },
      { label: 'LinkedIn', value: profile.linkedin, href: profile.linkedin, icon: 'external-link', external: true }
    ].forEach(function (item) {
      if (!item.value || (!safeLink(item.href) && !item.href.startsWith('mailto:'))) return;
      var card = element('a', 'contact-card reveal-up');
      card.href = item.href;
      if (item.external) {
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
      }
      card.appendChild(element('span', 'contact-card-icon'));
      card.firstChild.appendChild(icon(item.icon));
      card.appendChild(element('span', 'contact-card-label', item.label));
      card.appendChild(element('span', 'contact-card-value', item.value.replace(/^https?:\/\//, '')));
      contacts.appendChild(card);
    });
  }

  function renderSkills(groups) {
    var root = document.getElementById('skills-grid');
    groups.forEach(function (group) {
      var card = element('article', 'skill-category-card reveal-fade');
      var title = element('div', 'skill-category-title');
      title.appendChild(icon(group.icon));
      title.appendChild(document.createTextNode(' ' + group.category));
      card.appendChild(title);
      var tags = element('div', 'skill-tags');
      group.skills.forEach(function (skill) {
        tags.appendChild(element('span', 'skill-tag', skill));
      });
      card.appendChild(tags);
      root.appendChild(card);
    });
  }

  function renderProjects(projects) {
    var filters = document.getElementById('project-filters');
    var grid = document.getElementById('projects-grid');
    var empty = document.getElementById('projects-empty');
    var categories = ['All'].concat(Array.from(new Set(projects.map(function (p) { return p.category; }).filter(Boolean))));

    function show(category) {
      grid.replaceChildren();
      var visible = projects.filter(function (project) {
        return category === 'All' || project.category === category;
      });
      empty.classList.toggle('is-hidden', visible.length > 0);
      visible.forEach(function (project) {
        var card = element('article', 'project-card reveal-up');
        var imageUrl = safeImage(project.image);
        var placeholder = element('div', 'project-card-image-placeholder');
        placeholder.appendChild(icon('image'));
        if (imageUrl) {
          var image = element('img', 'project-card-image');
          image.src = imageUrl;
          image.alt = 'Screenshot of ' + project.title;
          image.loading = 'lazy';
          image.addEventListener('error', function () { image.replaceWith(placeholder); }, { once: true });
          card.appendChild(image);
        } else {
          card.appendChild(placeholder);
        }

        var body = element('div', 'project-card-body');
        var meta = element('div', 'project-card-meta');
        meta.appendChild(element('span', 'project-category-badge', project.category));
        if (project.status) {
          meta.appendChild(element('span', 'project-status-badge', project.status));
        }
        body.appendChild(meta);
        body.appendChild(element('h3', 'project-card-title', project.title));
        body.appendChild(element('p', 'project-card-description', project.description));
        var techList = element('div', 'project-tech-list');
        project.technologies.forEach(function (tech) {
          techList.appendChild(element('span', 'project-tech-tag', tech));
        });
        body.appendChild(techList);
        var actions = element('div', 'project-card-actions');
        addExternalLink(actions, project.github, 'GitHub', 'code-2');
        addExternalLink(actions, project.demo, 'Live Demo', 'external-link');
        if (actions.childElementCount) body.appendChild(actions);
        card.appendChild(body);
        grid.appendChild(card);
      });
      if (window.lucide) window.lucide.createIcons();
      if (window.observeRevealElements) window.observeRevealElements();
    }

    categories.forEach(function (category) {
      var button = element('button', 'filter-btn' + (category === 'All' ? ' active' : ''), category);
      button.type = 'button';
      button.setAttribute('aria-pressed', category === 'All' ? 'true' : 'false');
      button.addEventListener('click', function () {
        filters.querySelectorAll('.filter-btn').forEach(function (item) {
          item.classList.remove('active');
          item.setAttribute('aria-pressed', 'false');
        });
        button.classList.add('active');
        button.setAttribute('aria-pressed', 'true');
        show(category);
      });
      filters.appendChild(button);
    });
    show('All');
  }

  function renderEducation(entries) {
    var root = document.getElementById('education-timeline');
    entries.forEach(function (entry) {
      var item = element('div', 'timeline-item reveal-left');
      item.appendChild(element('div', 'timeline-dot' + (entry.current ? ' current' : '')));
      var card = element('div', 'timeline-card');
      card.appendChild(element('p', 'timeline-date', entry.date));
      card.appendChild(element('p', 'timeline-institution', entry.institution));
      card.appendChild(element('p', 'timeline-degree', entry.degree));
      if (entry.detail) card.appendChild(element('p', 'timeline-detail', entry.detail));
      item.appendChild(card);
      root.appendChild(item);
    });
  }

  function renderResearch(entries) {
    var root = document.getElementById('research-grid');
    var projectsAndInterests = entries.filter(function (entry) { return entry.type !== 'publication'; });
    projectsAndInterests.forEach(function (entry) {
      var card = element('article', 'research-card reveal-up');
      var iconBox = element('div', 'research-card-icon');
      iconBox.appendChild(icon(entry.icon));
      card.appendChild(iconBox);
      if (entry.type === 'project') {
        card.appendChild(element('span', 'research-entry-type', 'Research project'));
      }
      card.appendChild(element('h3', 'research-card-title', entry.title));
      card.appendChild(element('p', 'research-card-desc', entry.description));
      addExternalLink(card, entry.url, 'View project', 'external-link');
      root.appendChild(card);
    });

    var publications = entries.filter(function (entry) { return entry.type === 'publication'; });
    var publicationRoot = document.getElementById('publications-grid');
    var placeholder = document.getElementById('publications-placeholder');
    placeholder.classList.toggle('is-hidden', publications.length > 0);
    publications.forEach(function (entry) {
      var item = element('article', 'publication-entry');
      item.appendChild(element('h4', '', entry.title));
      if (entry.description) item.appendChild(element('p', '', entry.description));
      addExternalLink(item, entry.url, 'Read publication', 'external-link');
      publicationRoot.appendChild(item);
    });
  }

  function renderAchievements(entries) {
    var root = document.getElementById('achievements-grid');
    var empty = document.getElementById('achievements-placeholder');
    empty.classList.toggle('is-hidden', entries.length > 0);
    entries.forEach(function (entry) {
      var card = element('article', 'achievement-card reveal-fade');
      var iconBox = element('div', 'achievement-icon');
      iconBox.appendChild(icon(entry.icon));
      card.appendChild(iconBox);
      var body = element('div', 'achievement-body');
      body.appendChild(element('p', 'achievement-body-title', entry.title));
      if (entry.description) body.appendChild(element('p', 'achievement-body-desc', entry.description));
      if (entry.date) body.appendChild(element('p', 'achievement-body-date', entry.date));
      var certificateUrl = safeImage(entry.image);
      if (certificateUrl) {
        var certificate = element('a', 'achievement-certificate');
        certificate.href = certificateUrl;
        certificate.target = '_blank';
        certificate.rel = 'noopener noreferrer';
        var image = element('img');
        image.src = certificateUrl;
        image.alt = 'Certificate for ' + entry.title;
        image.loading = 'lazy';
        certificate.appendChild(image);
        body.appendChild(certificate);
      }
      card.appendChild(body);
      root.appendChild(card);
    });
  }

  function setupContactForm() {
    var form = document.getElementById('contact-form');
    var button = document.getElementById('contact-submit');
    var notice = document.getElementById('contact-notice');
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      var values = Object.fromEntries(new FormData(form).entries());
      if (values.name.trim().length < 2 || values.subject.trim().length < 3 || values.message.trim().length < 10) {
        notice.textContent = 'Please provide a longer name, subject, and message.';
        notice.className = 'form-notice error';
        return;
      }
      button.disabled = true;
      notice.textContent = 'Sending…';
      notice.className = 'form-notice';
      try {
        var csrfResponse = await fetch('/api/csrf');
        if (!csrfResponse.ok) throw new Error('Could not verify the contact request.');
        var csrf = await csrfResponse.json();
        var response = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.token },
          body: JSON.stringify(values)
        });
        var result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Message could not be sent.');
        form.reset();
        notice.textContent = 'Thanks — your message has been received.';
        notice.className = 'form-notice success';
      } catch (error) {
        notice.textContent = error.message || 'Message could not be sent. Please try again.';
        notice.className = 'form-notice error';
      } finally {
        button.disabled = false;
      }
    });
  }

  async function loadPortfolio() {
    try {
      var response = await fetch('/api/public');
      if (!response.ok) throw new Error('Portfolio data is temporarily unavailable.');
      var data = await response.json();
      renderProfile(data.profile);
      renderSkills(data.skills);
      renderProjects(data.projects);
      renderEducation(data.education);
      renderResearch(data.research);
      renderAchievements(data.achievements);
      if (window.lucide) window.lucide.createIcons();
      if (window.observeRevealElements) window.observeRevealElements();
    } catch (_error) {
      document.getElementById('projects-empty').textContent = 'Portfolio content could not be loaded. Please try again later.';
      document.getElementById('projects-empty').classList.remove('is-hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('footer-year').textContent = String(new Date().getFullYear());
    setupContactForm();
    loadPortfolio();
  });
})();
