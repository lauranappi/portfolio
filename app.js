(function () {
  var SEZIONI = ['ombra', 'pittura', 'incisioni', 'disegno', 'lastre'];
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  var TONES = ['#e6dcc8', '#dccfb6', '#d4c4ad', '#e9e0cf', '#cdbb9f', '#e1d5bf', '#d8c9b0'];
  var app = document.getElementById('app');
  var page = document.body.getAttribute('data-page');

  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      e.append(c.nodeType ? c : document.createTextNode(c));
    }
    return e;
  }
  function load(p) {
    return fetch(p, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(p + ' ' + r.status);
      return r.json();
    });
  }
  function imgSrc(s) {
    s = (s || '').trim();
    if (!s) return null;
    if (/^https:\/\//.test(s)) return s;
    s = s.replace(/^\/+/, '');
    if (s.indexOf('..') !== -1) return null;
    return /^images\//i.test(s) ? s : null;
  }
  function paras(t) {
    return String(t || '').split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function plate(op, k, detail) {
    var ph = h('div', { class: 'ph', style: 'background:' + TONES[k % TONES.length] });
    var s = imgSrc(op.immagine);
    if (s) ph.append(h('img', { src: s, alt: op.titolo || '', loading: 'lazy' }));
    var cap = h('figcaption', {});
    if (detail) {
      if (op.titolo) cap.append(h('span', { class: 't' }, op.titolo));
      var meta = [op.tecnica, op.anno].filter(Boolean).join(' · ');
      if (meta) cap.append(h('span', { class: 's' }, meta));
    } else if (op.titolo) {
      cap.textContent = op.titolo;
    }
    return h('figure', {}, ph, cap);
  }
  function nav(site, elena) {
    return h('nav', { class: 'nav' },
      h('a', { class: 'brand', href: 'index.html' }, site.nome || ''),
      h('span', { class: 'tag' }, 'portfolio'),
      h('a', { class: 'right', href: 'elena.html' }, (elena && elena.titolo) || 'Elena'));
  }
  function foot(site) {
    return h('footer', { class: 'foot' }, site.footer || '');
  }
  function mark(letter) {
    return h('div', { class: 'mark', 'aria-hidden': 'true' }, letter);
  }
  function first(t) { return (t || '').trim().charAt(0); }

  function renderHome(site, elena, secs) {
    var main = h('main', { class: 'wrap' });
    SEZIONI.forEach(function (slug, i) {
      var d = secs[i];
      if (!d) return;
      var opere = (d.opere || []).slice(0, 5);
      var row = h('div', { class: 'row' });
      opere.forEach(function (op, k) { row.append(plate(op, i * 2 + k, false)); });
      row.append(h('a', { class: 'more', href: 'sezione.html?s=' + slug, 'aria-label': 'Vai a ' + (d.nome || slug) },
        h('span', {}, svgArrow())));
      main.append(h('section', { class: 'sec' },
        h('h2', {}, h('a', { href: 'sezione.html?s=' + slug }, ROMAN[i] + '. ' + (d.nome || slug))),
        row));
    });
    app.replaceChildren(
      nav(site, elena),
      h('div', { class: 'hero' }, mark(first(site.titolo)),
        h('div', { class: 'in' }, h('p', { class: 'eyebrow' }, site.nome || ''), h('h1', {}, site.titolo || ''))),
      main,
      foot(site));
    document.title = (site.nome || 'Portfolio') + ' — Portfolio';
  }

  function svgArrow() {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('width', '22'); s.setAttribute('height', '22'); s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M4 12h16M14 6l6 6-6 6');
    s.append(p); return s;
  }

  function renderSection(site, elena, slug) {
    var i = SEZIONI.indexOf(slug);
    if (i < 0) { location.replace('index.html'); return; }
    return load('content/' + slug + '.json').then(function (d) {
      var grid = h('div', { class: 'grid' });
      var opere = d.opere || [];
      if (!opere.length) grid.append(h('p', { class: 'empty' }, 'Le opere arriveranno presto.'));
      opere.forEach(function (op, k) { grid.append(plate(op, i * 2 + k, true)); });
      var head = h('div', { class: 'in' },
        h('a', { class: 'back', href: 'index.html' }, '← Tutte le sezioni'),
        h('p', { class: 'num' }, ROMAN[i] + '.'),
        h('h1', {}, d.nome || slug),
        paras(d.intro).length ? h('p', { class: 'intro' }, d.intro) : null);
      app.replaceChildren(nav(site, elena),
        h('div', { class: 'page-head' }, mark(first(d.nome)), head),
        h('main', { class: 'wrap' }, grid), foot(site));
      document.title = (d.nome || slug) + ' — ' + (site.nome || 'Portfolio');
    });
  }

  function renderElena(site, elena) {
    var art = h('article', { class: 'article' },
      h('a', { class: 'back', href: 'index.html' }, '← Portfolio'),
      elena.sopra ? h('p', { class: 'kicker' }, elena.sopra) : null,
      h('h1', {}, elena.titolo || 'Elena'));
    paras(elena.testo).forEach(function (p) { art.append(h('p', {}, p)); });
    app.replaceChildren(nav(site, elena),
      h('div', { class: 'page-head' }, mark(first(elena.titolo)), art), foot(site));
    document.title = (elena.titolo || 'Elena') + ' — ' + (site.nome || 'Portfolio');
  }

  Promise.all([load('content/sito.json'), load('content/elena.json').catch(function () { return {}; })])
    .then(function (r) {
      var site = r[0], elena = r[1];
      if (page === 'home') {
        return Promise.all(SEZIONI.map(function (s) { return load('content/' + s + '.json').catch(function () { return null; }); }))
          .then(function (secs) { renderHome(site, elena, secs); });
      }
      if (page === 'sezione') {
        var slug = new URLSearchParams(location.search).get('s') || '';
        return renderSection(site, elena, slug);
      }
      if (page === 'elena') return renderElena(site, elena);
    })
    .catch(function () {
      app.replaceChildren(h('p', { class: 'msg' }, 'Non riesco a caricare la pagina. Riprova tra poco.'));
    });
})();
