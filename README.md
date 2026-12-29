# Larder

Inventory tracking for the cellar: freezer, pantry shelves, fridge, wherever food
gets kept. A small ASP.NET Core service with a SQLite database and a phone-friendly
web UI, meant to run in Docker on the home server and be used from a phone
standing in front of whichever shelf or freezer you're looking at.

## Why it is built this way

**A web app, not an Android app.** Updates mean pushing to the server; nobody has
to install an APK. Over HTTPS it can be installed from the browser and then opens
in its own window.

**REST + JSON, not gRPC.** Browsers cannot speak native gRPC — it would require
gRPC-Web plus a protobuf codegen step in the frontend build, in exchange for
benefits that only appear when many services talk to each other. There is one
service here. The endpoint handlers are thin wrappers over the data layer, so
adding a gRPC surface later would not mean a rewrite.

**Quantity is never stored.** The `StockChange` table is an append-only log of
movements, and current stock is their sum. This gives history, consumption rates
and a correct undo for free — which matters when data entry happens one-handed in
a cold cellar.

**Every unit is an integer.** SQLite has no real decimal type; EF Core stores
`decimal` as TEXT, and summing TEXT gives wrong totals. Grams and millilitres are
therefore stored in base units and only converted to kg/l for display.

**Timestamps are `DateTime`, never `DateTimeOffset`.** Same family of problem:
SQLite cannot `ORDER BY` a `DateTimeOffset` at all, and EF throws
`NotSupportedException` at query-translation time rather than at compile time —
so it only shows up as a 500 at runtime. History is sorted on every read, so the
type has to be one SQLite can order. Times are server-local, which is also the
phone's local time.

**No shelf-life rules, no best-before dates.** An earlier version tried to flag
food as "past its recommended time" using a per-category rule of thumb (fish 3
months, beef 12, etc). Dropped: entering a best-before on every item logged in
was never going to happen in practice, and a rule that only sometimes applies is
worse than no rule. Each row still shows "added N days/months ago," so age is
always visible at a glance without pretending to know when something goes bad.

**Units are data, not an enum.** Locations and categories were already editable
from Settings; units (`Unit` entity: name, abbreviation, step size) followed the
same pattern rather than staying a fixed C# enum, so a jar-based pantry or a
bulk-buying household can add "Jars" or "Crates" without a code change.

**Backend errors are codes, not English sentences.** Validation failures return
short machine tokens like `name_required` or `delta_exceeds:4:99` in the
`ProblemDetails.errors` dict instead of prose. The frontend's `i18n.js` maps each
code to the active locale. This is the one place the backend and frontend share a
contract beyond the DTOs — a new validation error needs a code added on both
sides, listed in `errors.*` in `i18n.js`.

**Opened containers are halves, not decimals.** A jar or bag often sits around
part-used rather than emptied in one go. `Unit.AllowsPartial` marks which units
work that way; for those, every `StockChange.Delta` secretly counts *halves*
instead of whole units — a `+` tap sends `2×step` (one whole new unit), a `−`
tap sends `step` (half a unit, "opened"). The database and API never see a
fraction; only the client divides by two for display, and only for units with
the flag set. This preserves the integer-only ledger above rather than adding a
decimal column. One deliberate limitation: the ledger only tracks an aggregate
amount, so "one sealed jar + one two-thirds-used jar" and "two half-used jars"
both just read as "1.5" — there's no way to represent *how many* containers are
currently open, only the rough total left. Toggling `AllowsPartial` on a unit
that already has items *recalculates* rather than blocking: it appends one
`Correction` StockChange per affected item (archived ones too) that brings
its running total to the right number under the new scale — halves double
into whole units cleanly going one way; going the other way, an item's
opened half is simply dropped, since there's nothing more precise to round
it to. History is only ever added to, never rewritten. The frontend confirms
before sending this, since it's a bulk change to numbers the household is
trusting.

**Emptied items stay visible, sink to the bottom, and only reorder on a fresh
load.** Hitting zero doesn't drop an item from the Stock list — it's still
there, at the bottom of its location's group, with its "−" button replaced by
an "×" that archives it outright. The frontend fetches `?includeEmpty=true`
and freezes the display order (`state.stockOrder`) at the moment the view is
actually loaded (page load, tapping the logo, navigating back from Add); every
refresh in between — a stock tap, an undo, an archive — reuses that frozen
order and only updates the numbers. Otherwise emptying an item while looking
at the list would yank it to the bottom mid-glance, and restocking it via `+`
would yank it back up just as abruptly. The reshuffle happens once, the next
time the view is genuinely reloaded.

**No bottom nav.** Stock is the only real "home" — Oldest was dropped
entirely (each row already shows its own age; a dedicated sorted view stopped
earning its keep once emptied items also stayed visible in place), and Add /
Settings are infrequent enough to live as small icon buttons in the header
instead of claiming a whole row of screen height for four destinations. There
is deliberately no dedicated "back to Stock" button; tapping the brand/logo
does that, the same convention most websites already use for "go home."

**Tapping a category chip filters Stock by it.** `state.categoryFilter`
stores just the category *id*, not a snapshot of its name/colour — the
filter pill under the search bar looks those up fresh against
`state.categories` on every render. That means renaming or recolouring a
category in Settings while its filter is active shows up immediately, and
if the category gets deleted outright the filter silently clears itself
next render instead of pointing at nothing. Items without a barcode carry a
small struck-through barcode that filters the same way; the two combine.

**Tapping an item's title opens an edit view — the same form Add uses.**
`state.editingId` tells `renderAdd()` to pre-fill from `state.items` and the
submit handler to `PATCH` instead of `POST`. Name, category, location,
notes, and current stock are all editable; **unit is deliberately not**.
Category and location are simple reassignments with no numeric
consequences, but two arbitrary units have no principled conversion between
them the way whole-units-to-halves did for `AllowsPartial` — there's no
sensible answer to "6 Dosen become how many Säcke."

**The shopping list is one integer, not a flag plus a count.** Tapping the
"+cart" button on a Stock row increments `Item.RestockAmount`; there is no
separate boolean for "is this on the list" because there's nothing it would
mean that `RestockAmount > 0` doesn't already say. Repeated taps just add up
— useful when you notice you're low on something and again a week later
before you've actually restocked. Removing an item from the list (or
clearing the whole list) is nothing more than setting the amount back to
zero, which is also why it's a plain `POST .../restock` with a `delta`
rather than a `PATCH` with an absolute value: two taps from two different
views, or a retried request on a flaky phone connection, add up correctly
instead of one clobbering the other. The added-date and location that used
to sit on every Stock card were dropped once the list started needing room
for this button — they're still in the API response, just not shown there.

**Copying the shopping list uses the deprecated `execCommand('copy')`, not
the Clipboard API.** `navigator.clipboard.writeText()` requires a secure
context (HTTPS or `localhost`), and the HTTPS proxy is optional — the app
also has to work over plain HTTP on the LAN. `execCommand('copy')` is old enough to be marked obsolete in the spec,
but every relevant browser still supports it, and unlike the modern API it
works with a plain user click over plain HTTP. Each line is formatted as
`{amount}x {name}` so it pastes straight into most phone shopping-list apps.

**Scanning a barcode finds an item; it never changes stock by itself.** Most of
the time the item already exists and only its amount changes, in either
direction, so the scanner replaces typing a name, nothing more. That avoids an
"in or out" mode that could be set wrong, and makes a double scan harmless.
Barcodes are learned: the first scan of a product asks which item it is, and
`Barcode` remembers the answer. One item can have many codes (two brands of the
same rice), one code belongs to one item, and picking a different item moves it.
Scanning an archived item offers to bring it back instead of starting a duplicate.

**Only EANs are acted on by themselves; other codes wait for a tap.** Wholesale
cartons and imports often carry no EAN but one or more ITF-14, GS1-128, Code 128 or
2D codes. Any of those might be a batch or shipping number that's different on the
next delivery, and only a person can tell, so they're listed under the camera and
used when tapped. Codes used before show their item's name. From GS1 codes only the
product number is kept, dropping batch, date and weight. A carton's number stays
separate from the single pack's; both can be matched to the same item.

**Installable, but no service worker.** `manifest.webmanifest` gives Larder its own
window, icon and a "Scannen" shortcut (`/?view=scan`). Offline support would need a
service worker, which can leave phones on a stale version of the app, and changing
stock offline would need a queue and conflict handling. The Wi-Fi reaches every
shelf, so neither is worth it here.

**The barcode decoder is vendored, and always used.** `wwwroot/vendor/zxing` is
[zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), the unmodified reader
build from the npm package. Browsers' own `BarcodeDetector` is missing on desktop
and patchy on Android; one decoder means one behaviour to test. It's fetched only
when the scanner is opened. To update it, replace both files and the version in
the two paths at the top of `scanner.js`.

Current stock isn't a stored column, so editing it works the same way the
`AllowsPartial` recalculation does: the backend appends one `Correction`
`StockChange` bringing the ledger to the requested total (skipped entirely
if the value didn't actually change, so re-saving a form doesn't pollute
history with no-op rows). The field shows and accepts the *real* quantity
(possibly `X.5` for a unit that allows partial removal) and converts to raw
halves before it hits the wire, same as everywhere else that touches
quantity.

## Running it locally

Requires the .NET 10 SDK:

```bash
sudo apt install -y dotnet-sdk-10.0
```

Then:

```bash
cd src/Larder.Api
dotnet run
```

The database is created and migrated automatically on first start at
`src/Larder.Api/data/larder.db`. Open <http://localhost:5000>.

## Running it in Docker

Installing `docker.io` does not add you to the `docker` group, so the first run
will fail with a permission error until you do:

```bash
sudo usermod -aG docker "$USER"   # then log out and back in
```

Then:

```bash
docker compose up --build
```

Then <http://localhost:8080>, or `http://<server-hostname>:8080` from a phone on
the same network.

The database lives in the `larder-data` named volume, so rebuilding the image
never touches your data. To back it up:

```bash
docker compose cp larder:/data/larder.db ./larder-backup.db
```

Set `TZ` in `docker-compose.yml` to your zone. The app stamps "added on" dates
from local time, so a container running in UTC will misdate things added late in
the evening.

## Deploying to the home server

```bash
# on the server
git clone <this repo> larder && cd larder
docker compose up -d --build
```

It listens on plain HTTP on port 8080 and has **no authentication** — it assumes
a trusted LAN. Do not port-forward it to the internet, with or without HTTPS. If
you ever want access from outside the house, put a VPN in front rather than
opening a port.

### HTTPS

Browsers only grant camera access on HTTPS, so barcode scanning needs it. The
optional `proxy` service is Caddy with a publicly trusted certificate for a free
[DuckDNS](https://www.duckdns.org) name that points at the server's LAN address.
Phones need nothing installed, and the server stays unreachable from outside:
the certificate is issued through a DNS record, not an incoming connection.

1. Create a name on DuckDNS and set its IP to the server's LAN address.
2. On the server, `cp .env.example .env`, `chmod 600 .env`, and fill in the name
   and token.
3. Many routers drop DNS answers that point into the LAN ("DNS rebind
   protection"). On a FRITZ!Box, add the name under Heimnetz → Netzwerk →
   Netzwerkeinstellungen → DNS-Rebind-Schutz.
4. `docker compose up -d --build`, then open `https://<name>.duckdns.org`.

Certificates renew automatically. If one doesn't appear, check
`docker compose logs proxy`.

## Data model

| Entity | Purpose |
| --- | --- |
| `Item` | A distinct thing in storage. Has no quantity field by design. |
| `StockChange` | One signed movement. The sum of these is the current stock. |
| `Location` | A physical place — a freezer basket, a pantry shelf. Has a `StorageKind`. |
| `Category` | Food type and its UI colour. |
| `Barcode` | A product code matched to an item. Several can point at the same one. |
| `Unit` | Unit of measure: name, abbreviation, step size, and whether it allows partial removal. |

`Location.Kind` is deliberately just `Freezer` / `Pantry` — a bigger fixed set
(fridge, cellar, ...) was tried and dropped: it read as more categories to
puzzle over than useful signal. It drives the UI accent colour and icon on
each group heading, so it's visually obvious where something lives without
reading the label. Seeded with two freezer locations (Korb, Hauptfach) and
three pantry shelves (Regal 1–3) — all editable afterwards, and the enum is a
one-line change if a fridge or cellar location becomes worth distinguishing.

**One location can be flagged as the default for new items.**
`Location.IsDefault` pre-selects that location in the Add form instead of
whatever happens to sort first — most items added day-to-day go to the same
shelf, and re-picking it every time was pure friction. It's a plain bool
rather than a household-wide "default location id" setting: the endpoint
that flips one location's flag on clears it from every other row in the
same request, so there's never more than one to keep in sync, and it's
editable from Settings exactly like everything else in these catalogs.

All three catalogs (locations, categories, units) are managed from
**Settings** (the gear icon, top-right): rename, re-colour, re-order, or
delete, with delete blocked
server-side while any item still references the entry. `formatQty` in
`app.js` still special-cases units abbreviated `g` or `ml` for smart kg/l
display — dormant with the current German container-unit seed (Beutel, Dose,
Glas, Paket, Sack), but it activates again the moment such a unit exists.

## Language

English and German, toggled with the flag buttons top-right of the header.
Locale is stored in `localStorage` and defaults to the browser's language on
first visit. `wwwroot/i18n.js` holds the dictionary — a flat `{ en: {...}, de:
{...} }` object plus a `t(key, params)` lookup with `{placeholder}` interpolation
and an English fallback for anything missing, so a partial translation never
breaks the UI.

**What is and isn't translated:** app chrome (labels, buttons, empty states,
validation messages) is. User-entered data — item names, notes, and the
locations/categories/units you type into Settings — is not, the same way a
notes app doesn't translate what you type into it. The current seed data
(locations, categories, units) is German starting data, chosen for this
household; rename or replace any of it from Settings.

## API

| Method | Route | Notes |
| --- | --- | --- |
| `GET` | `/api/items` | `?includeEmpty=true` also returns items at zero |
| `GET` | `/api/items/{id}` | Item plus full movement history |
| `POST` | `/api/items` | Initial quantity becomes the first log entry. Optional `barcode` is matched to the new item |
| `PATCH` | `/api/items/{id}` | Only the supplied fields change. `quantity` corrects the ledger, doesn't overwrite it |
| `POST` | `/api/items/{id}/stock` | `{ "delta": -1 }`. Refuses to go negative |
| `POST` | `/api/items/{id}/restock` | `{ "delta": 1 }` on the shopping-list amount. Clamps at 0 instead of refusing |
| `POST` | `/api/items/shopping-list/clear` | Zeroes every item's shopping-list amount in one round trip |
| `DELETE` | `/api/items/{id}/stock/latest` | Undo the last movement |
| `DELETE` | `/api/items/{id}` | Archives; `?purge=true` really deletes |
| `POST` | `/api/items/{id}/restore` | Un-archives |
| `GET` | `/api/barcodes?code=…` | The matched item, or `item: null` if the code is unknown |
| `PUT` | `/api/barcodes` | `{ "code": "…", "itemId": 1 }`. Matches the code, moving it if it belonged to another item |
| `GET`/`POST`/`PATCH`/`DELETE` | `/api/locations` | `DELETE` refuses while items remain |
| `GET`/`POST`/`PATCH`/`DELETE` | `/api/categories` | `DELETE` refuses while items remain |
| `GET`/`POST`/`PATCH`/`DELETE` | `/api/units` | `DELETE` refuses while items remain |
| `GET` | `/api/health` | Used by the compose healthcheck |

Validation errors come back as `ProblemDetails` with short codes in `errors`
(e.g. `{"delta": ["delta_exceeds:4:99"]}`) rather than English text — see
"Backend errors are codes" above.

## Known gaps

- No authentication. Trusted-LAN assumption.
- Online only. If a location's WiFi turns out to be worse than expected, the
  frontend needs an IndexedDB cache and a queue for writes.
- English and German only. Adding a third language means a new block in
  `i18n.js` — no other code changes.
- Barcodes that shops print on weighed goods (cheese, meat) encode the weight or
  price, so every packet has a different code and is asked about again.
- No tests yet.
