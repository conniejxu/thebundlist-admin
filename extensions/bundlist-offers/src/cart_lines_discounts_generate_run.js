// The Bundlist: quantity breaks and free gifts, as one automatic product discount.
//
// Settings live on the discount (metafield $app:bundlist.offers), written by the app server:
//   { "breaks": [ { "id": "b1", "p": ["gid://shopify/Product/1", ...], "tiers": [ { "q": 2, "x": 10 }, { "q": 3, "x": 15 } ], "t": "Buy more, save more" } ],
//     "gifts":  [ { "id": "g1", "v": "gid://shopify/ProductVariant/9", "min": 75, "p": [], "q": 0, "t": "Free tote" } ] }
// Quantity breaks: every unit of the listed products counts toward one total (mix sizes and colors), and the best
// tier reached takes x percent off each of those lines. Free gift: once the cart reaches min (in the store's currency,
// converted for the shopper) or q items from list p, one unit of the gift variant is free. Gift lines never count
// toward a spend or a tier, kit items keep their kit price, and anything unexpected gives no discount, so checkout
// always works.

const NONE = { operations: [] };
const PRODUCT = /^gid:\/\/shopify\/Product\/\d{1,20}$/;
const VARIANT = /^gid:\/\/shopify\/ProductVariant\/\d{1,20}$/;

function cleanBreak(b) {
  if (!b || typeof b !== "object" || !Array.isArray(b.p) || !Array.isArray(b.tiers)) return null;
  const p = b.p.filter((x) => typeof x === "string" && PRODUCT.test(x));
  const tiers = b.tiers.filter((t) => t && Number.isInteger(t.q) && t.q >= 2 && t.q <= 100 && typeof t.x === "number" && t.x > 0 && t.x <= 90)
    .sort((a, c) => a.q - c.q);
  return p.length && tiers.length ? { p, tiers, t: typeof b.t === "string" ? b.t.slice(0, 60) : "" } : null;
}
function cleanGift(g) {
  if (!g || typeof g !== "object" || typeof g.v !== "string" || !VARIANT.test(g.v)) return null;
  const min = typeof g.min === "number" && g.min > 0 ? g.min : 0;
  const p = Array.isArray(g.p) ? g.p.filter((x) => typeof x === "string" && PRODUCT.test(x)) : [];
  const q = Number.isInteger(g.q) && g.q > 0 && p.length ? g.q : 0;
  if (!min && !q) return null;
  return { v: g.v, min, p, q, t: typeof g.t === "string" ? g.t.slice(0, 60) : "" };
}

export function cartLinesDiscountsGenerateRun(input) {
  const classes = (input && input.discount && input.discount.discountClasses) || [];
  if (classes.indexOf("PRODUCT") === -1) return NONE;
  const cfg = input.discount.offers && input.discount.offers.jsonValue;
  if (!cfg || typeof cfg !== "object") return NONE;
  const rate = Number(input.presentmentCurrencyRate) || 1;

  const lines = [];
  for (const l of (input.cart && input.cart.lines) || []) {
    const md = l.merchandise;
    if (!md || md.__typename !== "ProductVariant" || !md.product) continue;
    const each = Number(l.cost && l.cost.amountPerQuantity && l.cost.amountPerQuantity.amount);
    if (!isFinite(each) || each < 0 || !(l.quantity > 0)) continue;
    lines.push({ id: l.id, qty: l.quantity, each, variant: md.id, product: md.product.id, kit: !!(l.kit && l.kit.value), giftTag: !!(l.gift && l.gift.value) });
  }
  if (!lines.length) return NONE;

  // Best percent per line from quantity breaks.
  const best = new Map();
  const breaks = (Array.isArray(cfg.breaks) ? cfg.breaks : []).map(cleanBreak).filter(Boolean).slice(0, 50);
  for (const b of breaks) {
    const set = new Set(b.p);
    const mine = lines.filter((l) => !l.kit && !l.giftTag && set.has(l.product));
    const units = mine.reduce((t, l) => t + l.qty, 0);
    let tier = null;
    for (const t of b.tiers) if (units >= t.q) tier = t;
    if (!tier) continue;
    for (const l of mine) {
      const cur = best.get(l.id);
      if (!cur || tier.x > cur.x) best.set(l.id, { x: tier.x, msg: b.t || "Buy " + tier.q + ", save " + tier.x + "%" });
    }
  }
  const candidates = [];
  for (const l of lines) {
    const b = best.get(l.id);
    if (b) candidates.push({ message: b.msg, targets: [{ cartLine: { id: l.id } }], value: { percentage: { value: b.x } } });
  }

  // Free gifts: the spend counts full-price lines that aren't gifts, before any discount.
  const gifts = (Array.isArray(cfg.gifts) ? cfg.gifts : []).map(cleanGift).filter(Boolean).slice(0, 10);
  const used = new Set();
  for (const g of gifts) {
    const counted = lines.filter((l) => l.variant !== g.v && !l.giftTag);
    const spend = counted.reduce((t, l) => t + l.each * l.qty, 0);
    const set = new Set(g.p);
    const count = counted.filter((l) => set.has(l.product)).reduce((t, l) => t + l.qty, 0);
    const reached = (g.min && spend >= g.min * rate) || (g.q && count >= g.q);
    if (!reached) continue;
    const giftLine = lines.find((l) => l.variant === g.v && !l.kit && !used.has(l.id));
    if (!giftLine) continue;
    used.add(giftLine.id);
    // The gift replaces any quantity break on that line, and only one unit is free.
    const i = candidates.findIndex((c) => c.targets[0].cartLine.id === giftLine.id);
    if (i > -1) candidates.splice(i, 1);
    candidates.push({ message: g.t || "Free gift", targets: [{ cartLine: { id: giftLine.id, quantity: 1 } }], value: { percentage: { value: 100 } } });
  }

  return candidates.length ? { operations: [{ productDiscountsAdd: { candidates, selectionStrategy: "ALL" } }] } : NONE;
}
