'use strict';

const CODEFORCES_HANDLE = 'Thorfin00';
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;
const SUBMISSION_PAGE_SIZE = 10000;

function createCodeforcesService(options = {}) {
  const handle = String(options.handle || process.env.CODEFORCES_HANDLE || CODEFORCES_HANDLE).trim();
  const profileUrl = `https://codeforces.com/profile/${encodeURIComponent(handle)}`;
  const cacheTtlMs = Number.isInteger(options.cacheTtlMs) ? options.cacheTtlMs : CACHE_TTL_MS;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  let cache = null;

  function countSolvedProblems(submissions) {
    if (!Array.isArray(submissions)) return null;
    const solved = new Set();
    submissions.forEach((submission) => {
      if (!submission || submission.verdict !== 'OK' || !submission.problem) return;
      const contestId = submission.problem.contestId;
      const problemIndex = submission.problem.index;
      if (contestId !== undefined && problemIndex) {
        solved.add(`${contestId}-${problemIndex}`);
      }
    });
    return solved.size;
  }

  async function fetchJson(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'Saim-Islam-Portfolio/1.0' }
      });
      if (!response.ok) {
        const error = new Error(`Codeforces API returned HTTP ${response.status}.`);
        error.code = response.status === 429 ? 'CODEFORCES_RATE_LIMITED' : 'CODEFORCES_HTTP_ERROR';
        throw error;
      }
      const body = await response.json();
      if (!body || body.status !== 'OK') {
        const error = new Error('Codeforces API returned an unsuccessful response.');
        error.code = 'CODEFORCES_API_ERROR';
        throw error;
      }
      return body.result;
    } catch (error) {
      if (error.name === 'AbortError') {
        const timeoutError = new Error('Codeforces API request timed out.');
        timeoutError.code = 'CODEFORCES_TIMEOUT';
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function fetchAllSubmissions() {
    const submissions = [];
    let from = 1;
    let previousPageKeys = '';

    while (true) {
      const page = await fetchJson(
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=${from}&count=${SUBMISSION_PAGE_SIZE}`
      );
      if (!Array.isArray(page)) throw new Error('Codeforces API returned an invalid submissions response.');
      const pageKeys = page.map((submission) =>
        `${submission && submission.creationTime || ''}:${submission && submission.problem && submission.problem.contestId || ''}:${submission && submission.problem && submission.problem.index || ''}`
      ).join('|');
      if (pageKeys && pageKeys === previousPageKeys) break;
      previousPageKeys = pageKeys;
      submissions.push(...page);
      if (page.length < SUBMISSION_PAGE_SIZE) break;
      from += page.length;
    }

    return submissions;
  }

  async function load(options = {}) {
    const now = Date.now();
    if (!options.forceRefresh && cache && now < cache.expiresAt) return cache.value;

    let users = [];
    let submissions = null;
    let unavailable = false;

    try {
      users = await fetchJson(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`);
    } catch (_error) {
      unavailable = true;
    }

    if (!unavailable) {
      try {
        submissions = await fetchAllSubmissions();
      } catch (_error) {
        submissions = null;
      }
    }

    const user = Array.isArray(users) && users[0] && typeof users[0] === 'object' ? users[0] : null;
    const value = {
      username: user && typeof user.handle === 'string' ? user.handle : handle,
      rating: Number.isFinite(user && user.rating) ? user.rating : null,
      maxRating: Number.isFinite(user && user.maxRating) ? user.maxRating : null,
      rank: typeof (user && user.rank) === 'string' ? user.rank : null,
      maxRank: typeof (user && user.maxRank) === 'string' ? user.maxRank : null,
      solvedProblems: countSolvedProblems(submissions),
      profileUrl,
      dataSource: 'Codeforces',
      unavailable
    };

    cache = { value, expiresAt: now + cacheTtlMs };
    return value;
  }

  return { load, countSolvedProblems };
}

module.exports = { createCodeforcesService };
