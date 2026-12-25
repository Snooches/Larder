'use strict';

// Larder — no build step, no framework. Small enough that plain DOM is
// clearer than any abstraction, and it means the Docker image needs no Node.
// Translation helpers (t, formatAge, formatDateTime, translateApiError,
// getLocale/setLocale) come from i18n.js, loaded before this file.

const state = {
  view: 'stock',
  items: [],
  locations: [],
  categories: [],
  units: [],
  query: '',
  expandedId: null,
  history: [],
  // A category id, or null. Looked up fresh against state.categories at
  // render time rather than cached from the clicked item, so a rename/
  // recolour in Settings is reflected immediately and a deleted category
  // makes the filter self-clear instead of showing something broken.
  categoryFilter: null,
  // The item id currently being edited, or null. renderAdd() reuses the same
  // form for both add and edit — when set, it pre-fills from state.items and
  // the submit handler PATCHes instead of POSTing.
  editingId: null,
  // Frozen display order for the Stock list — an array of item ids. Only
  // recomputed on a "fresh" load (tab switch, page load), never on the
  // refresh that follows a stock tap, so emptying an item doesn't yank it
  // to the bottom while you're still looking at the list.
  stockOrder: null,
};

// ---------------------------------------------------------------- utilities

const $ = (sel) => document.querySelector(sel);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function say(msg, isError = false) {
  const el = $('#status');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.toggle('ok', !isError && !!msg);
  if (msg && !isError) setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 2500);
}

/** Reused in every empty state — the generic brand mark, not tied to a kind. */
const emptyIcon = '<svg aria-hidden="true"><use href="#mark"/></svg>';

/** One icon per storage kind, shown next to its group heading. */
const KIND_ICON = { Freezer: 'flake', Pantry: 'wheat' };
const kindIcon = (kind) => `<svg aria-hidden="true"><use href="#${KIND_ICON[kind] ?? 'wheat'}"/></svg>`;
const KINDS = ['Freezer', 'Pantry'];

/** "category" pluralizes irregularly; the others don't. Used to build API routes. */
const CATALOG_ROUTE = { location: 'locations', category: 'categories', unit: 'units' };

async function api(path, options) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (res.status === 204) return null;

  const body = await res.text();
  const data = body ? JSON.parse(body) : null;

  if (!res.ok) throw new Error(translateApiError(data, res.status));
  return data;
}

/**
 * Grams and millilitres get smart kg/l display; everything else is just
 * "{qty} {abbr}". For units that allow partial removal, the raw ledger
 * counts HALVES rather than whole units (see Unit.AllowsPartial on the
 * backend) — an odd raw value means one container is opened with roughly
 * half used. Returns { text, hasHalf } so the caller can show a badge for
 * that opened remainder rather than a bare fraction.
 */
function formatQty(rawQty, abbr, allowsPartial) {
  if (allowsPartial) {
    const whole = Math.floor(rawQty / 2);
    return { text: `${whole} ${abbr}`, hasHalf: rawQty % 2 !== 0 };
  }
  const a = (abbr || '').toLowerCase();
  if (a === 'g' && rawQty >= 1000) return { text: `${(rawQty / 1000).toFixed(rawQty % 1000 === 0 ? 0 : 1)} kg`, hasHalf: false };
  if (a === 'ml' && rawQty >= 1000) return { text: `${(rawQty / 1000).toFixed(rawQty % 1000 === 0 ? 0 : 1)} l`, hasHalf: false };
  return { text: `${rawQty} ${abbr}`, hasHalf: false };
}

/** Reads every [data-field] input inside a container into a plain object. */
function readFields(container) {
  const out = {};
  container.querySelectorAll('[data-field]').forEach((el) => {
    if (el.type === 'checkbox') out[el.dataset.field] = el.checked;
    else out[el.dataset.field] = el.type === 'number' ? Number(el.value) : el.value;
  });
  return out;
}

// ------------------------------------------------------------------ loading

async function loadCatalog() {
  [state.locations, state.categories, state.units] = await Promise.all([
    api('/api/locations'),
    api('/api/categories'),
    api('/api/units'),
  ]);
}

/**
 * Position for a fresh load: server order is already Location, then Name —
 * stable-partition each location's run so emptied items sink to the end of
 * their own group without disturbing anything else's relative order.
 */
function freshStockOrder(items) {
  const groups = [];
  for (const item of items) {
    const g = groups[groups.length - 1];
    if (!g || g.locationId !== item.locationId) groups.push({ locationId: item.locationId, items: [item] });
    else g.items.push(item);
  }
  return groups
    .flatMap((g) => [...g.items.filter((i) => i.quantity > 0), ...g.items.filter((i) => i.quantity <= 0)])
    .map((i) => i.id);
}

/** Re-orders freshly fetched items to match a frozen id order; anything new falls in at the end. */
function applyStockOrder(items, order) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const ordered = order.map((id) => byId.get(id)).filter(Boolean);
  const seen = new Set(ordered.map((i) => i.id));
  return [...ordered, ...items.filter((i) => !seen.has(i.id))];
}

/**
 * `fresh` recomputes the Stock list's display order from scratch — pass it
 * on a real view load (header nav, page load, navigating in from Add), not
 * after a stock tap, undo, or archive, which should update numbers in place
 * without reshuffling the list the user is currently looking at.
 */
async function refresh(fresh = false) {
  try {
    const items = await api('/api/items?includeEmpty=true');
    if (fresh || !state.stockOrder) state.stockOrder = freshStockOrder(items);
    state.items = applyStockOrder(items, state.stockOrder);
    render();
  } catch (err) {
    say(err.message, true);
  }
}

// ----------------------------------------------------------------- rendering

function renderChrome() {
  const brand = $('[data-nav="stock"]');
  const addBtn = $('[data-nav="add"]');
  const shoppingBtn = $('[data-nav="shopping"]');
  const settingsBtn = $('[data-nav="settings"]');
  if (brand) brand.title = t('tabs.stock');
  if (addBtn) addBtn.setAttribute('aria-label', t('tabs.add'));
  if (shoppingBtn) shoppingBtn.setAttribute('aria-label', t('tabs.shopping'));
  if (settingsBtn) settingsBtn.setAttribute('aria-label', t('tabs.settings'));
  document.querySelectorAll('.lang-btn').forEach((lb) =>
    lb.classList.toggle('active', lb.dataset.locale === getLocale()));
  document.documentElement.lang = getLocale();
}

function render() {
  renderChrome();

  const view = $('#view');
  if (state.view === 'add') view.innerHTML = renderAdd();
  else if (state.view === 'settings') view.innerHTML = renderSettings();
  else if (state.view === 'shopping') view.innerHTML = renderShoppingList();
  else view.innerHTML = renderStock();
}

function itemRow(item) {
  const id = item.id;
  const detail = state.expandedId === id ? renderDetail(item) : '';

  // For units that allow partial removal, the ledger counts halves: a '+'
  // must always land on a whole new unit (2*step), a '-' takes half a step.
  // Non-partial units are unchanged — both buttons move by the full step.
  const incStep = item.unitAllowsPartial ? item.unitStepSize * 2 : item.unitStepSize;
  const decStep = item.unitStepSize;

  const qty = formatQty(item.quantity, item.unitAbbreviation, item.unitAllowsPartial);
  const openedBadge = qty.hasHalf
    ? `<span class="qty-opened"><svg aria-hidden="true"><use href="#half"/></svg>${esc(t('row.opened'))}</span>`
    : '';

  // At zero, "-" has nothing left to do — swap it for a remove action
  // (same archive endpoint as the detail panel's button) rather than just
  // disabling it. "+" stays as-is; restocking works the same at any quantity.
  const leftButton = item.quantity <= 0
    ? `<button class="step danger" data-act="archive" data-id="${id}" aria-label="${esc(t('detail.archive'))}">×</button>`
    : `<button class="step" data-act="dec" data-id="${id}" data-step="${decStep}" aria-label="-">−</button>`;

  // --cat drives the chip gradient and the lit edge on the card; data-kind
  // hooks the per-location-kind accent (freezer/fridge/pantry/cellar/other).
  return `
    <div class="row" data-kind="${esc(item.locationKind)}" style="--cat:${esc(item.categoryColour)}">
      ${leftButton}
      <div class="row-main" data-act="expand" data-id="${id}">
        <button class="row-name" data-act="edit-item" data-id="${id}">${esc(item.name)}</button>
        <div class="row-meta">
          <button class="chip" data-act="filter-category" data-cat-id="${item.categoryId}">${esc(item.categoryName)}</button>
        </div>
      </div>
      <div class="qty-col">
        <div class="qty">${esc(qty.text)}${openedBadge}</div>
        <button class="shop-add" data-act="add-to-shopping-list" data-id="${id}" aria-label="${esc(t('shopping.addAria'))}">
          <svg aria-hidden="true"><use href="#cart"/></svg>
          ${item.restockAmount > 0 ? `<span class="shop-add-amount">${item.restockAmount}</span>` : ''}
          <span aria-hidden="true">+</span>
        </button>
      </div>
      <button class="step" data-act="inc" data-id="${id}" data-step="${incStep}" aria-label="+">+</button>
    </div>
    ${detail}`;
}

function renderDetail(item) {
  const rows = state.history.length
    ? state.history.map((h) => `
        <div class="hist">
          <span class="${h.delta < 0 ? 'neg' : 'pos'}">${h.delta > 0 ? '+' : ''}${h.delta}</span>
          <span class="when">${esc(formatDateTime(h.occurredAt))}</span>
          <span>${esc(h.note ?? (h.kind === 'Correction' ? t('hist.correction') : ''))}</span>
        </div>`).join('')
    : `<div class="hist"><span>${esc(t('detail.noHistory'))}</span></div>`;

  return `
    <div class="detail">
      <h4>${esc(t('detail.history'))}</h4>
      ${rows}
      ${item.notes ? `<h4 style="margin-top:12px">${esc(t('detail.notes'))}</h4><div>${esc(item.notes)}</div>` : ''}
      <div class="detail-actions">
        <button class="small" data-act="undo" data-id="${item.id}">${esc(t('detail.undo'))}</button>
        <button class="small danger" data-act="archive" data-id="${item.id}">${esc(t('detail.archive'))}</button>
      </div>
    </div>`;
}

function renderStock() {
  // Self-heals if the filtered category was deleted out from under it.
  const activeCat = state.categoryFilter != null
    ? state.categories.find((c) => c.id === state.categoryFilter)
    : null;
  if (state.categoryFilter != null && !activeCat) state.categoryFilter = null;

  const q = state.query.trim().toLowerCase();
  let items = state.items;
  if (activeCat) items = items.filter((i) => i.categoryId === activeCat.id);
  if (q) items = items.filter((i) => i.name.toLowerCase().includes(q) || i.categoryName.toLowerCase().includes(q));

  const search = `<input class="search" id="q" type="search" placeholder="${esc(t('search.placeholder'))}"
                    value="${esc(state.query)}" autocomplete="off">`;

  const filterPill = activeCat ? `
    <div class="filter-pill" style="--cat:${esc(activeCat.colourHex)}">
      <span>${esc(activeCat.name)}</span>
      <button data-act="clear-category-filter" aria-label="${esc(t('filter.clear'))}">×</button>
    </div>` : '';

  if (!items.length) {
    return search + filterPill + `<div class="empty">${emptyIcon}${state.items.length
      ? esc(t('empty.noMatch'))
      : `${esc(t('empty.nothingStored'))}<br>${t('empty.addOnAddTab')}`}</div>`;
  }

  // Group by location, preserving the server's sort order.
  const groups = [];
  for (const item of items) {
    let g = groups.find((x) => x.name === item.locationName);
    if (!g) groups.push((g = { name: item.locationName, kind: item.locationKind, items: [] }));
    g.items.push(item);
  }

  return search + filterPill + groups.map((g) => `
    <div class="location-head" data-kind="${esc(g.kind)}">${kindIcon(g.kind)}${esc(g.name)}</div>
    ${g.items.map(itemRow).join('')}`).join('');
}

/**
 * RestockAmount > 0 is the entire membership test — there's no separate
 * on/off flag (see Item.RestockAmount on the backend), so an item falls off
 * this list the instant its amount reaches zero, whether that happened via
 * the stepper here or the remove button.
 */
function renderShoppingList() {
  const items = state.items.filter((i) => i.restockAmount > 0);

  if (!items.length) {
    return `<div class="empty">${emptyIcon}${esc(t('shopping.empty'))}</div>`;
  }

  const rows = items.map((item) => `
    <div class="shop-row">
      <div class="shop-name">${esc(item.name)}</div>
      <div class="shop-amount">
        <button class="step" data-act="shopping-dec" data-id="${item.id}" aria-label="-">−</button>
        <span>${item.restockAmount}</span>
        <button class="step" data-act="shopping-inc" data-id="${item.id}" aria-label="+">+</button>
      </div>
      <button class="shop-remove" data-act="shopping-remove" data-id="${item.id}" aria-label="${esc(t('shopping.removeAria'))}">×</button>
    </div>`).join('');

  return `
    <div class="shop-actions">
      <button class="primary" data-act="shopping-copy">${esc(t('shopping.copy'))}</button>
      <button class="small danger" data-act="shopping-clear">${esc(t('shopping.clear'))}</button>
    </div>
    ${rows}`;
}

/**
 * navigator.clipboard.writeText requires a secure context (HTTPS/localhost),
 * same restriction that ruled out service workers — this app is plain HTTP
 * on the LAN on purpose. document.execCommand('copy') is deprecated but
 * still universally supported and works fine over plain HTTP off a user
 * gesture, so it's the one that actually works here.
 */
function copyToClipboard(text) {
  const box = document.createElement('textarea');
  box.value = text;
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.appendChild(box);
  box.focus();
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  return ok;
}

/**
 * Doubles as the edit form: state.editingId != null pre-fills from the
 * matching item in state.items. Unit is deliberately not editable here —
 * unlike whole-units-vs-halves (a clean ×2 relationship), two arbitrary
 * units have no principled conversion between them, so changing an item's
 * unit stays out of scope. Everything else (name, category, location,
 * notes, current stock) is.
 */
function renderAdd() {
  const editing = state.editingId != null ? state.items.find((i) => i.id === state.editingId) : null;

  const cats = state.categories.map((c) =>
    `<option value="${c.id}" ${editing && c.id === editing.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

  // New items preselect whichever location is flagged as the default in
  // Settings (state.locations.isDefault) rather than always landing on
  // whatever happens to be first by sort order.
  const locations = state.locations.map((l) => {
    const isSelected = editing ? l.id === editing.locationId : l.isDefault;
    return `<option value="${l.id}" ${isSelected ? 'selected' : ''}>${esc(l.name)}</option>`;
  }).join('');

  const qtyField = editing ? `
        <div>
          <label for="f-qty">${esc(t('edit.currentStock'))}</label>
          <input id="f-qty" type="number" min="0" step="${editing.unitAllowsPartial ? '0.5' : '1'}"
                 value="${editing.unitAllowsPartial ? editing.quantity / 2 : editing.quantity}" inputmode="decimal" required>
        </div>
        <div>
          <label>${esc(t('add.unit'))}</label>
          <div class="unit-readout">${esc(editing.unitName)} (${esc(editing.unitAbbreviation)})</div>
        </div>` : `
        <div>
          <label for="f-qty">${esc(t('add.howMuch'))}</label>
          <input id="f-qty" type="number" min="0" step="1" value="1" inputmode="numeric" required>
        </div>
        <div>
          <label for="f-unit">${esc(t('add.unit'))}</label>
          <select id="f-unit">${state.units.map((u) =>
            `<option value="${u.id}">${esc(u.name)} (${esc(u.abbreviation)})</option>`).join('')}</select>
        </div>`;

  return `
    <form id="add-form" autocomplete="off" data-editing-id="${editing ? editing.id : ''}">
      ${editing ? `<h2 class="form-heading">${esc(t('edit.heading'))}</h2>` : ''}

      <label for="f-name">${esc(t('add.whatIsIt'))}</label>
      <input id="f-name" required maxlength="120" placeholder="${esc(t('add.namePlaceholder'))}"
             value="${editing ? esc(editing.name) : ''}">

      <div class="grid2">${qtyField}</div>

      <label for="f-cat">${esc(t('add.category'))}</label>
      <select id="f-cat">${cats}</select>

      <label for="f-location">${esc(t('add.location'))}</label>
      <select id="f-location">${locations}</select>

      <label for="f-notes">${esc(t('add.notes'))}</label>
      <textarea id="f-notes" maxlength="1000" placeholder="${esc(t('add.notesPlaceholder'))}">${editing ? esc(editing.notes ?? '') : ''}</textarea>

      <div id="add-error" class="field-error"></div>
      <button class="primary" type="submit">${esc(t(editing ? 'edit.save' : 'add.submit'))}</button>
    </form>`;
}

// ------------------------------------------------------------- settings ui

function settingsRow(fields, { count, actId, actKind }) {
  const actions = `
    <div class="settings-actions">
      <button class="small accent" data-act="save-${actKind}" data-id="${actId}">${esc(t('settings.save'))}</button>
      <button class="small danger" data-act="delete-${actKind}" data-id="${actId}">${esc(t('settings.delete'))}</button>
    </div>`;
  return `<div class="settings-row">${fields}<span class="settings-count">${count} ${esc(t('settings.items'))}</span>${actions}</div>`;
}

function kindOptions(selected) {
  return KINDS.map((k) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(t(`kind.${k}`))}</option>`).join('');
}

/** Reused for any "exactly one of these" checkbox — currently just the default location. */
function exclusiveCheckbox(field, label, checked) {
  return `
    <label class="partial-toggle">
      <input type="checkbox" data-field="${field}" ${checked ? 'checked' : ''}>
      ${esc(label)}
    </label>`;
}

function renderLocationsSection() {
  const rows = state.locations.map((l) => settingsRow(`
      <input type="text" data-field="name" value="${esc(l.name)}" maxlength="60">
      <select data-field="kind">${kindOptions(l.kind)}</select>
      <input type="number" data-field="sortOrder" value="${l.sortOrder}" step="10">
      ${exclusiveCheckbox('isDefault', t('settings.defaultLocation'), l.isDefault)}`,
    { count: l.itemCount, actId: l.id, actKind: 'location' })).join('');

  return `
    <section class="settings-section">
      <h3 class="settings-title">${esc(t('settings.locations'))}</h3>
      ${rows}
      <form class="settings-add" data-add="location">
        <input type="text" data-field="name" placeholder="${esc(t('settings.name'))}" maxlength="60" required>
        <select data-field="kind">${kindOptions('Pantry')}</select>
        <input type="number" data-field="sortOrder" value="0" step="10">
        <button class="small accent" type="submit">${esc(t('settings.addLocation'))}</button>
      </form>
    </section>`;
}

function renderCategoriesSection() {
  const rows = state.categories.map((c) => settingsRow(`
      <input type="text" data-field="name" value="${esc(c.name)}" maxlength="60">
      <input type="color" data-field="colourHex" value="${esc(c.colourHex)}">`,
    { count: c.itemCount, actId: c.id, actKind: 'category' })).join('');

  return `
    <section class="settings-section">
      <h3 class="settings-title">${esc(t('settings.categories'))}</h3>
      ${rows}
      <form class="settings-add" data-add="category">
        <input type="text" data-field="name" placeholder="${esc(t('settings.name'))}" maxlength="60" required>
        <input type="color" data-field="colourHex" value="#5c7a89">
        <button class="small accent" type="submit">${esc(t('settings.addCategory'))}</button>
      </form>
    </section>`;
}

function partialCheckbox(checked) {
  return `
    <label class="partial-toggle">
      <input type="checkbox" data-field="allowsPartial" ${checked ? 'checked' : ''}>
      ${esc(t('settings.allowsPartial'))}
    </label>`;
}

function renderUnitsSection() {
  const rows = state.units.map((u) => settingsRow(`
      <input type="text" data-field="name" value="${esc(u.name)}" maxlength="40">
      <input type="text" data-field="abbreviation" value="${esc(u.abbreviation)}" maxlength="12">
      <input type="number" data-field="stepSize" value="${u.stepSize}" min="1">
      ${partialCheckbox(u.allowsPartial)}`,
    { count: u.itemCount, actId: u.id, actKind: 'unit' })).join('');

  return `
    <section class="settings-section">
      <h3 class="settings-title">${esc(t('settings.units'))}</h3>
      ${rows}
      <form class="settings-add" data-add="unit">
        <input type="text" data-field="name" placeholder="${esc(t('settings.name'))}" maxlength="40" required>
        <input type="text" data-field="abbreviation" placeholder="${esc(t('settings.abbreviation'))}" maxlength="12" required>
        <input type="number" data-field="stepSize" value="1" min="1">
        ${partialCheckbox(false)}
        <button class="small accent" type="submit">${esc(t('settings.addUnit'))}</button>
      </form>
    </section>`;
}

function renderSettings() {
  return renderLocationsSection() + renderCategoriesSection() + renderUnitsSection();
}

async function reloadSettings() {
  await loadCatalog();
  render();
}

// ------------------------------------------------------------------- actions

async function adjust(id, delta) {
  try {
    await api(`/api/items/${id}/stock`, {
      method: 'POST',
      body: JSON.stringify({ delta, note: null }),
    });
    say(delta > 0 ? t('status.added') : t('status.removed'));
    if (state.expandedId === id) state.history = (await api(`/api/items/${id}`)).history;
    await refresh();
  } catch (err) {
    say(err.message, true);
  }
}

async function expand(id) {
  state.expandedId = state.expandedId === id ? null : id;
  state.history = [];
  if (state.expandedId) {
    try {
      state.history = (await api(`/api/items/${id}`)).history;
    } catch (err) {
      say(err.message, true);
    }
  }
  render();
}

document.addEventListener('click', async (e) => {
  const lang = e.target.closest('.lang-btn');
  if (lang) {
    setLocale(lang.dataset.locale);
    render();
    return;
  }

  // Header nav: the brand/logo goes back to Stock (the only way back, since
  // there's no bottom bar); + and the gear open Add / Settings.
  const nav = e.target.closest('[data-nav]');
  if (nav) {
    state.view = nav.dataset.nav;
    state.expandedId = null;
    state.editingId = null; // the + icon always opens a blank form, never a stale edit
    if (state.view === 'add' || state.view === 'settings') { await loadCatalog(); render(); }
    else await refresh(true);
    return;
  }

  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const act = btn.dataset.act;
  const id = Number(btn.dataset.id);

  // Settings save/delete — generic across location/category/unit.
  const settingsMatch = act.match(/^(save|delete)-(location|category|unit)$/);
  if (settingsMatch) {
    const [, verb, kind] = settingsMatch;
    const endpoint = `/api/${CATALOG_ROUTE[kind]}/${id}`;
    try {
      if (verb === 'delete') {
        if (!confirm(t('settings.confirmDelete'))) return;
        await api(endpoint, { method: 'DELETE' });
        say(t('status.deleted'));
      } else {
        const row = btn.closest('.settings-row');
        const fields = readFields(row);

        // Changing this recalculates stock for every item on the unit
        // (see backend) — worth a heads-up before it actually happens.
        if (kind === 'unit') {
          const before = state.units.find((u) => u.id === id);
          if (before && fields.allowsPartial !== before.allowsPartial
              && !confirm(t('settings.confirmPartialChange'))) return;
        }

        await api(endpoint, { method: 'PATCH', body: JSON.stringify(fields) });
        say(t('status.saved'));
      }
      await reloadSettings();
    } catch (err) {
      say(err.message, true);
    }
    return;
  }

  const step = Number(btn.dataset.step || 1);

  switch (act) {
    case 'inc': await adjust(id, step); break;
    case 'dec': await adjust(id, -step); break;
    case 'expand': await expand(id); break;
    case 'edit-item':
      state.editingId = id;
      state.expandedId = null;
      state.view = 'add';
      await loadCatalog();
      render();
      break;
    case 'filter-category':
      state.categoryFilter = Number(btn.dataset.catId);
      render();
      break;
    case 'clear-category-filter':
      state.categoryFilter = null;
      render();
      break;
    case 'add-to-shopping-list':
      try {
        const updated = await api(`/api/items/${id}/restock`, { method: 'POST', body: JSON.stringify({ delta: 1 }) });
        const idx = state.items.findIndex((i) => i.id === id);
        if (idx !== -1) state.items[idx] = updated;
        say(t('status.onShoppingList', { name: updated.name, amount: updated.restockAmount }));
        render();
      } catch (err) { say(err.message, true); }
      break;
    case 'shopping-inc':
    case 'shopping-dec':
      try {
        const updated = await api(`/api/items/${id}/restock`, {
          method: 'POST',
          body: JSON.stringify({ delta: act === 'shopping-inc' ? 1 : -1 }),
        });
        const idx = state.items.findIndex((i) => i.id === id);
        if (idx !== -1) state.items[idx] = updated;
        render();
      } catch (err) { say(err.message, true); }
      break;
    case 'shopping-remove': {
      const current = state.items.find((i) => i.id === id);
      if (!current) return;
      try {
        const updated = await api(`/api/items/${id}/restock`, {
          method: 'POST',
          body: JSON.stringify({ delta: -current.restockAmount }),
        });
        const idx = state.items.findIndex((i) => i.id === id);
        if (idx !== -1) state.items[idx] = updated;
        render();
      } catch (err) { say(err.message, true); }
      break;
    }
    case 'shopping-copy': {
      const lines = state.items.filter((i) => i.restockAmount > 0)
        .map((i) => `${i.restockAmount}x ${i.name}`);
      const ok = copyToClipboard(lines.join('\n'));
      say(ok ? t('shopping.copied') : t('shopping.copyFailed'), !ok);
      break;
    }
    case 'shopping-clear':
      if (!confirm(t('shopping.confirmClear'))) return;
      try {
        await api('/api/items/shopping-list/clear', { method: 'POST' });
        state.items.forEach((i) => { i.restockAmount = 0; });
        say(t('status.deleted'));
        render();
      } catch (err) { say(err.message, true); }
      break;
    case 'undo':
      try {
        await api(`/api/items/${id}/stock/latest`, { method: 'DELETE' });
        say(t('status.reverted'));
        state.history = (await api(`/api/items/${id}`)).history;
        await refresh();
      } catch (err) { say(err.message, true); }
      break;
    case 'archive':
      if (!confirm(t('detail.confirmArchive'))) return;
      try {
        await api(`/api/items/${id}`, { method: 'DELETE' });
        state.expandedId = null;
        say(t('status.archived'));
        await refresh();
      } catch (err) { say(err.message, true); }
      break;
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id !== 'q') return;
  state.query = e.target.value;
  // Re-render in place and restore focus/caret, which innerHTML would drop.
  const pos = e.target.selectionStart;
  render();
  const box = $('#q');
  box.focus();
  box.setSelectionRange(pos, pos);
});

document.addEventListener('submit', async (e) => {
  if (e.target.id === 'add-form') {
    e.preventDefault();

    const editingId = e.target.dataset.editingId ? Number(e.target.dataset.editingId) : null;

    if (editingId) {
      const editing = state.items.find((i) => i.id === editingId);
      const enteredQty = Number($('#f-qty').value);
      // Same real-to-ledger conversion as everywhere else — the field shows
      // and accepts the real quantity (which can be X.5 for a unit that
      // allows partial removal), the wire format is always raw halves.
      const quantity = Math.round(editing?.unitAllowsPartial ? enteredQty * 2 : enteredQty);

      const payload = {
        name: $('#f-name').value,
        categoryId: Number($('#f-cat').value),
        locationId: Number($('#f-location').value),
        notes: $('#f-notes').value || null,
        quantity,
      };

      try {
        await api(`/api/items/${editingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        say(t('status.saved'));
        state.view = 'stock';
        state.editingId = null;
        await refresh(true);
      } catch (err) {
        $('#add-error').textContent = err.message;
      }
      return;
    }

    const unitId = Number($('#f-unit').value);
    const unit = state.units.find((u) => u.id === unitId);
    // The form asks "how many whole units do you have" — the ledger for a
    // partial-allowing unit counts halves, so a starting count of whole,
    // sealed units doubles before it hits the wire.
    const enteredQty = Number($('#f-qty').value);
    const initialQuantity = unit?.allowsPartial ? enteredQty * 2 : enteredQty;

    const payload = {
      name: $('#f-name').value,
      categoryId: Number($('#f-cat').value),
      locationId: Number($('#f-location').value),
      unitId,
      initialQuantity,
      // No addedOn: the backend defaults to today when it's omitted.
      notes: $('#f-notes').value || null,
    };

    try {
      await api('/api/items', { method: 'POST', body: JSON.stringify(payload) });
      say(t('status.itemAdded', { name: payload.name }));
      state.view = 'stock';
      await refresh(true);
    } catch (err) {
      $('#add-error').textContent = err.message;
    }
    return;
  }

  if (e.target.classList.contains('settings-add')) {
    e.preventDefault();
    const kind = e.target.dataset.add; // location | category | unit
    try {
      await api(`/api/${CATALOG_ROUTE[kind]}`, { method: 'POST', body: JSON.stringify(readFields(e.target)) });
      say(t('status.added'));
      await reloadSettings();
    } catch (err) {
      say(err.message, true);
    }
  }
});

// --------------------------------------------------------------------- start

(async function start() {
  try {
    await loadCatalog();
    await refresh(true);
  } catch (err) {
    say(err.message, true);
  }
})();
