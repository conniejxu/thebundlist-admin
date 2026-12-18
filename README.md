# The Bundlist

The app page for The Bundlist, a Shopify app for sets, multipacks, and build-your-own kits. It opens inside Shopify admin.

## Single-store copies

`fe.html` is the page for "Bundlist for Fur Elise" (Dev Dashboard app 461975650305), a private copy installed only on Fur Elise Pets. It is `index.html` with one change, the `shopify-api-key` on line 7. After any edit to `index.html`, rebuild it:

    sed '7s/1e86451679ac0598dfcb00e49cc7d984/d794e816c8c24215ac77b9fb6ec605a3/' index.html > fe.html
