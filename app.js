(function () {
  'use strict';
  var REPO = 'lauranappi/portfolio', BRANCH = 'main';
  var API = 'https://api.github.com/repos/' + REPO + '/contents/';
  var RAW = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/';
  var SEZIONI = ['ombra', 'pittura', 'incisioni', 'disegno', 'lastre'];
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  var TONES = ['#e6dcc8', '#dccfb6', '#d4c4ad', '#e9e0cf', '#cdbb9f', '#e1d5bf', '#d8c9b0'];
  var P_SITE = 'content/sito.json', P_ELENA = 'content/elena.json';
  var app = document.getElementById('app');
  var page = document.body.getAttribute('data-page');

  var token = null;
  try { token = sessionStorage.getItem('adm'); } catch (e) {}
  var editing = !!token;
  var S = {}; // path -> data
  var dirty = {};
  var pending = {}; // image path -> {b64, url, sent}
  var bar = null, barMsg = null, barSave = null;

  /* ---------- utilità ---------- */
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
  function hd(tok) {
    return { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' };
  }
  function secPath(slug) { return 'content/' + slug + '.json'; }
  function paras(t) {
    return String(t || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function first(t) { return (t || '').trim().charAt(0); }
  function imgSrc(s) {
    s = (s || '').trim();
    if (!s) return null;
    if (pending[s]) return pending[s].url;
    if (/^https:\/\//.test(s)) return s;
    s = s.replace(/^\/+/, '');
    if (s.indexOf('..') !== -1 || !/^images\//i.test(s)) return null;
    return editing ? RAW + s : s;
  }
  function b64utf8(str) {
    var b = new TextEncoder().encode(str), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }

  /* ---------- caricamento dati ---------- */
  function loadFile(path) {
    if (editing) {
      return fetch(API + path + '?ref=' + BRANCH, {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' },
        cache: 'no-store'
      }).then(function (r) {
        if (r.status === 401 || r.status === 403) { logout(true); throw new Error('auth'); }
        if (!r.ok) throw new Error(path + ' ' + r.status);
        return r.json();
      });
    }
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    });
  }
  function need(path, fallback) {
    return loadFile(path).then(function (d) { S[path] = d; }, function (err) {
      if (fallback) { S[path] = fallback; return; }
      throw err;
    });
  }

  /* ---------- campi modificabili ---------- */
  function markDirty(path) {
    dirty[path] = true;
    updateBar();
  }
  function ed(tag, attrs, obj, key, path, opts) {
    opts = opts || {};
    var e = h(tag, attrs);
    e.textContent = obj[key] || '';
    if (!editing) return e;
    e.setAttribute('contenteditable', 'true');
    e.setAttribute('spellcheck', 'false');
    e.classList.add('ed');
    if (opts.multi) e.classList.add('multi');
    if (opts.ph) e.setAttribute('data-ph', opts.ph);
    e.addEventListener('input', function () {
      var v = e.innerText.replace(/ /g, ' ');
      obj[key] = opts.multi ? v.replace(/\n{2,}/g, '\n') : v.replace(/\n/g, ' ');
      if (opts.mark) { var mk = document.querySelector('.mark'); if (mk) mk.textContent = first(obj[key]); }
      markDirty(path);
    });
    e.addEventListener('paste', function (ev) {
      ev.preventDefault();
      var t = (ev.clipboardData || window.clipboardData).getData('text/plain');
      if (!opts.multi) t = t.replace(/\s*\n\s*/g, ' ');
      document.execCommand('insertText', false, t);
    });
    if (!opts.multi) e.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); e.blur(); }
    });
    return e;
  }

  /* ---------- immagini ---------- */
  function pickImage(op, path, key) {
    key = key || 'immagine';
    var inp = h('input', { type: 'file', accept: 'image/*' });
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () {
          var sc = Math.min(1, 1800 / Math.max(im.width, im.height));
          var c = document.createElement('canvas');
          c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          var png = /png|webp|gif/.test(f.type) && key === 'disegno';
          var url = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
          var name = 'images/uploads/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + (png ? '.png' : '.jpg');
          pending[name] = { b64: url.split(',')[1], url: url, sent: false };
          op[key] = name;
          markDirty(path);
          render();
        };
        im.onerror = function () { say('Immagine non leggibile.'); };
        im.src = fr.result;
      };
      fr.readAsDataURL(f);
    });
    inp.click();
  }

  function lightbox(items, start) {
    var i = start, ov = h('div', { class: 'lb', role: 'dialog', 'aria-modal': 'true' });
    function draw() {
      var it = items[i], meta = [it.op.anno, it.op.tecnica].filter(Boolean).join(' • ');
      var card = h('div', { class: 'lb-card' },
        h('div', { class: 'lb-img' }, h('img', { src: it.src, alt: it.op.titolo || '' })),
        h('div', { class: 'lb-info' },
          h('p', { class: 'lb-n' }, (i + 1) + ' / ' + items.length),
          h('h3', {}, it.op.titolo || 'Senza titolo'),
          meta ? h('p', { class: 'lb-m' }, meta) : null,
          h('div', { class: 'lb-nav' },
            h('button', { type: 'button', 'data-d': '-1', 'aria-label': 'Precedente' }, '←'),
            h('button', { type: 'button', 'data-d': '1', 'aria-label': 'Successiva' }, '→'))),
        h('button', { type: 'button', class: 'lb-x', 'aria-label': 'Chiudi' }, '×'));
      card.addEventListener('click', function (e) {
        e.stopPropagation();
        var d = e.target.closest && e.target.closest('[data-d]');
        if (d) go(+d.getAttribute('data-d'));
        else if (e.target.closest && e.target.closest('.lb-x')) close();
      });
      ov.replaceChildren(card);
    }
    function go(d) { i = (i + d + items.length) % items.length; draw(); }
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; }
    function onKey(e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    }
    ov.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    draw();
    document.body.append(ov);
  }
  var TONE_N = 0;
  function plate(op, k, detail, path, list, idx) {
    var ph = h('div', { class: 'ph', style: 'background:' + TONES[k % TONES.length] });
    var s = imgSrc(op.immagine);
    if (s) ph.append(h('img', { src: s, alt: op.titolo || '', loading: 'lazy' }));
    else if (editing) ph.append(h('span', { class: 'addimg' }, '+ immagine'));
    var cap = h('figcaption', {});
    if (editing) {
      cap.append(ed('span', { class: 't' }, op, 'titolo', path, { ph: 'Titolo' }),
        h('span', { class: 'dot' }, ' • '),
        ed('span', { class: 'y' }, op, 'anno', path, { ph: 'Anno' }));
    } else {
      if (op.titolo) cap.append(h('span', { class: 't' }, op.titolo));
      if (op.titolo && op.anno) cap.append(h('span', { class: 'dot' }, ' • '));
      if (op.anno) cap.append(h('span', { class: 'y' }, op.anno));
    }
    var fig = h('figure', {}, ph, cap);
    if (!editing && s) {
      ph.classList.add('zoom');
      ph.setAttribute('role', 'button'); ph.setAttribute('tabindex', '0');
      ph._op = op; ph._src = s;
      var open = function () {
        var box = ph.closest('.row,.grid') || ph.parentNode, items = [], at = 0;
        Array.prototype.forEach.call(box.querySelectorAll('.ph.zoom'), function (p) {
          if (p === ph) at = items.length;
          items.push({ op: p._op, src: p._src });
        });
        lightbox(items, at);
      };
      ph.addEventListener('click', open);
      ph.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    }
    if (editing) {
      ph.classList.add('pick');
      ph.addEventListener('click', function () { pickImage(op, path); });
      if (detail) {
        var tb = h('div', { class: 'tb' },
          tbBtn('←', 'Sposta indietro', function () { move(list, idx, -1, path); }),
          tbBtn('→', 'Sposta avanti', function () { move(list, idx, 1, path); }),
          tbBtn('×', 'Elimina', function () { list.splice(idx, 1); markDirty(path); render(); }));
        fig.append(tb);
      }
    }
    return fig;
  }
  function tbBtn(label, title, fn) {
    var b = h('button', { type: 'button', title: title, 'aria-label': title }, label);
    b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
    return b;
  }
  function move(list, i, d, path) {
    var j = i + d;
    if (j < 0 || j >= list.length) return;
    var t = list[i]; list[i] = list[j]; list[j] = t;
    markDirty(path); render();
  }

  /* ---------- pezzi di pagina ---------- */
  function svgArrow() {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('width', '22'); s.setAttribute('height', '22'); s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M4 12h16M14 6l6 6-6 6');
    s.append(p); return s;
  }
  function nav() {
    var site = S[P_SITE], elena = S[P_ELENA] || {};
    var right = (page === 'elena' && editing)
      ? ed('span', { class: 'right' }, elena, 'titolo', P_ELENA, { ph: 'Titolo' })
      : h('a', { class: 'right', href: 'elena.html' }, elena.titolo || 'Elena');
    return h('nav', { class: 'nav' },
      h('a', { class: 'brand', href: 'index.html' }, site.nome || ''),
      h('span', { class: 'tag' }, 'portfolio'),
      right);
  }
  function igHandle(v) { return String(v || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/$/, ''); }
  function contactLinks(site) {
    var out = [], em = String(site.email || '').trim(), ig = igHandle(site.instagram);
    if (em) out.push(h('a', { href: 'mailto:' + em }, em));
    if (ig) out.push(h('a', { href: 'https://instagram.com/' + ig, target: '_blank', rel: 'noopener' }, '@' + ig));
    return out;
  }
  function foot() {
    var site = S[P_SITE], c = null;
    if (editing) {
      if (page !== 'elena') c = h('span', { class: 'foot-c' }, 'Email ',
        ed('span', {}, site, 'email', P_SITE, { ph: 'nome@esempio.it' }), ' · Instagram ',
        ed('span', {}, site, 'instagram', P_SITE, { ph: '@profilo' }));
    } else {
      var links = contactLinks(site);
      if (links.length) { c = h('span', { class: 'foot-c' }); links.forEach(function (a, i) { if (i) c.append(' · '); c.append(a); }); }
    }
    return h('footer', { class: 'foot' },
      ed('span', {}, site, 'footer', P_SITE, { ph: 'Testo in fondo alla pagina' }),
      c,
      editing ? null : adminCtl());
  }
  function mark(letter) { return h('div', { class: 'mark', 'aria-hidden': 'true' }, letter); }

  function renderHome() {
    var site = S[P_SITE];
    var main = h('main', { class: 'wrap' });
    SEZIONI.forEach(function (slug, i) {
      var path = secPath(slug), d = S[path];
      if (!d) return;
      d.opere = d.opere || [];
      var row = h('div', { class: 'row' });
      d.opere.slice(0, 5).forEach(function (op, k) { row.append(plate(op, i * 2 + k, false, path)); });
      row.append(h('a', { class: 'more', href: 'sezione.html?s=' + slug, 'aria-label': 'Vai a ' + (d.nome || slug) },
        h('span', {}, svgArrow())));
      var title = editing
        ? h('h2', {}, ROMAN[i] + '. ', ed('span', {}, d, 'nome', path, { ph: 'Nome sezione' }))
        : h('h2', {}, h('a', { href: 'sezione.html?s=' + slug }, ROMAN[i] + '. ' + (d.nome || slug)));
      main.append(h('section', { class: 'sec' }, title, row));
    });
    var heroArt = null;
    if (site.disegno || editing) {
      heroArt = h('figure', { class: 'art hero-art' });
      if (site.disegno) heroArt.append(h('img', { src: imgSrc(site.disegno), alt: '' }));
      else heroArt.append(h('div', { class: 'art-ph' }, 'Aggiungi disegno'));
      if (editing) {
        heroArt.classList.add('editable');
        heroArt.title = 'Clicca per cambiare il disegno (meglio PNG senza sfondo)';
        heroArt.addEventListener('click', function () { pickImage(site, P_SITE, 'disegno'); });
      }
    }
    app.replaceChildren(nav(),
      h('div', { class: 'hero' }, mark(first(site.titolo)),
        h('div', { class: 'in' + (heroArt ? ' with-art' : '') },
          h('div', { class: 'tx' },
            (editing || (site.sopra || '').trim()) ? ed('p', { class: 'eyebrow' }, site, 'sopra', P_SITE, { ph: 'Riga sopra il titolo (facoltativa)' }) : null,
            ed('h1', {}, site, 'titolo', P_SITE, { ph: 'Titolo', mark: true })),
          heroArt)),
      main, foot());
    document.title = (site.nome || 'Portfolio') + ' — Portfolio';
  }

  function renderSection() {
    var site = S[P_SITE];
    var slug = new URLSearchParams(location.search).get('s') || '';
    var i = SEZIONI.indexOf(slug);
    if (i < 0) { location.replace('index.html'); return; }
    var path = secPath(slug), d = S[path];
    d.opere = d.opere || [];
    var grid = h('div', { class: 'grid' });
    if (!d.opere.length && !editing) grid.append(h('p', { class: 'empty' }, 'Le opere arriveranno presto.'));
    d.opere.forEach(function (op, k) { grid.append(plate(op, i * 2 + k, true, path, d.opere, k)); });
    if (editing) {
      var add = h('button', { type: 'button', class: 'add' }, '+ Aggiungi opera');
      add.addEventListener('click', function () {
        d.opere.push({ immagine: '', titolo: '', tecnica: '', anno: '' });
        markDirty(path); render();
      });
      grid.append(add);
    }
    var showIntro = editing || paras(d.intro).length;
    var head = h('div', { class: 'in' },
      h('a', { class: 'back', href: 'index.html' }, '← Tutte le sezioni'),
      h('p', { class: 'num' }, ROMAN[i] + '.'),
      ed('h1', {}, d, 'nome', path, { ph: 'Nome sezione', mark: true }),
      showIntro ? ed('p', { class: 'intro' }, d, 'intro', path, { multi: true, ph: 'Presenta questa sezione in due righe' }) : null);
    app.replaceChildren(nav(),
      h('div', { class: 'page-head' }, mark(first(d.nome)), head),
      h('main', { class: 'wrap' }, grid), foot());
    document.title = (d.nome || slug) + ' — ' + (site.nome || 'Portfolio');
  }

  function renderElena() {
    var site = S[P_SITE], elena = S[P_ELENA];
    var text = h('div', { class: 'text' });
    if (editing) {
      text.append(ed('div', { class: 'body-edit' }, elena, 'testo', P_ELENA, { multi: true, ph: 'Scrivi qui. Vai a capo per un nuovo paragrafo.' }));
    } else {
      paras(elena.testo).forEach(function (p, i) { text.append(h('p', { class: i === 0 ? 'lead' : null }, p)); });
    }
    var art = null;
      if (elena.disegno || editing) {
        art = h('figure', { class: 'side art' });
        if (elena.disegno) { art.append(h('img', { src: imgSrc(elena.disegno), alt: '' })); }
        else { art.append(h('div', { class: 'art-ph' }, 'Aggiungi disegno')); }
        if (editing) {
          art.classList.add('editable');
          art.title = 'Clicca per cambiare il disegno (meglio PNG senza sfondo)';
          art.addEventListener('click', function () { pickImage(elena, P_ELENA, 'disegno'); });
        }
      }
      var cols = h('div', { class: 'cols' + (art ? ' with-art' : '') }, text, art);
      var site = S[P_SITE], contatti = null;
      if (editing) {
        contatti = h('div', { class: 'contatti' }, h('h2', {}, 'Contatti'),
          h('p', {}, h('span', { class: 'lbl' }, 'Email '), ed('span', {}, site, 'email', P_SITE, { ph: 'nome@esempio.it' })),
          h('p', {}, h('span', { class: 'lbl' }, 'Instagram '), ed('span', {}, site, 'instagram', P_SITE, { ph: '@profilo' })));
      } else {
        var cl = contactLinks(site);
        if (cl.length) { contatti = h('div', { class: 'contatti' }, h('h2', {}, 'Contatti')); cl.forEach(function (a) { contatti.append(h('p', {}, a)); }); }
      }
    var page = h('article', { class: 'elena' },
      h('a', { class: 'back', href: 'index.html' }, '← Portfolio'),
      ed('h1', {}, elena, 'titolo', P_ELENA, { ph: 'Titolo', mark: true }),
      h('div', { class: 'hr' }),
      cols, contatti);
    app.replaceChildren(nav(),
      h('div', { class: 'page-head' }, mark(first(elena.titolo)), page), foot());
    document.title = (elena.titolo || 'Elena') + ' — ' + (site.nome || 'Portfolio');
  }

  function render() {
    var y = window.scrollY;
    if (page === 'home') renderHome();
    else if (page === 'sezione') renderSection();
    else if (page === 'elena') renderElena();
    window.scrollTo(0, y);
    fitRatios();
  }

  /* Un solo formato per tutte le anteprime di una fila/griglia: la proporzione mediana delle opere (limitata), così nessuna viene tagliata troppo. */
  function fitRatios() {
    Array.prototype.forEach.call(document.querySelectorAll('.row,.grid'), function (box) {
      var srcs = Array.prototype.map.call(box.querySelectorAll('.ph img'), function (i) { return i.src; });
      if (!srcs.length) return;
      var left = srcs.length, r = [];
      function done() {
        if (--left > 0 || !r.length) return;
        r.sort(function (a, b) { return a - b; });
        var m = Math.min(1.5, Math.max(0.62, r[Math.floor((r.length - 1) / 2)]));
        box.style.setProperty('--ar', m.toFixed(3));
      }
      srcs.forEach(function (u) {
        var im = new Image();
        im.onload = function () { if (im.naturalWidth && im.naturalHeight) r.push(im.naturalWidth / im.naturalHeight); done(); };
        im.onerror = done;
        im.src = u;
      });
    });
  }

  /* ---------- area riservata ---------- */
  var enc = new TextEncoder(), dec = new TextDecoder();
  function b64e(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function b64d(s) {
    var bin = atob(s), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }
  function deriveKey(pw, salt) {
    return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (km) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 310000, hash: 'SHA-256' },
        km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function seal(pw, text) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(pw, salt).then(function (k) {
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, enc.encode(text));
    }).then(function (ct) { return { v: 1, salt: b64e(salt), iv: b64e(iv), data: b64e(ct) }; });
  }
  function unseal(pw, blob) {
    return deriveKey(pw, b64d(blob.salt)).then(function (k) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(blob.iv) }, k, b64d(blob.data));
    }).then(function (pt) { return dec.decode(pt); });
  }

  function adminCtl() {
    var box = h('div', { class: 'adm' });
    var link = h('a', { href: '#', class: 'adm-link' }, 'admin');
    link.addEventListener('click', function (e) {
      e.preventDefault();
      box.replaceChildren(h('span', { class: 'adm-msg' }, '…'));
      fetch('access.json', { cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
        .then(function (blob) { panel(box, link, blob); });
    });
    box.append(link);
    return box;
  }
  function panel(box, link, blob) {
    var msg = h('span', { class: 'adm-msg', role: 'status' });
    var cancel = h('button', { type: 'button', class: 'adm-x', 'aria-label': 'Chiudi' }, '×');
    cancel.addEventListener('click', function () { box.replaceChildren(link); });
    var form = h('form', { class: 'adm-form' });
    var pw = h('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password', 'aria-label': 'Password' });
    var ok = h('button', { type: 'submit', class: 'adm-ok' }, 'OK');
    if (blob) {
      form.append(pw, ok, cancel, msg);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!pw.value) return;
        ok.disabled = true; msg.textContent = '';
        unseal(pw.value, blob).then(function (tok) {
          try { sessionStorage.setItem('adm', tok); } catch (x) {}
          location.reload();
        }, function () {
          msg.textContent = 'Password errata.'; ok.disabled = false; pw.select();
        });
      });
    } else {
      var tok = h('input', { type: 'password', placeholder: 'Token GitHub', autocomplete: 'off', 'aria-label': 'Token GitHub' });
      var pw2 = h('input', { type: 'password', placeholder: 'Ripeti la password', autocomplete: 'new-password', 'aria-label': 'Ripeti la password' });
      pw.setAttribute('autocomplete', 'new-password'); pw.setAttribute('placeholder', 'Scegli una password (min. 12 caratteri)');
      form.classList.add('setup');
      form.append(h('p', { class: 'adm-help' }, 'Prima configurazione. Il token è quello GitHub con accesso in scrittura a questo repository: viene salvato solo cifrato con la tua password.'),
        tok, pw, pw2, h('div', { class: 'adm-row' }, ok, cancel), msg);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (pw.value.length < 12) { msg.textContent = 'La password deve avere almeno 12 caratteri.'; return; }
        if (pw.value !== pw2.value) { msg.textContent = 'Le due password non coincidono.'; return; }
        var t = tok.value.trim();
        if (!t) { msg.textContent = 'Incolla il token.'; return; }
        ok.disabled = true; msg.textContent = 'Controllo…';
        fetch('https://api.github.com/repos/' + REPO, { headers: hd(t) }).then(function (r) {
          if (!r.ok) throw new Error('Token non valido.');
          return r.json();
        }).then(function (repo) {
          if (!repo.permissions || !repo.permissions.push) throw new Error('Il token non può scrivere su questo repository.');
          return seal(pw.value, t);
        }).then(function (b) {
          return putFile(t, 'access.json', b64utf8(JSON.stringify(b)), 'Accesso area riservata');
        }).then(function () {
          try { sessionStorage.setItem('adm', t); } catch (x) {}
          location.reload();
        }).catch(function (err) { msg.textContent = err.message || 'Errore.'; ok.disabled = false; });
      });
    }
    box.replaceChildren(form);
    (blob ? pw : form.querySelector('input')).focus();
  }

  /* ---------- GitHub: salvataggio ---------- */
  function putFile(tok, path, b64, message) {
    return fetch(API + path + '?ref=' + BRANCH, { headers: hd(tok), cache: 'no-store' }).then(function (r) {
      if (r.ok) return r.json().then(function (j) { return j.sha; });
      if (r.status === 404) return null;
      throw new Error('GitHub ' + r.status);
    }).then(function (sha) {
      var body = { message: message, content: b64, branch: BRANCH };
      if (sha) body.sha = sha;
      return fetch(API + path, {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, hd(tok)),
        body: JSON.stringify(body)
      });
    }).then(function (r) {
      if (!r.ok) throw new Error('GitHub ' + r.status);
      return r.json();
    });
  }
  var saving = false;
  function save() {
    if (saving) return;
    var paths = Object.keys(dirty);
    var imgs = Object.keys(pending).filter(function (p) { return !pending[p].sent; });
    if (!paths.length) return;
    saving = true; updateBar(); say('Salvo…');
    var chain = Promise.resolve();
    imgs.forEach(function (p) {
      chain = chain.then(function () {
        return putFile(token, p, pending[p].b64, 'Carica immagine').then(function () { pending[p].sent = true; });
      });
    });
    paths.forEach(function (p) {
      chain = chain.then(function () {
        return putFile(token, p, b64utf8(JSON.stringify(S[p], null, 2) + '\n'), 'Aggiorna contenuti').then(function () { delete dirty[p]; });
      });
    });
    chain.then(function () {
      saving = false; updateBar();
      say('Salvato. Online tra circa un minuto.');
    }, function (err) {
      saving = false; updateBar();
      say('Non sono riuscita a salvare (' + (err.message || 'errore') + '). Riprova.');
    });
  }
  function logout() {
    try { sessionStorage.removeItem('adm'); } catch (e) {}
    location.reload();
  }

  /* ---------- barra di modifica ---------- */
  function say(t) { if (barMsg) barMsg.textContent = t; }
  function updateBar() {
    if (!bar) return;
    var n = Object.keys(dirty).length;
    barSave.disabled = saving || !n;
    if (n && !saving) say('Modifiche non salvate');
  }
  function buildBar() {
    barMsg = h('span', { class: 'bar-msg', role: 'status' }, 'Modifica attiva');
    barSave = h('button', { type: 'button', class: 'bar-save' }, 'Salva');
    barSave.disabled = true;
    barSave.addEventListener('click', save);
    var out = h('button', { type: 'button', class: 'bar-out' }, 'Esci');
    out.addEventListener('click', function () {
      if (Object.keys(dirty).length && !window.confirm('Ci sono modifiche non salvate. Uscire lo stesso?')) return;
      logout();
    });
    bar = h('div', { class: 'bar' }, barMsg, barSave, out);
    document.body.append(bar);
    document.body.classList.add('editing');
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || !Object.keys(dirty).length) return;
      var href = a.getAttribute('href');
      if (href && href.charAt(0) !== '#') {
        e.preventDefault();
        say('Salva prima di cambiare pagina.');
      }
    }, true);
    window.addEventListener('beforeunload', function (e) {
      if (Object.keys(dirty).length) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  /* ---------- avvio ---------- */
  var jobs = [need(P_SITE), need(P_ELENA, { titolo: 'Elena', sopra: '', testo: '' })];
  if (page === 'home') SEZIONI.forEach(function (s) { jobs.push(need(secPath(s), { nome: s, intro: '', opere: [] })); });
  if (page === 'sezione') {
    var sl = new URLSearchParams(location.search).get('s') || '';
    if (SEZIONI.indexOf(sl) >= 0) jobs.push(need(secPath(sl)));
  }
  Promise.all(jobs).then(function () {
    if (editing) buildBar();
    render();
  }).catch(function (err) {
    if (err && err.message === 'auth') return;
    app.replaceChildren(h('p', { class: 'msg' }, 'Non riesco a caricare la pagina. Riprova tra poco.'));
  });
})();
