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

  var refreshInProgress = false;
  var lastManualRefreshAt = 0;
  var refreshButton;

  async function loadCodeforcesProfile(forceRefresh) {
    var loading = document.getElementById('codeforces-loading');
    var content = document.getElementById('codeforces-content');
    var error = document.getElementById('codeforces-error');

    if (refreshInProgress) return;
    refreshInProgress = true;
    if (refreshButton) refreshButton.disabled = true;

    try {
      var endpoint = forceRefresh ? '/api/codeforces?refresh=1' : '/api/codeforces';
      var response = await fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' });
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
      refreshInProgress = false;
      if (refreshButton) refreshButton.disabled = false;
      if (window.lucide) window.lucide.createIcons();
      if (window.observeRevealElements) window.observeRevealElements();
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    refreshButton = document.getElementById('codeforces-refresh');
    if (refreshButton) {
      refreshButton.addEventListener('click', function () {
        var now = Date.now();
        if (now - lastManualRefreshAt < 60000) return;
        lastManualRefreshAt = now;
        loadCodeforcesProfile(true);
      });
    }
    loadCodeforcesProfile(false);
    window.setInterval(function () {
      if (!refreshInProgress) loadCodeforcesProfile(false);
    }, 5 * 60 * 1000);
  });
})();
