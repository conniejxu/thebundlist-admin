/* The Bundlist: quantity breaks and free gift progress on the product page. Prices are worked out the same way
   the discount function does, so what the shopper sees here is what checkout charges. No shopper data leaves the page. */
(function () {
  'use strict';
  function money(cents, fmt) {
    var v = (cents / 100).toFixed(2), whole = v.replace(/\.00$/, '');
    fmt = fmt || '${{amount}}';
    return fmt.replace(/\{\{\s*(\w+)\s*\}\}/, function (_, k) {
      if (k === 'amount_no_decimals') return Math.round(cents / 100).toLocaleString();
      if (k === 'amount_with_comma_separator') return v.replace('.', ',');
      return whole.indexOf('.') > -1 ? v : whole;
    }).replace(/<[^>]*>/g, '');
  }
  function qtyInput(root) {
    var form = (root.closest('.shopify-section') || document).querySelector('form[action*="/cart/add"]');
    return (form && form.querySelector('input[name="quantity"]')) || document.querySelector('form[action*="/cart/add"] input[name="quantity"]');
  }
  function setQty(root, q) {
    var input = qtyInput(root);
    if (!input) return;
    input.value = q;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function tiers(root, d, fmt) {
    var list = root.querySelector('[data-bundlist-tier-list]');
    if (!list || !d.tiers || !d.tiers.length) return;
    var rows = [{ q: 1, x: 0 }].concat(d.tiers);
    var name = 'bundlist-tier-' + Math.random().toString(36).slice(2, 8);
    rows.forEach(function (t, i) {
      var each = Math.round(d.price * (1 - t.x / 100));
      var label = document.createElement('label');
      label.className = 'bundlist-offers__row';
      var radio = document.createElement('input');
      radio.type = 'radio'; radio.name = name; radio.value = t.q; radio.checked = i === 0;
      radio.addEventListener('change', function () { setQty(root, t.q); });
      var main = document.createElement('span');
      main.className = 'bundlist-offers__main';
      main.textContent = t.q === 1 ? 'Buy 1' : 'Buy ' + t.q + '+';
      var save = document.createElement('span');
      save.className = 'bundlist-offers__save';
      save.textContent = t.x ? 'Save ' + t.x + '%' : 'Standard price';
      var price = document.createElement('span');
      price.className = 'bundlist-offers__price';
      price.textContent = money(each, fmt) + ' each';
      if (t.x) {
        var was = document.createElement('s');
        was.textContent = money(d.price, fmt);
        price.appendChild(document.createTextNode(' '));
        price.appendChild(was);
      }
      label.appendChild(radio); label.appendChild(main); label.appendChild(save); label.appendChild(price);
      list.appendChild(label);
    });
    var input = qtyInput(root);
    if (input) input.addEventListener('change', function () {
      var q = parseInt(input.value, 10) || 1, pick = 1;
      rows.forEach(function (t) { if (q >= t.q) pick = t.q; });
      var r = list.querySelector('input[value="' + pick + '"]');
      if (r) r.checked = true;
    });
  }
  function gifts(root, d, fmt) {
    var line = root.querySelector('.bundlist-offers__gift');
    var list = (d.gifts || []).filter(function (g) { return g && g.v && g.min > 0; });
    if (!line || !list.length) return;
    var g = list[0];
    var update = function () {
      fetch('/cart.js').then(function (r) { return r.json(); }).then(function (cart) {
        var rate = Number((window.Shopify && Shopify.currency && Shopify.currency.rate) || 1) || 1;
        var giftId = Number(g.v), spend = 0, has = false;
        (cart.items || []).forEach(function (it) {
          if (it.variant_id === giftId) { has = true; return; }
          if (it.properties && it.properties._bundlist_gift) return;
          spend += it.original_line_price;
        });
        var need = Math.round(g.min * 100 * rate) - spend;
        line.hidden = false; line.textContent = '';
        if (has && need <= 0) { line.textContent = (g.t || 'Your free gift') + ' is in your cart.'; return; }
        if (need > 0) { line.textContent = 'Spend ' + money(need, fmt) + ' more and get ' + (g.t || 'a free gift') + '.'; return; }
        line.appendChild(document.createTextNode('You’ve earned ' + (g.t || 'a free gift') + '. '));
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'bundlist-offers__giftbtn';
        btn.textContent = root.getAttribute('data-gift-label') || 'Add my free gift';
        btn.addEventListener('click', function () {
          btn.disabled = true;
          fetch('/cart/add.js', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ id: giftId, quantity: 1 }] }) })
            .then(function () { document.dispatchEvent(new CustomEvent('cart:refresh')); update(); })
            .catch(function () { btn.disabled = false; });
        });
        line.appendChild(btn);
      }).catch(function () {});
    };
    update();
    document.addEventListener('cart:updated', update);
    document.addEventListener('cart:refresh', function () { setTimeout(update, 400); });
  }
  function init() {
    [].forEach.call(document.querySelectorAll('.bundlist-offers:not([data-ready])'), function (root) {
      root.setAttribute('data-ready', '');
      var s = root.querySelector('script[data-bundlist-offers]'), d;
      try { d = JSON.parse(s.textContent); } catch (e) { return; }
      var fmt = root.getAttribute('data-money');
      tiers(root, d, fmt);
      gifts(root, d, fmt);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  document.addEventListener('shopify:section:load', init);
})();
