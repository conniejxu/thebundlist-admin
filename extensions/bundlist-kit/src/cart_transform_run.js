// The Bundlist: build-your-own kit pricing.
//
// The kit builder adds each picked item to the cart with a hidden line property "_bundlist_kit" = "<kit id>:<pick id>".
// This function finds the lines that share one value, checks them against the kit the store set up, and merges them
// into one bundle line at the kit price. Anything that does not check out is left alone, so the shopper keeps normal
// items at normal prices and checkout always works.
//
// Kit settings live on the cart transform (metafield bundlist.kits):
//   { "<kit id>": { "v": "<parent variant gid>", "n": <items in a kit>, "m": "p" | "f", "x": <percent off | fixed price>, "t": "<title>" } }
// Each product a kit may contain carries metafield bundlist.kits = ["<kit id>", ...].

const NO_CHANGES = { operations: [] };
const KEY = /^([A-Za-z0-9_-]{1,40}):([A-Za-z0-9_-]{1,40})$/;

function asList(v) {
  return Array.isArray(v) ? v.map(String) : [];
}

function validKit(k) {
  return !!k && typeof k === "object" &&
    typeof k.v === "string" && k.v.indexOf("gid://shopify/ProductVariant/") === 0 &&
    Number.isInteger(k.n) && k.n >= 2 && k.n <= 30 &&
    (k.m === "p" || k.m === "f") &&
    typeof k.x === "number" && isFinite(k.x) && k.x >= 0;
}

export function cartTransformRun(input) {
  const kits = input && input.cartTransform && input.cartTransform.kits && input.cartTransform.kits.jsonValue;
  if (!kits || typeof kits !== "object") return NO_CHANGES;
  const rate = Number(input.presentmentCurrencyRate) || 1;

  const groups = new Map();
  for (const line of input.cart.lines) {
    const tag = line.kit && line.kit.value;
    if (!tag) continue;
    const m = KEY.exec(tag);
    if (!m) continue;
    if (!groups.has(tag)) groups.set(tag, { kitId: m[1], lines: [] });
    groups.get(tag).lines.push(line);
  }

  const operations = [];
  for (const group of groups.values()) {
    const kit = Object.prototype.hasOwnProperty.call(kits, group.kitId) ? kits[group.kitId] : null;
    if (!validKit(kit)) continue;

    let ok = true, units = 0, total = 0;
    for (const line of group.lines) {
      const md = line.merchandise;
      if (!md || md.__typename !== "ProductVariant") { ok = false; break; }
      // The kit's own parent can never be one of its parts.
      if (md.id === kit.v) { ok = false; break; }
      const allowed = asList(md.product && md.product.kits && md.product.kits.jsonValue);
      if (allowed.indexOf(group.kitId) === -1) { ok = false; break; }
      const each = Number(line.cost && line.cost.amountPerQuantity && line.cost.amountPerQuantity.amount);
      if (!isFinite(each) || each < 0) { ok = false; break; }
      units += line.quantity;
      total += each * line.quantity;
    }
    // Whole kits only: 3 items, or 6 for two of the same kit, never 4.
    if (!ok || units === 0 || units % kit.n !== 0) continue;
    const count = units / kit.n;
    // Every line must split evenly across the kits, because a merged line has one quantity.
    if (group.lines.some((l) => l.quantity % count !== 0)) continue;

    let percent;
    if (kit.m === "p") {
      percent = Math.min(kit.x, 100);
    } else {
      const target = kit.x * rate * count;
      percent = total > 0 && target < total ? (1 - target / total) * 100 : 0;
    }
    percent = Math.max(0, Math.min(100, Math.round(percent * 10000) / 10000));

    const op = {
      cartLines: group.lines.map((l) => ({ cartLineId: l.id, quantity: l.quantity })),
      parentVariantId: kit.v,
    };
    if (typeof kit.t === "string" && kit.t) op.title = kit.t.slice(0, 120);
    // Show the shopper what they picked, because the merged line only carries the kit's name.
    const picks = group.lines.map((l) => {
      const md = l.merchandise, each = l.quantity / count;
      const name = String((md.product && md.product.title) || "").trim();
      const variant = String(md.title || "").trim();
      const label = variant && variant !== "Default Title" && variant !== name ? name + " (" + variant + ")" : name;
      return label ? (each > 1 ? each + " x " + label : label) : "";
    }).filter(Boolean);
    if (picks.length) op.attributes = [{ key: "Includes", value: picks.join(", ").slice(0, 480) }];
    if (percent > 0) op.price = { percentageDecrease: { value: percent } };
    operations.push({ linesMerge: op });
  }
  return operations.length ? { operations } : NO_CHANGES;
}
