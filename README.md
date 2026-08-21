# Larder

Inventory tracking for the cellar: freezer, pantry shelves, fridge, wherever food
gets kept. A small ASP.NET Core service with a SQLite database and a phone-friendly
web UI, meant to run in Docker on the home server and be used from a phone
standing in front of whichever shelf or freezer you're looking at.

## Why it is built this way

**A web app, not an Android app.** Updates mean pushing to the server; nobody has
to install an APK. It can still be added to the phone's home screen — it's a
proper PWA: manifest, icon set, and a service worker.

**The service worker doesn't make the app work offline.** It exists to satisfy
"Add to Home Screen" installability criteria and to survive a brief LAN blip
on the static shell (HTML/CSS/JS) — actual inventory data always needs the
API and is never cached; that stays a known gap. It's also network-first, not
cache-first: a normal load always prefers the freshest deploy over whatever's
cached, so there's no "stuck on an old version until you clear site data"
surprise. **It also needs a secure context (HTTPS, or `localhost`) to
register at all.** On the plain-HTTP LAN deployment this app is designed for,
that means the service worker activates fine when opened from the server
itself, but likely *not* from a phone hitting the LAN IP over Chrome/Android —
Chrome refuses to register service workers on insecure origins other than
`localhost`. iOS Safari's "Add to Home Screen" doesn't depend on a service
worker at all (it uses its own `apple-touch-icon` / `apple-mobile-web-app-*`
meta tags), so that path is unaffected. If this ever moves behind Tailscale
or another HTTPS front, the service worker starts working with zero code
changes.

The icons (`wwwroot/icons/`) are generated, not designed — a small Pillow
script draws the same cupboard glyph used as the in-app brand mark onto a flat
background at the sizes PWAs expect (192, 512, a padded 512 "maskable"
variant, and an iOS `apple-touch-icon`). Regenerate them with
`python3 scripts/make_icons.py` (needs Pillow) if the brand colours ever
change; there's no separate icon source file to keep in sync by hand.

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
worse than no rule. The "Oldest" view is just sorted by when it was added — still
useful for spotting what's been sitting the longest, without pretending to know
when it goes bad.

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
that already has items is blocked (`unit_partial_locked`), since it would
silently reinterpret all of that unit's existing history as double or half what
it actually is.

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

It listens on plain HTTP and has **no authentication** — it assumes a trusted
LAN. Do not port-forward it to the internet as-is. If you ever want access from
outside the house, put Tailscale in front rather than opening a port; that also
gets you real HTTPS certificates, which browsers require before they will grant
camera access, should barcode scanning ever become interesting.

## Data model

| Entity | Purpose |
| --- | --- |
| `Item` | A distinct thing in storage. Has no quantity field by design. |
| `StockChange` | One signed movement. The sum of these is the current stock. |
| `Location` | A physical place — a freezer basket, a pantry shelf. Has a `StorageKind`. |
| `Category` | Food type and its UI colour. |
| `Unit` | Unit of measure: name, abbreviation, step size, and whether it allows partial removal. |

`Location.Kind` is deliberately just `Freezer` / `Pantry` — a bigger fixed set
(fridge, cellar, ...) was tried and dropped: it read as more categories to
puzzle over than useful signal. It drives the UI accent colour and icon on
each group heading, so it's visually obvious where something lives without
reading the label. Seeded with two freezer locations (Korb, Hauptfach) and
three pantry shelves (Regal 1–3) — all editable afterwards, and the enum is a
one-line change if a fridge or cellar location becomes worth distinguishing.

All three catalogs (locations, categories, units) are managed from the
**Settings** tab: rename, re-colour, re-order, or delete, with delete blocked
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
| `GET` | `/api/items/oldest` | Sorted by date added — the buried-at-the-back view |
| `GET` | `/api/items/{id}` | Item plus full movement history |
| `POST` | `/api/items` | Initial quantity becomes the first log entry |
| `PATCH` | `/api/items/{id}` | Only the supplied fields change |
| `POST` | `/api/items/{id}/stock` | `{ "delta": -1 }`. Refuses to go negative |
| `DELETE` | `/api/items/{id}/stock/latest` | Undo the last movement |
| `DELETE` | `/api/items/{id}` | Archives; `?purge=true` really deletes |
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
- No tests yet.
