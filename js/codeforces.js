(function CodeforcesModule() {
  'use strict';

  function text(id, value) {
    var element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function displayValue(value) {
    return value === null || value === undefined || value === ''
      ? 'Unavailable'
      : String(value);
  }

  function safeProfileUrl(value, username) {
    try {
      var url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'codeforces.com') throw new Error('Invalid profile URL');
      return url.href;
    } catch (_error) {
      return 'https://codeforces.com/profile/' + encodeURIComponent(username || 'Thorfin00');
    }
  }

  async function loadCodeforcesProfile() {
    var loading = document.getElementById('codeforces-loading');
    var content = document.getElementById('codeforces-content');
    var error = document.getElementById('codeforces-error');

    try {
      var response = await fetch('/api/codeforces', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Codeforces data is unavailable.');
      var data = await response.json();

      text('codeforces-username', displayValue(data.username));
      text('codeforces-rating', displayValue(data.rating));
      text('codeforces-max-rating', displayValue(data.maxRating));
      text('codeforces-rank', displayValue(data.rank));
      text('codeforces-max-rank', displayValue(data.maxRank));
      text('codeforces-solved', displayValue(data.solvedProblems));

      var profileLink = document.getElementById('codeforces-profile-link');
      profileLink.href = safeProfileUrl(data.profileUrl, data.username);

      loading.classList.add('is-hidden');
      if (data.unavailable) {
        error.classList.remove('is-hidden');
      } else {
        content.classList.remove('is-hidden');
        error.classList.add('is-hidden');
      }
    } catch (_error) {
      loading.classList.add('is-hidden');
      content.classList.add('is-hidden');
      error.classList.remove('is-hidden');
    } finally {
      if (window.lucide) window.lucide.createIcons();
      if (window.observeRevealElements) window.observeRevealElements();
    }
  }

  document.addEventListener('DOMContentLoaded', loadCodeforcesProfile);
})();
