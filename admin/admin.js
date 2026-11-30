(function AdminApp() {
  'use strict';

  var csrfToken = '';
  var currentView = 'overview';
  var editingId = null;
  var content = document.getElementById('admin-content');
  var dashboardNotice = document.getElementById('dashboard-notice');

  var collections = {
    projects: {
      label: 'Projects',
      fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'description', label: 'Description', type: 'textarea', wide: true, required: true },
        { name: 'category', label: 'Category', required: true },
        { name: 'technologies', label: 'Technologies (comma separated)' },
        { name: 'github', label: 'GitHub URL', type: 'url' },
        { name: 'demo', label: 'Live demo URL', type: 'url' },
        { name: 'image', label: 'Screenshot URL' },
        { name: 'status', label: 'Status' },
        { name: 'published', label: 'Published', type: 'checkbox' },
        { name: 'featured', label: 'Featured', type: 'checkbox' }
      ],
      summary: function (item) { return item.category + (item.published ? ' · Published' : ' · Draft'); }
    },
    skills: {
      label: 'Skills',
      fields: [
        { name: 'name', label: 'Skill name', required: true },
        { name: 'category', label: 'Category', required: true },
        { name: 'icon', label: 'Icon name' },
        { name: 'sort_order', label: 'Display order', type: 'number' }
      ],
      summary: function (item) { return item.category; }
    },
    education: {
      label: 'Education',
      fields: [
        { name: 'institution', label: 'Institution', required: true },
        { name: 'degree', label: 'Program / degree', required: true },
        { name: 'date', label: 'Date or academic level' },
        { name: 'detail', label: 'Additional detail', type: 'textarea', wide: true },
        { name: 'current', label: 'Current education', type: 'checkbox' },
        { name: 'sort_order', label: 'Display order', type: 'number' }
      ],
      summary: function (item) { return item.degree; }
    },
    research: {
      label: 'Research',
      fields: [
        {
          name: 'type',
          label: 'Entry type',
          type: 'select',
          options: [
            { value: 'interest', label: 'Research interest' },
            { value: 'project', label: 'Research project' },
            { value: 'publication', label: 'Publication' }
          ]
        },
        { name: 'title', label: 'Title', required: true },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
        { name: 'icon', label: 'Icon name' },
        { name: 'url', label: 'Related URL', type: 'url' },
        { name: 'published', label: 'Published', type: 'checkbox' },
        { name: 'sort_order', label: 'Display order', type: 'number' }
      ],
      summary: function (item) {
        var type = { interest: 'Interest', project: 'Research project', publication: 'Publication' }[item.type] || 'Research';
        return type + (item.published ? ' · Published' : ' · Draft');
      }
    },
    achievements: {
      label: 'Achievements',
      fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
        { name: 'date', label: 'Date' },
        { name: 'icon', label: 'Icon name' },
        { name: 'image', label: 'Certificate image URL' },
        { name: 'published', label: 'Published', type: 'checkbox' }
      ],
      summary: function (item) { return (item.date || 'Achievement') + (item.published ? ' · Published' : ' · Draft'); }
    }
  };

  function node(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function notice(message, kind) {
    dashboardNotice.textContent = message || '';
    dashboardNotice.className = 'dashboard-notice' + (kind ? ' ' + kind : '');
  }

  async function request(url, options) {
    var config = options || {};
    config.headers = Object.assign({}, config.headers || {});
    if (config.body && !(config.body instanceof FormData)) config.headers['Content-Type'] = 'application/json';
    if (config.method && config.method !== 'GET') config.headers['X-CSRF-Token'] = csrfToken;
    var response = await fetch(url, config);
    var result = response.status === 204 ? {} : await response.json();
    if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
    return result;
  }

  async function deleteUploadedImage(url) {
    var match = /^\/uploads\/([a-f0-9-]{36}\.(jpg|png|webp|gif))$/i.exec(url || '');
    if (!match) return false;
    await request('/api/admin/upload/' + encodeURIComponent(match[1]), { method: 'DELETE' });
    return true;
  }

  async function refreshCsrf() {
    var response = await fetch('/api/csrf');
    if (!response.ok) throw new Error('Unable to verify this session.');
    csrfToken = (await response.json()).token;
  }

  function setAuthenticated(email) {
    document.getElementById('login-panel').classList.add('is-hidden');
    document.getElementById('dashboard').classList.remove('is-hidden');
    document.getElementById('admin-email').textContent = email;
  }

  function renderOverview() {
    request('/api/admin/overview').then(function (stats) {
      content.replaceChildren();
      var grid = node('div', 'stats');
      [
        ['Projects', stats.projects],
        ['Published', stats.published],
        ['Unread messages', stats.unreadMessages],
        ['All messages', stats.totalMessages]
      ].forEach(function (item) {
        var card = node('div', 'stat');
        card.appendChild(node('strong', '', String(item[1])));
        card.appendChild(node('span', 'muted', item[0]));
        grid.appendChild(card);
      });
      content.appendChild(grid);
      var note = node('p', 'muted');
      note.textContent = 'Manage your portfolio content from the sections above. New projects stay private until you publish them.';
      content.appendChild(note);
    }).catch(function (error) { notice(error.message, 'error'); });
  }

  function inputFor(field, value) {
    var wrapper = node('div', field.wide ? 'wide' : '');
    var id = 'field-' + field.name;
    if (field.type === 'checkbox') {
      var label = node('label', 'check-field');
      var checkbox = node('input');
      checkbox.type = 'checkbox';
      checkbox.name = field.name;
      checkbox.id = id;
      checkbox.checked = Boolean(value);
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(field.label));
      wrapper.appendChild(label);
      return wrapper;
    }
    var label = node('label', '', field.label);
    label.htmlFor = id;
    wrapper.appendChild(label);
    var input;
    if (field.type === 'textarea') {
      input = node('textarea');
    } else if (field.type === 'select') {
      input = node('select');
      field.options.forEach(function (option) {
        var optionNode = node('option', '', option.label);
        optionNode.value = option.value;
        input.appendChild(optionNode);
      });
    } else {
      input = node('input');
      input.type = field.type || 'text';
    }
    input.id = id;
    input.name = field.name;
    input.value = field.name === 'technologies' && Array.isArray(value) ? value.join(', ') : (value || '');
    input.required = Boolean(field.required);
    if (field.type === 'number') input.min = '0';
    wrapper.appendChild(input);
    return wrapper;
  }

  function collectionForm(name, definition, item) {
    var form = node('form', 'panel');
    form.id = 'entry-form';
    form.appendChild(node('h2', '', (item ? 'Edit ' : 'Add ') + definition.label.replace(/s$/, '')));
    form.appendChild(node('p', 'muted', 'Changes are saved to the portfolio database.'));
    var fields = node('div', 'form-grid');
    definition.fields.forEach(function (field) {
      fields.appendChild(inputFor(field, item ? item[field.name] : ''));
    });
    form.appendChild(fields);
    if (name === 'projects' || name === 'achievements') {
      var isCertificate = name === 'achievements';
      var imageUrlForDelete = item ? item.image : '';
      var uploadLabel = node('label', '', (isCertificate ? 'Upload certificate image' : 'Upload project screenshot') + ' (JPG, PNG, WebP, or GIF; max 5 MB)');
      var upload = node('input');
      upload.type = 'file';
      upload.accept = 'image/jpeg,image/png,image/webp,image/gif';
      upload.id = 'project-image-upload';
      uploadLabel.appendChild(upload);
      form.appendChild(uploadLabel);
      var deleteImage = node('button', 'quiet-button', 'Delete unused uploaded image');
      deleteImage.type = 'button';
      deleteImage.addEventListener('click', async function () {
        var imageUrl = imageUrlForDelete || form.elements.image.value.trim();
        try {
          if (!await deleteUploadedImage(imageUrl)) {
            notice('Choose an uploaded image URL first.', 'error');
            return;
          }
          if (form.elements.image.value.trim() === imageUrl) form.elements.image.value = '';
          imageUrlForDelete = '';
          notice('Uploaded image deleted.', 'success');
        } catch (error) { notice(error.message, 'error'); }
      });
      form.appendChild(deleteImage);
      upload.addEventListener('change', async function () {
        if (!upload.files.length) return;
        try {
          var data = new FormData();
          data.append('image', upload.files[0]);
          var result = await request('/api/admin/upload', { method: 'POST', body: data });
          form.elements.image.value = result.url;
          imageUrlForDelete = result.url;
          notice('Image uploaded. Save the entry to keep this image URL.', 'success');
        } catch (error) { notice(error.message, 'error'); }
      });
    }
    var actions = node('div', 'form-buttons');
    var save = node('button', 'primary-button', item ? 'Save changes' : 'Add entry');
    save.type = 'submit';
    actions.appendChild(save);
    if (item) {
      var cancel = node('button', 'quiet-button', 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', function () { editingId = null; renderCollection(name); });
      actions.appendChild(cancel);
    }
    form.appendChild(actions);
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var data = {};
      definition.fields.forEach(function (field) {
        var control = form.elements[field.name];
        data[field.name] = field.type === 'checkbox' ? control.checked :
          field.type === 'number' ? Number(control.value || 0) : control.value.trim();
      });
      if (name === 'projects') {
        data.technologies = data.technologies.split(',').map(function (value) { return value.trim(); }).filter(Boolean);
      }
      save.disabled = true;
      try {
        await request('/api/admin/' + name + (item ? '/' + item.id : ''), {
          method: item ? 'PUT' : 'POST',
          body: JSON.stringify(data)
        });
        editingId = null;
        var oldImage = item && item.image && item.image !== data.image ? item.image : '';
        if (oldImage) {
          try {
            var deleted = await deleteUploadedImage(oldImage);
            notice(deleted ? 'Saved successfully. The previous unused image was deleted.' : 'Saved successfully.', 'success');
          } catch (_error) {
            notice('Saved successfully. The previous image was retained because it is still referenced or could not be deleted.', 'warning');
          }
        } else {
          notice('Saved successfully.', 'success');
        }
        renderCollection(name);
      } catch (error) {
        notice(error.message, 'error');
      } finally {
        save.disabled = false;
      }
    });
    return form;
  }

  async function renderCollection(name) {
    var definition = collections[name];
    try {
      var rows = await request('/api/admin/' + name);
      content.replaceChildren();
      var layout = node('div', 'editor-layout');
      var list = node('div', 'entry-list');
      if (!rows.length) list.appendChild(node('p', 'muted', 'No entries yet. Add one using the form.'));
      rows.forEach(function (item) {
        var entry = node('article', 'entry');
        var detail = node('div');
        detail.appendChild(node('h3', 'entry-title', item.title || item.name || item.institution));
        detail.appendChild(node('p', 'entry-meta', definition.summary(item)));
        var actions = node('div', 'entry-actions');
        var edit = node('button', 'list-action', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', function () { editingId = item.id; renderCollection(name); });
        var remove = node('button', 'list-action danger-button', 'Delete');
        remove.type = 'button';
        remove.addEventListener('click', async function () {
          if (!window.confirm('Delete this entry? This cannot be undone.')) return;
          try {
            await request('/api/admin/' + name + '/' + item.id, { method: 'DELETE' });
            var oldImage = item.image || '';
            if (oldImage) {
              try {
                var deleted = await deleteUploadedImage(oldImage);
                notice(deleted ? 'Entry deleted and its unused image was removed.' : 'Entry deleted.', 'success');
              } catch (_error) {
                notice('Entry deleted. Its image was retained because it is still referenced or could not be deleted.', 'warning');
              }
            } else {
              notice('Entry deleted.', 'success');
            }
            renderCollection(name);
          } catch (error) { notice(error.message, 'error'); }
        });
        actions.appendChild(edit);
        actions.appendChild(remove);
        entry.appendChild(detail);
        entry.appendChild(actions);
        list.appendChild(entry);
      });
      layout.appendChild(list);
      layout.appendChild(collectionForm(name, definition, rows.find(function (item) { return item.id === editingId; })));
      content.appendChild(layout);
    } catch (error) { notice(error.message, 'error'); }
  }

  async function renderProfile() {
    try {
      var profile = await request('/api/admin/profile');
      content.replaceChildren();
      var form = node('form', 'panel');
      form.appendChild(node('h2', '', 'Manage profile'));
      form.appendChild(node('p', 'muted', 'Only enter contact details and social links you want visitors to see.'));
      var fields = [
        { name: 'name', label: 'Name', required: true },
        { name: 'introduction', label: 'Introduction', type: 'textarea', wide: true },
        { name: 'about', label: 'About me', type: 'textarea', wide: true },
        { name: 'academic_info', label: 'Academic information', type: 'textarea', wide: true },
        { name: 'email', label: 'Public email', type: 'email' },
        { name: 'github', label: 'GitHub URL', type: 'url' },
        { name: 'linkedin', label: 'LinkedIn URL', type: 'url' },
        { name: 'image', label: 'Profile image URL', wide: true }
      ];
      var grid = node('div', 'form-grid');
      fields.forEach(function (field) { grid.appendChild(inputFor(field, profile[field.name])); });
      form.appendChild(grid);
      var uploadLabel = node('label', '', 'Upload profile photo (JPG, PNG, WebP, or GIF; max 5 MB)');
      var upload = node('input');
      var imageUrlForDelete = profile.image || '';
      upload.type = 'file';
      upload.accept = 'image/jpeg,image/png,image/webp,image/gif';
      uploadLabel.appendChild(upload);
      form.appendChild(uploadLabel);
      var deleteImage = node('button', 'quiet-button', 'Delete unused uploaded image');
      deleteImage.type = 'button';
      deleteImage.addEventListener('click', async function () {
        var imageUrl = imageUrlForDelete || form.elements.image.value.trim();
        try {
          if (!await deleteUploadedImage(imageUrl)) {
            notice('Choose an uploaded image URL first.', 'error');
            return;
          }
          if (form.elements.image.value.trim() === imageUrl) form.elements.image.value = '';
          imageUrlForDelete = '';
          notice('Uploaded image deleted.', 'success');
        } catch (error) { notice(error.message, 'error'); }
      });
      form.appendChild(deleteImage);
      upload.addEventListener('change', async function () {
        if (!upload.files.length) return;
        try {
          var data = new FormData();
          data.append('image', upload.files[0]);
          var result = await request('/api/admin/upload', { method: 'POST', body: data });
          form.elements.image.value = result.url;
          imageUrlForDelete = result.url;
          notice('Image uploaded. Save your profile to apply it.', 'success');
        } catch (error) { notice(error.message, 'error'); }
      });
      var save = node('button', 'primary-button profile-save-button', 'Save profile');
      save.type = 'submit';
      form.appendChild(save);
      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        var data = {};
        fields.forEach(function (field) { data[field.name] = form.elements[field.name].value.trim(); });
        save.disabled = true;
        try {
          await request('/api/admin/profile', { method: 'PUT', body: JSON.stringify(data) });
          if (profile.image && profile.image !== data.image) {
            try {
              var deleted = await deleteUploadedImage(profile.image);
              notice(deleted ? 'Profile saved. The previous unused image was deleted.' : 'Profile saved.', 'success');
            } catch (_error) {
              notice('Profile saved. The previous image was retained because it is still referenced or could not be deleted.', 'warning');
            }
          } else {
            notice('Profile saved.', 'success');
          }
        } catch (error) { notice(error.message, 'error'); }
        finally { save.disabled = false; }
      });
      content.appendChild(form);
    } catch (error) { notice(error.message, 'error'); }
  }

  function closeModal() {
    var modal = document.querySelector('.message-modal');
    if (modal) modal.remove();
  }

  async function renderMessages() {
    try {
      var messages = await request('/api/admin/messages');
      content.replaceChildren();
      if (!messages.length) {
        content.appendChild(node('div', 'panel muted', 'No messages received yet.'));
        updateUnread(0);
        return;
      }
      var unread = messages.filter(function (message) { return !message.is_read; }).length;
      updateUnread(unread);
      messages.forEach(function (message) {
        var entry = node('article', 'entry' + (message.is_read ? '' : ' unread'));
        var detail = node('div');
        detail.appendChild(node('h3', 'entry-title', message.subject));
        detail.appendChild(node('p', 'entry-meta', message.name + ' · ' + message.email + ' · ' + new Date(message.created_at + 'Z').toLocaleString()));
        var actions = node('div', 'entry-actions');
        var read = node('button', 'list-action', 'Read');
        read.type = 'button';
        read.addEventListener('click', async function () {
          var modal = node('div', 'message-modal');
          modal.addEventListener('click', function (event) { if (event.target === modal) closeModal(); });
          var article = node('article');
          article.appendChild(node('h2', '', message.subject));
          article.appendChild(node('p', 'muted', message.name + ' · ' + message.email + ' · ' + new Date(message.created_at + 'Z').toLocaleString()));
          article.appendChild(node('p', 'message-body', message.message));
          var close = node('button', 'quiet-button', 'Close');
          close.type = 'button';
          close.addEventListener('click', closeModal);
          var reply = node('a', 'list-action', 'Reply by email');
          reply.href = 'mailto:' + encodeURIComponent(message.email) + '?subject=' + encodeURIComponent('Re: ' + message.subject);
          article.appendChild(close);
          article.appendChild(reply);
          modal.appendChild(article);
          document.body.appendChild(modal);
          if (!message.is_read) {
            try {
              await request('/api/admin/messages/' + message.id, { method: 'PATCH', body: JSON.stringify({ is_read: true }) });
              message.is_read = 1;
              entry.classList.remove('unread');
              updateUnread(messages.filter(function (item) { return !item.is_read; }).length);
            } catch (error) { notice(error.message, 'error'); }
          }
        });
        var toggle = node('button', 'list-action', message.is_read ? 'Mark unread' : 'Mark read');
        toggle.type = 'button';
        toggle.addEventListener('click', async function () {
          try {
            await request('/api/admin/messages/' + message.id, {
              method: 'PATCH',
              body: JSON.stringify({ is_read: !message.is_read })
            });
            renderMessages();
          } catch (error) { notice(error.message, 'error'); }
        });
        var remove = node('button', 'list-action danger-button', 'Delete');
        remove.type = 'button';
        remove.addEventListener('click', async function () {
          if (!window.confirm('Delete this message? This cannot be undone.')) return;
          try {
            await request('/api/admin/messages/' + message.id, { method: 'DELETE' });
            notice('Message deleted.', 'success');
            renderMessages();
          } catch (error) { notice(error.message, 'error'); }
        });
        actions.appendChild(read);
        actions.appendChild(toggle);
        actions.appendChild(remove);
        entry.appendChild(detail);
        entry.appendChild(actions);
        content.appendChild(entry);
      });
    } catch (error) { notice(error.message, 'error'); }
  }

  function updateUnread(count) {
    document.getElementById('unread-count').textContent = count ? '(' + count + ')' : '';
  }

  function showView(name) {
    currentView = name;
    editingId = null;
    notice('');
    document.querySelectorAll('.sidebar-link').forEach(function (button) {
      button.classList.toggle('active', button.dataset.view === name);
    });
    var titles = {
      overview: 'Overview',
      profile: 'Profile',
      projects: 'Projects',
      skills: 'Skills',
      education: 'Education',
      research: 'Research',
      achievements: 'Achievements',
      messages: 'Messages'
    };
    document.getElementById('dashboard-title').textContent = titles[name] || 'Dashboard';
    if (name === 'overview') renderOverview();
    else if (name === 'profile') renderProfile();
    else if (name === 'messages') renderMessages();
    else renderCollection(name);
  }

  document.getElementById('login-form').addEventListener('submit', async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    var message = document.getElementById('login-notice');
    var button = form.querySelector('button');
    button.disabled = true;
    message.textContent = '';
    try {
      await refreshCsrf();
      var result = await request('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: form.elements.email.value, password: form.elements.password.value })
      });
      csrfToken = result.csrfToken;
      window.location.assign('/admin');
    } catch (error) {
      message.textContent = error.message;
      message.className = 'notice error';
    } finally { button.disabled = false; }
  });

  document.querySelectorAll('.sidebar-link').forEach(function (button) {
    button.addEventListener('click', function () { showView(button.dataset.view); });
  });

  document.getElementById('logout-button').addEventListener('click', async function () {
    try {
      await request('/api/admin/logout', { method: 'POST', body: '{}' });
      window.location.reload();
    } catch (error) { notice(error.message, 'error'); }
  });

  async function initialize() {
    try {
      await refreshCsrf();
      var session = await request('/api/admin/session');
      if (session.authenticated) {
        if (window.location.pathname === '/admin/login') {
          window.location.replace('/admin');
          return;
        }
        setAuthenticated(session.email);
        showView('overview');
      } else if (window.location.pathname !== '/admin/login') {
        window.location.replace('/admin/login');
      }
    } catch (error) {
      document.getElementById('login-notice').textContent = error.message;
    }
  }
  initialize();
})();
