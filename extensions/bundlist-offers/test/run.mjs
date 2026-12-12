// Checks for the offers function. Run: node test/run.mjs
import { cartLinesDiscountsGenerateRun as run } from "../src/cart_lines_discounts_generate_run.js";
let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const P = (n) => `gid://shopify/Product/${n}`, V = (n) => `gid://shopify/ProductVariant/${n}`;
const line = (id, product, variant, qty, price, extra = {}) => ({ id: `gid://shopify/CartLine/${id}`, quantity: qty, kit: extra.kit ? { value: "k:a" } : null, gift: extra.gift ? { value: "1" } : null,
  cost: { amountPerQuantity: { amount: String(price) } }, merchandise: { __typename: "ProductVariant", id: V(variant), product: { id: P(product) } } });
const cfg = {
  breaks: [{ id: "b1", p: [P(1), P(2)], tiers: [{ q: 3, x: 15 }, { q: 2, x: 10 }], t: "Treat bundle savings" }, { id: "b2", p: [P(2)], tiers: [{ q: 2, x: 20 }] }],
  gifts: [{ id: "g1", v: V(90), min: 75, t: "Free tote" }, { id: "g2", v: V(91), p: [P(5)], q: 2, t: "Free sample" }],
};
const input = (lines, c = cfg, classes = ["PRODUCT"], rate = "1.0") => ({ presentmentCurrencyRate: rate, cart: { lines }, discount: { discountClasses: classes, offers: c ? { jsonValue: c } : null } });
const cands = (r) => (r.operations[0] ? r.operations[0].productDiscountsAdd.candidates : []);
const pctFor = (r, id) => { const c = cands(r).find((x) => x.targets[0].cartLine.id === `gid://shopify/CartLine/${id}`); return c ? c.value.percentage.value : 0; };

let r = run(input([line(1, 1, 11, 1, 20)]));
check("one unit, no break", r.operations.length === 0);
r = run(input([line(1, 1, 11, 2, 20)]));
check("two units reach the first tier", pctFor(r, 1) === 10 && cands(r)[0].message === "Treat bundle savings" && r.operations[0].productDiscountsAdd.selectionStrategy === "ALL");
r = run(input([line(1, 1, 11, 1, 20), line(2, 1, 12, 1, 20), line(3, 2, 21, 1, 30)]));
check("mix sizes and products toward one tier", pctFor(r, 1) === 15 && pctFor(r, 2) === 15 && pctFor(r, 3) === 15);
r = run(input([line(1, 2, 21, 2, 30)]));
check("best offer per line wins", pctFor(r, 1) === 20);
r = run(input([line(1, 3, 31, 5, 20)]));
check("products outside the offer get nothing", r.operations.length === 0);
r = run(input([line(1, 1, 11, 3, 20, { kit: true })]));
check("kit items keep their kit price", r.operations.length === 0);
r = run(input([line(1, 1, 11, 3, 20)], cfg, ["ORDER"]));
check("no product class, no discount", r.operations.length === 0);
r = run(input([line(1, 1, 11, 3, 20)], null));
check("no settings, no discount", r.operations.length === 0);
r = run(input([line(1, 1, 11, 3, 20)], { breaks: [{ p: ["bad"], tiers: [{ q: 2, x: 10 }] }, { p: [P(1)], tiers: [{ q: 1, x: 10 }, { q: 2, x: 95 }] }] }));
check("bad settings are ignored", r.operations.length === 0);

// Gifts.
r = run(input([line(1, 3, 31, 1, 80), line(2, 9, 90, 1, 12)]));
check("spend reached: one gift free", pctFor(r, 2) === 100 && cands(r).find((c) => c.message === "Free tote").targets[0].cartLine.quantity === 1);
r = run(input([line(1, 3, 31, 1, 70), line(2, 9, 90, 1, 12)]));
check("gift doesn't count toward its own spend", r.operations.length === 0);
r = run(input([line(1, 3, 31, 1, 80)]));
check("no gift in cart, nothing to discount", r.operations.length === 0);
r = run(input([line(1, 3, 31, 1, 60), line(2, 9, 90, 1, 12)], cfg, ["PRODUCT"], "1.3"));
check("spend converts to the shopper's currency", r.operations.length === 0);
r = run(input([line(1, 3, 31, 1, 100), line(2, 9, 90, 1, 12)], cfg, ["PRODUCT"], "1.3"));
check("converted spend reached", pctFor(r, 2) === 100);
r = run(input([line(1, 5, 51, 2, 10), line(2, 9, 91, 1, 5)]));
check("item count gift", pctFor(r, 2) === 100);
r = run(input([line(1, 5, 51, 1, 10), line(2, 9, 91, 1, 5)]));
check("item count not reached", r.operations.length === 0);
r = run(input([line(1, 3, 31, 1, 80), line(2, 9, 90, 1, 12, { gift: true }), line(3, 9, 92, 1, 40, { gift: true })]));
check("tagged gift lines never count toward spend", pctFor(r, 2) === 100);
r = run(input([line(1, 3, 31, 1, 40), line(2, 9, 92, 1, 40, { gift: true }), line(3, 9, 90, 1, 12)]));
check("a tagged line can't push the cart over", r.operations.length === 0);
r = run(input([line(1, 3, 31, 1, 80), line(2, 1, 90, 3, 12)], { breaks: [{ p: [P(1)], tiers: [{ q: 2, x: 10 }] }], gifts: [{ v: V(90), min: 75 }] }));
check("gift replaces a break on the same line", cands(r).length === 1 && pctFor(r, 2) === 100 && cands(r)[0].message === "Free gift");
r = run(input([line(1, 3, 31, 1, 80), line(2, 9, 90, 1, 12)], { gifts: [{ v: V(90) }] }));
check("gift with no rule is ignored", r.operations.length === 0);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
