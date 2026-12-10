/* The Bundlist storefront blocks: the pet size picker and the kit builder. No shopper data leaves the page. */
(function () {
  'use strict';
  if (window.__bundlist) { window.__bundlist(); return; }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    for (k in attrs || {}) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'text') n.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function readJson(root, attr) {
    var s = root.querySelector('script[' + attr + ']');
    try { return JSON.parse(s.textContent); } catch (e) { return null; }
  }
  function store(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, value);
    } catch (e) { /* private mode: the size just isn't remembered */ }
    return null;
  }
  function scopeOf(root) {
    return root.closest('.shopify-section') || root.closest('section') || document;
  }

  // ---------- pet size picker ----------
  // The theme's own pickers, in page order: radio groups and select menus that sit in the product section.
  function themeControls(scope, self) {
    var groups = [], seen = {};
    scope.querySelectorAll('input[type="radio"], select').forEach(function (c) {
      if (self.contains(c) || c.closest('.bundlist-kit')) return;
      if (c.tagName === 'SELECT') {
        if (c.name === 'id' && c.closest('noscript')) return;
        groups.push({ kind: 'select', node: c, values: [].map.call(c.options, function (o) { return o.value; }) });
      } else {
        var key = c.name || '';
        if (!key) return;
        if (!seen[key]) { seen[key] = { kind: 'radio', nodes: [], values: [] }; groups.push(seen[key]); }
        seen[key].nodes.push(c); seen[key].values.push(c.value);
      }
    });
    return groups;
  }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var s = a.slice().sort().join('\u0001'), t = b.slice().sort().join('\u0001');
    return s === t;
  }
  function currentVariantId(scope) {
    var input = scope.querySelector('form[action*="/cart/add"] [name="id"]');
    var fromUrl = new URLSearchParams(window.location.search).get('variant');
    return String((input && input.value) || fromUrl || '');
  }
  function initSize(root) {
    if (root.dataset.bundlistReady) return;
    root.dataset.bundlistReady = '1';
    var data = readJson(root, 'data-bundlist-size');
    if (!data || !data.sizes || !data.sizes.length) return;
    var scope = scopeOf(root);
    var chips = root.querySelector('.bundlist-size__chips');
    var status = root.querySelector('.bundlist-size__status');
    var remember = root.dataset.remember !== 'false';

    function variantFor(size) {
      var want = data.options.map(function (name) { return size.picks[name]; });
      for (var i = 0; i < data.variants.length; i++) {
        var v = data.variants[i], ok = true;
        for (var j = 0; j < want.length; j++) if (v.options[j] !== want[j]) { ok = false; break; }
        if (ok) return v;
      }
      return null;
    }
    var rows = data.sizes.map(function (size) { return { size: size, variant: variantFor(size) }; }).filter(function (r) { return r.variant; });
    if (!rows.length) { root.hidden = true; return; }

    function mark() {
      var id = currentVariantId(scope);
      rows.forEach(function (r) { r.button.setAttribute('aria-pressed', String(r.variant.id) === id ? 'true' : 'false'); });
    }
    function choose(row, quiet) {
      var optionValues = data.options.map(function (name) { return row.size.picks[name]; });
      var groups = themeControls(scope, root), used = [];
      var allSet = true;
      optionValues.forEach(function (value, i) {
        var all = [];
        data.variants.forEach(function (v) { if (all.indexOf(v.options[i]) === -1) all.push(v.options[i]); });
        var g = null;
        for (var k = 0; k < groups.length; k++) if (used.indexOf(groups[k]) === -1 && sameSet(groups[k].values, all)) { g = groups[k]; break; }
        if (!g) { allSet = false; return; }
        used.push(g);
        if (g.kind === 'select') {
          if (g.node.value !== value) { g.node.value = value; g.node.dispatchEvent(new Event('change', { bubbles: true })); }
        } else {
          var radio = g.nodes[g.values.indexOf(value)];
          if (radio && !radio.checked) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); radio.dispatchEvent(new Event('input', { bubbles: true })); }
        }
      });
      if (!quiet && status) status.textContent = row.size.label;
      // Themes differ, so check that the page really switched. If not, load the exact choice by its address.
      window.setTimeout(function () {
        if (allSet && currentVariantId(scope) === String(row.variant.id)) { mark(); return; }
        var url = new URL(window.location.href);
        if (url.searchParams.get('variant') === String(row.variant.id)) { mark(); return; }
        url.searchParams.set('variant', row.variant.id);
        window.location.assign(url.toString());
      }, 450);
    }

    rows.forEach(function (row) {
      var soldOut = !row.variant.available;
      row.button = el('button', { type: 'button', class: 'bundlist-size__chip', 'aria-pressed': 'false', disabled: soldOut, onclick: function () {
        if (remember) store('bundlist:size', row.size.label);
        rows.forEach(function (r) { r.button.setAttribute('aria-pressed', r === row ? 'true' : 'false'); });
        choose(row, false);
      } }, [row.size.label, soldOut ? el('small', { text: root.dataset.soldout || 'Sold out' }) : null]);
      chips.appendChild(row.button);
    });
    mark();
    scope.addEventListener('change', function (e) { if (!root.contains(e.target)) window.setTimeout(mark, 500); });

    // Picked once on another bundle: start this one on the same pet size, unless a choice is already in the address.
    var saved = remember ? store('bundlist:size') : null;
    if (saved && !new URLSearchParams(window.location.search).get('variant') && !(window.Shopify && window.Shopify.designMode)) {
      var hit = rows.filter(function (r) { return r.size.label === saved && r.variant.available; })[0];
      if (hit && currentVariantId(scope) !== String(hit.variant.id)) {
        hit.button.setAttribute('aria-pressed', 'true');
        choose(hit, true);
      }
    }
  }

  // ---------- kit builder ----------
  function initKit(root) {
    if (root.dataset.bundlistReady) return;
    root.dataset.bundlistReady = '1';
    var kit = readJson(root, 'data-bundlist-kit');
    if (!kit || !kit.id || !kit.handles || !kit.handles.length) return;
    var base = root.dataset.root || '/';
    var grid = root.querySelector('.bundlist-kit__grid');
    var progress = root.querySelector('.bundlist-kit__progress');
    var priceLine = root.querySelector('.bundlist-kit__price');
    var go = root.querySelector('.bundlist-kit__go');
    var error = root.querySelector('.bundlist-kit__error');
    var t = root.dataset;
    var money;
    try { money = new Intl.NumberFormat(t.locale || undefined, { style: 'currency', currency: t.currency || 'USD' }); }
    catch (e) { money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }); }
    var fmt = function (cents) { return money.format(cents / 100); };
    var rate = Number(window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1;
    var cards = [];
    var bar = root.querySelector('.bundlist-kit__bar');
    var sumBox = root.querySelector('.bundlist-kit__sum');
    // A row of slots that fill with the picks, shown for kits small enough to read at a glance.
    var slots = kit.n <= 6 && bar ? el('div', { class: 'bundlist-kit__slots', 'aria-hidden': 'true' }) : null;
    if (slots) bar.insertBefore(slots, bar.firstChild);
    var save = el('span', { class: 'bundlist-kit__save' });
    if (sumBox) sumBox.appendChild(save);
    // Soft placeholders while the products load.
    for (var sk = 0; sk < Math.min(kit.handles.length, 6); sk++) grid.appendChild(el('div', { class: 'bundlist-kit__card bundlist-kit__card--loading' }, [el('div', { class: 'bundlist-kit__img' })]));

    if (t.hideForm === 'true') scopeOf(root).classList && scopeOf(root).classList.add('bundlist-hide-form');
    // The sticky bar takes the page's own background so it fits light and dark themes.
    (function () {
      var n = root, bg = '';
      while (n && n.nodeType === 1) {
        var c = window.getComputedStyle(n).backgroundColor;
        if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) { bg = c; break; }
        n = n.parentElement;
      }
      if (bg) root.style.setProperty('--bundlist-bar', bg);
      root.style.setProperty('--bundlist-bar-ink', window.getComputedStyle(root).color);
    })();

    function picked() { return cards.reduce(function (n, c) { return n + c.qty; }, 0); }
    function total() { return cards.reduce(function (n, c) { return n + c.qty * c.variant().price; }, 0); }
    function kitPrice(sum) {
      if (kit.m === 'f') return Math.min(sum, Math.round(kit.x * rate * 100));
      return Math.round(sum * (1 - Math.min(kit.x, 100) / 100));
    }
    function refresh() {
      var n = picked(), left = kit.n - n, sum = total();
      progress.textContent = (t.tProgress || '[picked] of [count] picked').replace('[picked]', n).replace('[count]', kit.n);
      priceLine.textContent = '';
      if (n > 0) {
        var now = n === kit.n ? kitPrice(sum) : sum;
        if (n === kit.n && now < sum) priceLine.appendChild(el('s', { text: fmt(sum) }));
        priceLine.appendChild(document.createTextNode(fmt(now)));
      }
      var off = n === kit.n ? sum - kitPrice(sum) : 0;
      save.textContent = off > 0 ? (t.tSave || 'You save [amount]').replace('[amount]', fmt(off))
        : (n < kit.n && kit.m === 'p' && kit.x > 0 ? (t.tDeal || '[percent]% off when you pick [count]').replace('[percent]', kit.x).replace('[count]', kit.n) : '');
      save.setAttribute('data-on', off > 0 ? 'true' : 'false');
      if (slots) {
        slots.textContent = '';
        var filled = [];
        cards.forEach(function (c) { for (var q = 0; q < c.qty; q++) filled.push(c.thumb); });
        for (var i = 0; i < kit.n; i++) {
          var slot = el('span', { class: 'bundlist-kit__slot', 'data-filled': i < filled.length ? 'true' : 'false' });
          if (i < filled.length && filled[i]) slot.style.backgroundImage = 'url("' + filled[i] + '")';
          slots.appendChild(slot);
        }
      }
      root.setAttribute('data-ready', left === 0 ? 'true' : 'false');
      go.disabled = left !== 0;
      go.textContent = left > 0 ? (t.tMore || 'Pick [left] more').replace('[left]', left) : (t.tButton || 'Add kit to cart');
      cards.forEach(function (c) { c.draw(left); });
    }
    function card(p) {
      var variants = p.variants || [];
      var firstOpen = variants.filter(function (v) { return v.available; })[0];
      var state = { qty: 0, id: (firstOpen || variants[0] || {}).id };
      state.variant = function () { return variants.filter(function (v) { return v.id === state.id; })[0] || variants[0]; };
      var img = p.featured_image ? el('img', { class: 'bundlist-kit__img', src: String(p.featured_image).replace(/(\.[a-z]+)(\?|$)/i, '_480x480$1$2'), alt: p.title, loading: 'lazy', width: 480, height: 480 }) : el('div', { class: 'bundlist-kit__img' });
      state.thumb = p.featured_image ? String(p.featured_image).replace(/(\.[a-z]+)(\?|$)/i, '_120x120$1$2') : '';
      var badge = el('span', { class: 'bundlist-kit__badge', 'aria-hidden': 'true' });
      var photo = el('div', { class: 'bundlist-kit__photo', onclick: function () {
        // Tapping the photo adds the item, the same as the Add button.
        var v = state.variant();
        if (!firstOpen || !(v && v.available) || kit.n - picked() <= 0) return;
        state.qty++; refresh();
      } }, [img, badge]);
      var each = el('p', { class: 'bundlist-kit__each' });
      var select = variants.length > 1 ? el('select', { 'aria-label': p.title, onchange: function () { state.id = Number(select.value); refresh(); } },
        variants.map(function (v) { return el('option', { value: v.id, disabled: !v.available, selected: v.id === state.id, text: v.public_title || v.title }); })) : null;
      var pick = el('div', { class: 'bundlist-kit__pick' });
      var node = el('div', { class: 'bundlist-kit__card' }, [photo, el('p', { class: 'bundlist-kit__name', text: p.title }), each, select, pick]);
      state.draw = function (left) {
        var v = state.variant();
        each.textContent = v ? fmt(v.price) : '';
        node.setAttribute('data-picked', state.qty > 0 ? 'true' : 'false');
        node.setAttribute('data-soldout', firstOpen ? 'false' : 'true');
        node.setAttribute('data-full', left <= 0 && state.qty === 0 ? 'true' : 'false');
        badge.textContent = state.qty > 1 ? String(state.qty) : (state.qty === 1 ? '\u2713' : '');
        pick.textContent = '';
        if (!firstOpen) { pick.appendChild(el('button', { type: 'button', class: 'bundlist-kit__add', disabled: true, text: t.tSoldout || 'Sold out' })); return; }
        if (state.qty === 0) {
          pick.appendChild(el('button', { type: 'button', class: 'bundlist-kit__add', disabled: left <= 0 || !(v && v.available), text: t.tAdd || 'Add', onclick: function () { state.qty = 1; refresh(); } }));
          return;
        }
        pick.appendChild(el('button', { type: 'button', 'aria-label': 'Remove one ' + p.title, text: '\u2212', onclick: function () { state.qty--; refresh(); } }));
        pick.appendChild(el('span', { class: 'bundlist-kit__qty', text: String(state.qty) }));
        pick.appendChild(el('button', { type: 'button', 'aria-label': 'Add one more ' + p.title, text: '+', disabled: left <= 0, onclick: function () { state.qty++; refresh(); } }));
      };
      state.node = node;
      return state;
    }

    Promise.all(kit.handles.slice(0, 30).map(function (h) {
      return fetch(base + 'products/' + encodeURIComponent(h) + '.js', { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    })).then(function (list) {
      grid.removeAttribute('aria-busy');
      grid.textContent = '';
      list.filter(Boolean).forEach(function (p) { var c = card(p); cards.push(c); grid.appendChild(c.node); });
      if (!cards.length) { root.hidden = true; return; }
      refresh();
    });

    go.addEventListener('click', function () {
      if (picked() !== kit.n) return;
      error.textContent = '';
      go.disabled = true;
      // One id per kit a shopper builds, so two kits in a cart stay separate.
      var pickId = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      var tag = kit.id + ':' + pickId;
      var items = cards.filter(function (c) { return c.qty > 0; }).map(function (c) { return { id: c.id, quantity: c.qty, properties: { _bundlist_kit: tag } }; });
      fetch(base + 'cart/add.js', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ items: items }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.body.description || res.body.message || '');
          document.dispatchEvent(new CustomEvent('bundlist:kit-added', { detail: { kit: kit.id, items: items } }));
          if (t.after === 'stay') { cards.forEach(function (c) { c.qty = 0; }); refresh(); return; }
          window.location.assign(base + 'cart');
        })
        .catch(function (e) {
          error.textContent = e.message || 'That didn\u2019t go through. Please try again.';
          refresh();
        });
    });
  }

  function boot() {
    document.querySelectorAll('.bundlist-size').forEach(initSize);
    document.querySelectorAll('.bundlist-kit').forEach(initKit);
  }
  window.__bundlist = boot;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  document.addEventListener('shopify:section:load', boot);
})();
