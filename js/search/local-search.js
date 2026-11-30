
(() => {
  'use strict';

  const config = window.MEILISEARCH_CONFIG;

  if (!config || !config.host || !config.index || !config.apiKey) {
    console.error('[Meilisearch] 配置缺失，请检查 meilisearch-config.js');
    return;
  }

  const host = config.host.replace(/\/+$/, '');
  const endpoint = `${host}/indexes/${encodeURIComponent(config.index)}/search`;

  let debounceTimer = null;
  let activeController = null;

  const escapeRegExp = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function highlightText(element, title, query) {
    const terms = query.trim().split(/\s+/).filter(Boolean);

    if (!terms.length) {
      element.textContent = title;
      return;
    }

    const pattern = new RegExp(
      `(${terms.map(escapeRegExp).join('|')})`,
      'gi'
    );

    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(title)) !== null) {
      element.appendChild(
        document.createTextNode(title.slice(lastIndex, match.index))
      );

      const span = document.createElement('span');
      span.className = 'search-keyword';
      span.textContent = match[0];
      element.appendChild(span);

      lastIndex = pattern.lastIndex;
    }

    element.appendChild(document.createTextNode(title.slice(lastIndex)));
  }

  function safeUrl(value) {
    try {
      const url = new URL(value, window.location.origin);

      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return null;
      }

      return url.href;
    } catch {
      return null;
    }
  }

  function showMessage(container, message) {
    const p = document.createElement('p');
    p.className = 'search-message';
    p.textContent = message;
    container.replaceChildren(p);
  }

  function renderResults(container, hits, query) {
    container.replaceChildren();

    if (!hits.length) {
      showMessage(container, '没有找到相关文章');
      return;
    }

    const list = document.createElement('div');
    list.className = 'search-result-list';

    hits.forEach((hit) => {
      const url = safeUrl(hit.url);
      if (!url || typeof hit.title !== 'string') return;

      const item = document.createElement('div');
      item.className = 'local-search__hit-item';

      const link = document.createElement('a');
      link.className = 'search-result-title';
      link.href = url;

      highlightText(link, hit.title, query);

      item.appendChild(link);
      list.appendChild(item);
    });

    if (!list.children.length) {
      showMessage(container, '没有有效的搜索结果');
      return;
    }

    container.appendChild(list);
  }

  async function performSearch(query) {
    const results = document.getElementById('local-search-results');
    const status = document.getElementById('loading-status');

    if (!results) return;

    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    if (!query.trim()) {
      results.replaceChildren();
      if (status) status.textContent = '';
      return;
    }

    activeController = new AbortController();

    if (status) status.textContent = '搜索中…';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`
        },
        body: JSON.stringify({
          q: query,
          limit: 20,
          attributesToRetrieve: ['id', 'title', 'url']
        }),
        signal: activeController.signal
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (
        document.querySelector('#local-search-input input')
          ?.value.trim() !== query.trim()
      ) {
        return;
      }

      renderResults(results, data.hits || [], query);

    } catch (error) {
      if (error.name === 'AbortError') return;

      console.error('[Meilisearch] 搜索失败：', error);
      showMessage(results, '搜索请求失败，请稍后重试');
    } finally {
      if (status) status.textContent = '';
    }
  }

  function scheduleSearch() {
    const input = document.querySelector('#local-search-input input');
    if (!input) return;

    clearTimeout(debounceTimer);

    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    const query = input.value.trim();

    if (!query) {
      const results = document.getElementById('local-search-results');
      const status = document.getElementById('loading-status');

      if (results) results.replaceChildren();
      if (status) status.textContent = '';
      return;
    }

    debounceTimer = setTimeout(() => {
      performSearch(query);
    }, 250);
  }

  // 打开搜索弹窗
  function openSearch() {
    const modal = document.getElementById('local-search');
    const mask = document.getElementById('search-mask');
    const dialog = document.querySelector('#local-search .search-dialog');
    const searchWrap = document.querySelector('#local-search .search-wrap');
    const input = document.querySelector('#local-search-input input');

    if (modal) modal.style.display = 'block';
    if (mask) mask.style.display = 'block';
    if (dialog) dialog.style.display = 'block';
    if (searchWrap) searchWrap.style.display = 'block';

    if (input) {
      input.focus();
      scheduleSearch();
    }
  }

  // 关闭搜索弹窗
  function closeSearch() {
    const modal = document.getElementById('local-search');
    const mask = document.getElementById('search-mask');
    const dialog = document.querySelector('#local-search .search-dialog');
    const searchWrap = document.querySelector('#local-search .search-wrap');
    const input = document.querySelector('#local-search-input input');

    if (modal) modal.style.display = 'none';
    if (mask) mask.style.display = 'none';
    if (dialog) dialog.style.display = 'none';
    if (searchWrap) searchWrap.style.display = 'none';

    clearTimeout(debounceTimer);

    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    if (input) input.value = '';

    const results = document.getElementById('local-search-results');
    const status = document.getElementById('loading-status');

    if (results) results.replaceChildren();
    if (status) status.textContent = '';
  }

  function initialize() {
    const input = document.querySelector('#local-search-input input');
    const loading = document.getElementById('loading-database');

    if (loading) loading.style.display = 'none';

    if (input && !input.dataset.meilisearchBound) {
      input.dataset.meilisearchBound = 'true';
      input.addEventListener('input', scheduleSearch);
    }

    document.addEventListener('click', (event) => {
      if (event.target.closest('#search-button > .search')) {
        event.preventDefault();
        openSearch();
      }

      if (event.target.closest('#local-search .search-close-button')) {
        closeSearch();
      }

      if (event.target.id === 'search-mask') {
        closeSearch();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const modal = document.getElementById('local-search');

        if (modal && modal.style.display !== 'none') {
          closeSearch();
        }
      }
    });

    if (window.pjax) {
      document.addEventListener('pjax:complete', () => {
        const currentInput = document.querySelector('#local-search-input input');

        if (currentInput && !currentInput.dataset.meilisearchBound) {
          currentInput.dataset.meilisearchBound = 'true';
          currentInput.addEventListener('input', scheduleSearch);
        }

        const loadingElement = document.getElementById('loading-database');
        if (loadingElement) loadingElement.style.display = 'none';
      });
    }

    console.log('[Meilisearch] Butterfly 标题搜索已初始化');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
