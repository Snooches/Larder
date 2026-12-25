# Barcode scanning — task list

Goal: cut the time it takes to add new inventory by scanning barcodes instead of
searching/typing. Working through these one at a time, in order.

Status: `[ ]` open · `[~]` in progress · `[x]` done

## Tasks

- [~] **1. Camera access needs a secure context.** `getUserMedia` doesn't exist on
  plain `http://<lan-ip>`. **Decided:** a free DuckDNS name pointing at the server's
  LAN IP, with Caddy as an optional `proxy` service (`proxy/`, `.env.example`) getting
  a publicly trusted certificate via DNS-01. Chosen over our own domain because
  checkdomain has no usable DNS API and moving it isn't worth tying to this. Setup
  steps are in the README. Built and tested locally with an internal certificate.
  Router DNS-rebind exception is set. Remaining: `.env` on the server, first real
  certificate, phone VPN bypass for the new name, camera check on the phone.
- [ ] **2. Barcode decoding.** `BarcodeDetector` is Chrome-Android-only (unsure for
  Brave; absent on Linux desktop/Firefox). Likely a vendored WASM decoder (zxing) as
  the real implementation or fallback. No build step, no CDN dependency.
- [ ] **3. Product lookup.** Open Food Facts, server-side (no CORS, cacheable).
  Misses are guaranteed → fast manual fallback. Lookup must never block a scan.
- [ ] **4. Data model: barcode → item.** Scanning a known barcode must +1 the
  existing item, not duplicate it. Probably a separate barcode table (several
  barcodes per item). Open: archived items, EAN/UPC normalisation, unique constraint.
- [ ] **5. Filling in the rest of the form.** Lookup gives a name, not our 6
  categories / 5 units / location. Ask once per barcode, remember the answers
  (category, unit, location, cleaned-up name). Name editable before saving.
- [ ] **6. The scanning flow.** Continuous mode (scan → beep → +1 → next), unknown
  barcodes parked in a "needs details" queue. Camera ergonomics: rear camera,
  autofocus, torch toggle, small/curved codes.
- [ ] **7. Items without barcodes.** Homemade freezer meals, loose produce. Manual add
  stays; consider autocomplete from past names + remembered category/unit.
- [ ] **8. Testing.** Camera flows can't be tested headless. `localhost` counts as
  secure on the dev machine, but the phone (Brave) is the real test.

## Open questions

- What is slowest today: typing the name, or picking category/unit/location? Decides
  how much weight #5 and #7 carry versus the scanning itself.
- Scan-to-remove (taking things out): leaning towards out of scope for v1.
