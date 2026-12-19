(function () {
  var CFG = window.THC_VALUE_DB_CONFIG;
  if (!CFG) return;

  var pillarsEl = document.getElementById('vdb-pillars');
  var searchEl = document.getElementById('vdb-search');
  var valueFilterEl = document.getElementById('vdb-value-filter');
  var randomBtn = document.getElementById('vdb-random');
  var resetBtn = document.getElementById('vdb-reset');
  var countEl = document.getElementById('vdb-count');
  var engineEl = document.getElementById('vdb-engine');
  var csvLinkEl = document.getElementById('vdb-csv-link');
  var gridEl = document.getElementById('vdb-grid');
  var emptyEl = document.getElementById('vdb-empty');
  var spotlightEl = document.getElementById('vdb-spotlight');

  var state = {
    db: null,
    sourceMode: 'sqlite',
    pillars: [],
    pillarMap: {},
    summary: null,
    fallbackEntries: [],
    pillar: 'all',
    query: '',
    value: '',
    spotlightKey: null
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function readParams() {
    var params = new URLSearchParams(window.location.search);
    var pillar = params.get('pillar');
    var q = params.get('q');
    var val = params.get('value');
    if (pillar) state.pillar = pillar.toLowerCase();
    if (q) {
      state.query = q;
      searchEl.value = q;
    }
    if (val) state.value = val.toLowerCase();
  }

  function syncUrl() {
    var params = new URLSearchParams();
    if (state.pillar && state.pillar !== 'all') params.set('pillar', state.pillar);
    if (state.query.trim()) params.set('q', state.query.trim());
    if (state.value) params.set('value', state.value);
    var qs = params.toString();
    var nextUrl = window.location.pathname + (qs ? '?' + qs : '');
    window.history.replaceState(null, '', nextUrl);
  }

  function rowsFromStmt(stmt) {
    var cols = stmt.getColumnNames();
    var out = [];
    while (stmt.step()) {
      var vals = stmt.get();
      var obj = {};
      for (var i = 0; i < cols.length; i++) {
        obj[cols[i]] = vals[i];
      }
      out.push(obj);
    }
    stmt.free();
    return out;
  }

  function queryDb(sql, params) {
    var stmt = state.db.prepare(sql);
    if (params && params.length) stmt.bind(params);
    return rowsFromStmt(stmt);
  }

  function entryKey(e) {
    return e.pillar + ':' + e.sr_num;
  }

  function renderStats() {
    var s = state.summary;
    document.getElementById('stat-entries').textContent = s.total_entries;
    document.getElementById('stat-pillars').textContent = s.populated_pillars + ' / ' + s.total_pillars;
    document.getElementById('stat-values').textContent = s.distinct_values_count;
    document.getElementById('stat-authors').textContent = s.distinct_authors_count;
  }

  function updateCsvDownloadLink() {
    if (!csvLinkEl) return;
    if (state.pillar !== 'all' && state.pillarMap[state.pillar] && state.pillarMap[state.pillar].csv_file) {
      csvLinkEl.href = CFG.csvBaseUrl + state.pillarMap[state.pillar].csv_file;
      csvLinkEl.textContent = state.pillarMap[state.pillar].name + ' CSV';
    } else {
      csvLinkEl.href = CFG.csvBaseUrl + 'values.csv';
      csvLinkEl.textContent = 'All CSV';
    }
  }

  function renderPillarTabs() {
    pillarsEl.textContent = '';

    var allBtn = el('button', 'vdb-pill-tab' + (state.pillar === 'all' ? ' is-active' : ''));
    allBtn.type = 'button';
    allBtn.setAttribute('role', 'tab');
    allBtn.setAttribute('aria-selected', String(state.pillar === 'all'));
    allBtn.appendChild(document.createTextNode('All Pillars '));
    allBtn.appendChild(el('span', 'vdb-pill-count', String(state.summary.total_entries)));
    allBtn.addEventListener('click', function () {
      state.pillar = 'all';
      state.value = '';
      state.spotlightKey = null;
      populateValueDropdown();
      render();
    });
    pillarsEl.appendChild(allBtn);

    state.pillars.forEach(function (p) {
      var isActive = state.pillar === p.slug;
      var cls = 'vdb-pill-tab' + (isActive ? ' is-active' : '') + (p.entry_count === 0 ? ' is-empty' : '');
      var btn = el('button', cls);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));
      btn.appendChild(document.createTextNode(p.name + ' '));
      btn.appendChild(el('span', 'vdb-pill-count', String(p.entry_count)));
      btn.addEventListener('click', function () {
        state.pillar = p.slug;
        state.value = '';
        state.spotlightKey = null;
        populateValueDropdown();
        render();
      });
      pillarsEl.appendChild(btn);
    });
  }

  function populateValueDropdown() {
    var counts = [];
    if (state.sourceMode === 'sqlite') {
      if (state.pillar === 'all') {
        counts = queryDb('SELECT lower(value) AS val, COUNT(*) AS cnt FROM all_entries WHERE value != "" GROUP BY lower(value) ORDER BY val');
      } else {
        var meta = state.pillarMap[state.pillar];
        // table_name comes strictly from the verified `pillars` table
        counts = queryDb('SELECT lower(value) AS val, COUNT(*) AS cnt FROM "' + meta.table_name + '" WHERE value != "" GROUP BY lower(value) ORDER BY val');
      }
    } else {
      var scoped = state.pillar === 'all'
        ? state.fallbackEntries
        : state.fallbackEntries.filter(function (e) { return e.pillar === state.pillar; });
      var map = {};
      scoped.forEach(function (e) {
        if (!e.value) return;
        var k = e.value.toLowerCase();
        map[k] = (map[k] || 0) + 1;
      });
      counts = Object.keys(map).sort().map(function (k) { return { val: k, cnt: map[k] }; });
    }

    valueFilterEl.textContent = '';
    var defaultOpt = el('option', null, 'All Values (' + counts.length + ')');
    defaultOpt.value = '';
    valueFilterEl.appendChild(defaultOpt);

    var valid = {};
    counts.forEach(function (row) {
      valid[row.val] = true;
      var opt = el('option', null, row.val + ' (' + row.cnt + ')');
      opt.value = row.val;
      if (state.value === row.val) opt.selected = true;
      valueFilterEl.appendChild(opt);
    });

    if (state.value && !valid[state.value]) {
      state.value = '';
    }
    valueFilterEl.value = state.value;
  }

  function getFilteredEntries() {
    var q = state.query.trim().toLowerCase();

    if (state.sourceMode === 'sqlite') {
      var where = [];
      var params = [];
      if (state.value) {
        where.push('lower(value) = ?');
        params.push(state.value);
      }
      if (q) {
        var like = '%' + q + '%';
        where.push('(lower(value) LIKE ? OR lower(quote) LIKE ? OR lower(book) LIKE ? OR lower(author) LIKE ? OR lower(explanation) LIKE ?)');
        params.push(like, like, like, like, like);
      }
      var whereSql = where.length ? (' WHERE ' + where.join(' AND ')) : '';

      if (state.pillar === 'all') {
        return queryDb(
          'SELECT pillar, pillar_name, sr_num, value, quote, book, author, explanation FROM all_entries' + whereSql,
          params
        );
      }
      var meta = state.pillarMap[state.pillar];
      return queryDb(
        'SELECT ? AS pillar, ? AS pillar_name, sr_num, value, quote, book, author, explanation FROM "' + meta.table_name + '"' + whereSql + ' ORDER BY sr_num',
        [meta.slug, meta.name].concat(params)
      );
    }

    return state.fallbackEntries.filter(function (e) {
      if (state.pillar !== 'all' && e.pillar !== state.pillar) return false;
      if (state.value && e.value.toLowerCase() !== state.value) return false;
      if (!q) return true;
      var haystack = (
        e.pillar_name + ' ' + e.value + ' ' + e.quote + ' ' + e.book + ' ' + e.author + ' ' + e.explanation
      ).toLowerCase();
      return haystack.indexOf(q) !== -1;
    });
  }

  function buildCard(entry, isSpotlight) {
    var card = el('article', 'vdb-card' + (isSpotlight ? ' vdb-card-spotlight' : ''));

    var metaRow = el('div', 'vdb-card-top');
    var badges = el('div', 'vdb-card-badges');
    badges.appendChild(el('span', 'vdb-badge-pillar', entry.pillar_name));
    badges.appendChild(el('span', 'vdb-badge-value', entry.value));
    metaRow.appendChild(badges);

    var rightMeta = el('div', 'vdb-card-actions');
    rightMeta.appendChild(el('span', 'vdb-sr-num', '#' + entry.sr_num));

    var copyBtn = el('button', 'vdb-copy-btn', 'Copy');
    copyBtn.type = 'button';
    copyBtn.setAttribute('aria-label', 'Copy quote by ' + entry.author);
    copyBtn.addEventListener('click', function () {
      var text = '"' + entry.quote + '" — ' + entry.author + ' (' + entry.book + ')';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          copyBtn.textContent = 'Copied';
          setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1600);
        });
      }
    });
    rightMeta.appendChild(copyBtn);
    metaRow.appendChild(rightMeta);
    card.appendChild(metaRow);

    if (isSpotlight) {
      card.appendChild(el('p', 'eyebrow vdb-spotlight-tag', 'Random Reflection'));
    }

    card.appendChild(el('blockquote', 'vdb-quote', '\u201C' + entry.quote + '\u201D'));

    var attr = el('p', 'vdb-attribution');
    attr.appendChild(el('strong', null, entry.author));
    if (entry.book && entry.book.toLowerCase() !== entry.author.toLowerCase()) {
      attr.appendChild(document.createTextNode(' \u2014 '));
      attr.appendChild(el('em', null, entry.book));
    }
    card.appendChild(attr);

    if (entry.explanation) {
      card.appendChild(el('p', 'vdb-explanation', entry.explanation));
    }

    return card;
  }

  function render() {
    renderPillarTabs();
    updateCsvDownloadLink();
    syncUrl();

    var hasFilter = state.pillar !== 'all' || state.query.trim() !== '' || state.value !== '';
    resetBtn.hidden = !hasFilter && !state.spotlightKey;

    var entries = getFilteredEntries();
    var total = state.summary.total_entries;

    if (state.pillar !== 'all') {
      var pMeta = state.pillarMap[state.pillar];
      if (pMeta && pMeta.entry_count === 0) {
        countEl.textContent = pMeta.name + ': 0 entries';
        gridEl.textContent = '';
        spotlightEl.hidden = true;
        emptyEl.hidden = false;
        emptyEl.textContent = '';
        emptyEl.appendChild(el('h2', null, pMeta.name + ' Pillar — Coming Soon'));
        emptyEl.appendChild(
          el('p', 'muted', 'Add rows to assets/db/' + (pMeta.csv_file || ('csv/' + pMeta.slug + '.csv')) + ' and run python scripts/build_value_db.py to populate this table.')
        );
        return;
      }
    }

    emptyEl.hidden = true;
    countEl.textContent = 'Showing ' + entries.length + ' of ' + total + ' entries';

    if (state.spotlightKey) {
      var spot = entries.find(function (e) { return entryKey(e) === state.spotlightKey; });
      if (!spot && state.sourceMode === 'sqlite') {
        var parts = state.spotlightKey.split(':');
        var spotMeta = state.pillarMap[parts[0]];
        if (spotMeta) {
          spot = queryDb(
            'SELECT ? AS pillar, ? AS pillar_name, sr_num, value, quote, book, author, explanation FROM "' + spotMeta.table_name + '" WHERE sr_num = ?',
            [spotMeta.slug, spotMeta.name, Number(parts[1])]
          )[0];
        }
      } else if (!spot) {
        spot = state.fallbackEntries.find(function (e) { return entryKey(e) === state.spotlightKey; });
      }
      if (spot) {
        spotlightEl.textContent = '';
        spotlightEl.appendChild(buildCard(spot, true));
        spotlightEl.hidden = false;
      } else {
        spotlightEl.hidden = true;
      }
    } else {
      spotlightEl.hidden = true;
    }

    gridEl.textContent = '';
    if (entries.length === 0) {
      emptyEl.hidden = false;
      emptyEl.textContent = '';
      emptyEl.appendChild(el('h2', null, 'No matching entries'));
      emptyEl.appendChild(el('p', 'muted', 'Try clearing your search term or selecting another pillar.'));
      return;
    }

    var frag = document.createDocumentFragment();
    entries.forEach(function (entry) {
      frag.appendChild(buildCard(entry, false));
    });
    gridEl.appendChild(frag);
  }

  function finishInit() {
    readParams();
    if (state.pillar !== 'all' && !state.pillarMap[state.pillar]) {
      state.pillar = 'all';
    }
    if (engineEl) {
      engineEl.textContent = state.sourceMode === 'sqlite' ? 'Source: values.db (SQLite)' : 'Source: values.json';
      engineEl.hidden = false;
    }
    renderStats();
    populateValueDropdown();
    render();
  }

  function loadViaSqlite() {
    if (typeof window.initSqlJs !== 'function') {
      return Promise.reject(new Error('sql.js unavailable'));
    }
    return Promise.all([
      window.initSqlJs({
        locateFile: function (file) {
          return CFG.sqlJsCdn + file;
        }
      }),
      fetch(CFG.sqliteUrl).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
    ]).then(function (results) {
      var SQL = results[0];
      var buf = results[1];
      state.db = new SQL.Database(new Uint8Array(buf));
      state.sourceMode = 'sqlite';

      state.pillars = queryDb('SELECT id, slug, name, table_name, csv_file, entry_count, status FROM pillars ORDER BY id');
      state.pillarMap = {};
      var populated = 0;
      var totalEntries = 0;
      state.pillars.forEach(function (p) {
        state.pillarMap[p.slug] = p;
        if (p.entry_count > 0) populated += 1;
        totalEntries += p.entry_count;
      });

      var counts = queryDb('SELECT COUNT(DISTINCT lower(value)) AS vals, COUNT(DISTINCT author) AS authors FROM all_entries')[0] || { vals: 0, authors: 0 };
      state.summary = {
        total_pillars: state.pillars.length,
        populated_pillars: populated,
        total_entries: totalEntries,
        distinct_values_count: counts.vals,
        distinct_authors_count: counts.authors
      };
      finishInit();
    });
  }

  function loadViaJsonFallback() {
    return fetch(CFG.jsonUrl)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        state.sourceMode = 'json';
        state.pillars = data.pillars || [];
        state.pillarMap = {};
        state.pillars.forEach(function (p) {
          state.pillarMap[p.slug] = p;
        });
        state.summary = data.summary;
        state.fallbackEntries = data.entries || [];
        finishInit();
      });
  }

  searchEl.addEventListener('input', function () {
    state.query = searchEl.value;
    state.spotlightKey = null;
    render();
  });

  valueFilterEl.addEventListener('change', function () {
    state.value = valueFilterEl.value;
    state.spotlightKey = null;
    render();
  });

  randomBtn.addEventListener('click', function () {
    if (!state.summary) return;
    var pool = getFilteredEntries();
    if (!pool.length && state.sourceMode === 'sqlite') {
      pool = queryDb('SELECT pillar, pillar_name, sr_num, value, quote, book, author, explanation FROM all_entries');
    } else if (!pool.length) {
      pool = state.fallbackEntries;
    }
    if (!pool.length) return;
    var pick = pool[Math.floor(Math.random() * pool.length)];
    state.spotlightKey = entryKey(pick);
    render();
    spotlightEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  resetBtn.addEventListener('click', function () {
    state.pillar = 'all';
    state.query = '';
    state.value = '';
    state.spotlightKey = null;
    searchEl.value = '';
    populateValueDropdown();
    render();
  });

  loadViaSqlite()
    .catch(function () {
      return loadViaJsonFallback();
    })
    .catch(function (err) {
      countEl.textContent = 'Unable to load Value Database.';
      emptyEl.hidden = false;
      emptyEl.textContent = '';
      emptyEl.appendChild(el('h2', null, 'Could not load Value Database'));
      emptyEl.appendChild(el('p', 'muted', 'Please preview this site via Jekyll (bundle exec jekyll serve) or GitHub Pages. (' + err.message + ')'));
    });
})();
