# Barcode scanning — task list

Goal: find an item by scanning it instead of typing its name. Most of the time the
item is already in the database and only its amount changes, **up or down**; typing
the name to find it is what takes longest. Creating new items is the rarer case.

Status: `[ ]` open · `[~]` in progress · `[x]` done

## Tasks

- [x] **1. Secure context for the camera.** HTTPS via the optional Caddy `proxy`
  service and a DuckDNS name (see README). Live, and loads on the phone.
- [x] **2. Data model: barcode → item.** `Barcode` table, several per item. Archived
  items keep theirs and can be brought back by scanning. UPC-A is stored as EAN-13.
- [x] **3. Barcode decoding.** Vendored zxing-wasm, always used.
- [x] **4. Scan → item → adjust.** Scanning alone never changes the amount.
- [x] **5. Linking unknown barcodes.** Pick an existing item or create a new one;
  "Wrong item?" corrects a bad match.
- [x] **6. Testing on the phone (Brave).** Works with real products.

- [x] **7. Codes other than EAN.** Found during a full inventory: wholesale and import
  packaging was silently ignored. Other codes are now listed under the camera and used
  when tapped.

## Later, only if still needed

- **Product name lookup** (Open Food Facts, server-side) to prefill new items. Only
  helps the rare case, and must never block a scan.
- **Items without barcodes** (homemade freezer meals, loose produce) still use search.
