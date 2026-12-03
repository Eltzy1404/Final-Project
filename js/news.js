/* ==========================================================
   NEWS — ambil berita dari API dan tampilkan sebagai kartu.
   Dipakai oleh page/news.html. Tanpa library, JS biasa.

   CARA PAKAI
   1. Daftar gratis di https://gnews.io lalu salin API key.
   2. Tempel di `apiKey` di bawah.
   3. Selesai. Kalau apiKey kosong, halaman menampilkan artikel contoh.

   CATATAN
   - API key di front-end bisa dilihat siapa saja. Untuk website yang
     sudah tayang, lebih aman lewat backend/serverless sendiri: isi
     `endpoint` dengan URL backend itu (formatnya harus sama dengan
     respons GNews: { articles: [ {title, description, url, image,
     publishedAt, source:{name}} ] }).
   - Paket gratis GNews: 100 request/hari, 10 artikel/request, berita
     tertunda 12 jam, dan untuk proyek non-komersial.
   ========================================================== */

(function () {
  'use strict';

  var CONFIG = {
    apiKey: 'b427f0373346e4a5f920168d8f8e40cb',                                   // <-- isi API key GNews di sini
    endpoint: 'https://gnews.io/api/v4/search',   // atau URL backend sendiri
    lang: 'id',                                   // bahasa berita: 'id' = Indonesia, 'en' = Inggris
    country: 'id',                                // batasi ke berita Indonesia ('' = semua negara)
    max: 9,                                       // maks 10 di paket gratis
    cacheMinutes: 10,                             // hemat kuota request
    categories: [
      { label: 'All',          q: 'logistik OR trucking OR "pengiriman barang"' },
      { label: 'Trucking',     q: 'truk OR trucking OR "angkutan barang"' },
      { label: 'Shipping',     q: 'pelabuhan OR peti kemas OR "pengiriman barang"' },
      { label: 'Supply Chain', q: '"rantai pasok" OR pergudangan OR logistik' }
    ]
  };
  // Boleh di-override dari HTML: <script>window.NEWS_CONFIG = {...}</script>
  if (window.NEWS_CONFIG) {
    for (var k in window.NEWS_CONFIG) CONFIG[k] = window.NEWS_CONFIG[k];
  }

  var DEFAULT_ENDPOINT = 'https://gnews.io/api/v4/search';

  /* Artikel contoh (dipakai kalau apiKey kosong) */
  var SAMPLE = [
    { title: 'How to choose the right truck for your cargo', description: 'A quick look at box, wingbox, and flatbed trucks and what each one suits best.', source: 'Sample' },
    { title: 'Route planning habits that cut delivery time', description: 'Small planning changes that reduce delays on long-distance shipments.', source: 'Sample' },
    { title: 'What to prepare before shipping heavy equipment', description: 'Documents, permits, and loading notes to sort out before the truck arrives.', source: 'Sample' },
    { title: 'Warehousing basics for growing businesses', description: 'When storage close to your delivery routes starts to pay off.', source: 'Sample' },
    { title: 'Container transport: what to know before booking', description: 'Port transfers, depot pickups, and how to avoid waiting time.', source: 'Sample' },
    { title: 'Why clear updates matter as much as fast delivery', description: 'Predictable communication keeps customers calm when plans change.', source: 'Sample' }
  ];

  var els = {
    form: document.getElementById('newsForm'),
    input: document.getElementById('newsQuery'),
    chips: document.getElementById('newsChips'),
    status: document.getElementById('newsStatus'),
    grid: document.getElementById('newsGrid')
  };
  if (!els.grid) return;

  var state = { q: CONFIG.categories[0].q, label: CONFIG.categories[0].label, custom: false };

  /* ---------- helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function safeUrl(u) {
    try {
      var p = new URL(u);
      return (p.protocol === 'http:' || p.protocol === 'https:') ? p.href : null;
    } catch (e) { return null; }
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  }
  function normalize(a) {
    return {
      title: String(a.title || 'Untitled'),
      description: String(a.description || ''),
      url: safeUrl(a.url),
      image: safeUrl(a.image),
      date: fmtDate(a.publishedAt),
      source: (a.source && a.source.name) ? String(a.source.name) : (typeof a.source === 'string' ? a.source : '')
    };
  }

  /* ---------- rendering ---------- */
  function setStatus(kind, message, retry) {
    els.status.innerHTML = '';
    els.status.className = 'news-status' + (kind ? ' is-' + kind : '');
    if (!message) return;
    els.status.appendChild(el('span', null, message));
    if (retry) {
      var b = el('button', 'news-retry', 'Try again');
      b.type = 'button';
      b.addEventListener('click', load);
      els.status.appendChild(b);
    }
  }

  function skeleton() {
    els.grid.innerHTML = '';
    els.grid.setAttribute('aria-busy', 'true');
    for (var i = 0; i < 6; i++) {
      var c = el('div', 'n-card is-skeleton');
      c.appendChild(el('div', 'n-img'));
      c.appendChild(el('div', 'n-line w40'));
      c.appendChild(el('div', 'n-line w90'));
      c.appendChild(el('div', 'n-line w70'));
      els.grid.appendChild(c);
    }
  }

  function card(a, featured) {
    var c = el('article', 'n-card' + (featured ? ' is-featured' : ''));
    var imgBox = el('div', 'n-img');
    if (a.image) {
      var img = document.createElement('img');
      img.src = a.image;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', function () { img.remove(); });
      imgBox.appendChild(img);
    }
    c.appendChild(imgBox);

    var body = el('div', 'n-body');
    var meta = [a.source, a.date].filter(Boolean).join(' · ');
    if (meta) body.appendChild(el('span', 'n-meta', meta));
    body.appendChild(el('h3', 'n-title', a.title));
    if (a.description) body.appendChild(el('p', 'n-text', a.description));
    if (a.url) {
      var link = el('a', 'n-link', 'Read more');
      link.href = a.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', 'Read more: ' + a.title);
      body.appendChild(link);
    }
    c.appendChild(body);
    return c;
  }

  function render(list, sample) {
    els.grid.innerHTML = '';
    els.grid.removeAttribute('aria-busy');
    if (!list.length) {
      setStatus('empty', 'No articles found for this search. Try another keyword.');
      return;
    }
    list.forEach(function (a, i) { els.grid.appendChild(card(a, i === 0 && list.length > 3)); });
    if (sample) {
      setStatus('notice', 'Showing sample articles. Add your GNews API key in js/news.js to show live news.');
    } else {
      setStatus('', '');
    }
  }

  /* ---------- data ---------- */
  function cacheKey() { return 'yokgren-news:' + CONFIG.lang + ':' + CONFIG.country + ':' + state.q; }
  function readCache() {
    try {
      var raw = sessionStorage.getItem(cacheKey());
      if (!raw) return null;
      var o = JSON.parse(raw);
      return (Date.now() - o.t < CONFIG.cacheMinutes * 60000) ? o.list : null;
    } catch (e) { return null; }
  }
  function writeCache(list) {
    try { sessionStorage.setItem(cacheKey(), JSON.stringify({ t: Date.now(), list: list })); } catch (e) {}
  }

  function load() {
    var usingDefault = CONFIG.endpoint === DEFAULT_ENDPOINT;
    if (usingDefault && !CONFIG.apiKey) {
      render(SAMPLE.map(normalize), true);
      return;
    }
    var cached = readCache();
    if (cached) { render(cached, false); return; }

    setStatus('loading', 'Loading news…');
    skeleton();

    var params = new URLSearchParams({ q: state.q, lang: CONFIG.lang, max: String(CONFIG.max) });
    if (CONFIG.country) params.set('country', CONFIG.country);
    if (CONFIG.apiKey) params.set('apikey', CONFIG.apiKey);

    fetch(CONFIG.endpoint + '?' + params.toString())
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        var list = (data.articles || []).map(normalize);
        writeCache(list);
        render(list, false);
      })
      .catch(function (err) {
        els.grid.innerHTML = '';
        els.grid.removeAttribute('aria-busy');
        var msg = /HTTP (401|403)/.test(err.message)
          ? 'The news service rejected the request. Check the API key.'
          : /HTTP 429/.test(err.message)
            ? 'Daily request limit reached. Please try again later.'
            : 'Could not load the news right now.';
        setStatus('error', msg, true);
      });
  }

  /* ---------- UI events ---------- */
  function buildChips() {
    CONFIG.categories.forEach(function (c, i) {
      var b = el('button', 'chip-btn', c.label);
      b.type = 'button';
      b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
      b.addEventListener('click', function () {
        state.q = c.q; state.label = c.label; state.custom = false;
        els.input.value = '';
        Array.prototype.forEach.call(els.chips.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        load();
      });
      els.chips.appendChild(b);
    });
  }

  els.form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = els.input.value.trim();
    if (!v) return;
    state.q = v; state.custom = true;
    Array.prototype.forEach.call(els.chips.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
    load();
  });

  buildChips();
  load();
})();