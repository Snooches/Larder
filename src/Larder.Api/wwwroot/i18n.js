'use strict';

// Larder i18n — flat dictionary, no build step. English and German only;
// falls back to English for anything missing so a partial translation never
// breaks the UI. User-entered data (item names, category names, notes) is
// never translated — only app chrome and the backend's machine-readable
// error codes are.

const LOCALE_KEY = 'larder.locale';

const DICT = {
  en: {
    'tabs.stock': 'Stock',
    'tabs.add': 'Add',
    'tabs.shopping': 'Shopping list',
    'tabs.settings': 'Settings',

    'search.placeholder': 'Search the larder…',

    'scan.open': 'Scan a barcode',
    'scan.hint': 'Hold a barcode up to the camera.',
    'scan.starting': 'Starting the camera…',
    'scan.torch': 'Light',
    'scan.others': 'Other codes: tap one to use it',
    'scan.wrongItem': 'Wrong item?',
    'scan.which': 'Which item is this?',
    'scan.whichHint': 'You only have to pick it once per product.',
    'scan.createNew': 'Create a new item',
    'scan.cancel': 'Cancel',
    'scan.archived': 'This item is archived.',
    'scan.restore': 'Bring it back',
    'scan.linked': 'Barcode saved for {name}',
    'scan.willLink': 'Will be saved with barcode {code}',
    'scan.error.insecure': 'The camera only works over HTTPS. Open Larder with its https:// address.',
    'scan.error.denied': 'Camera access is blocked. Allow it for this site in the browser, then try again.',
    'scan.error.unavailable': 'No usable camera found.',
    'scan.error.decoder': 'The barcode reader could not be loaded.',
    'scan.retry': 'Try again',

    'empty.nothingStored': 'Nothing stored yet.',
    'empty.addOnAddTab': 'Tap + above to add something.',
    'empty.noMatch': 'Nothing matches your filters.',

    'filter.clear': 'Remove filter',
    'filter.noBarcode': 'No barcode',

    'row.addedAgo': 'added {age}',
    'row.opened': 'opened',
    'age.today': 'today',
    'age.yesterday': 'yesterday',
    'age.daysAgo': '{n} days ago',
    'age.monthsAgo': '{n} months ago',

    'detail.history': 'History',
    'detail.notes': 'Notes',
    'detail.noHistory': 'No movements recorded yet.',
    'detail.undo': 'Undo last change',
    'detail.archive': 'Archive item',
    'detail.confirmArchive': 'Archive this item? Its history is kept.',

    'add.whatIsIt': 'What is it?',
    'add.namePlaceholder': 'e.g. Goulash',
    'add.howMuch': 'How much?',
    'add.unit': 'Unit',
    'add.category': 'Category',
    'add.location': 'Location',
    'add.notes': 'Notes (optional)',
    'add.notesPlaceholder': 'Portion size, recipe, who made it…',
    'add.submit': 'Add to the larder',

    'edit.heading': 'Edit item',
    'edit.currentStock': 'Current stock',
    'edit.save': 'Save changes',

    'shopping.addAria': 'Add to shopping list',
    'shopping.removeAria': 'Remove from shopping list',
    'shopping.empty': 'Nothing on the shopping list yet.',
    'shopping.copy': 'Copy to clipboard',
    'shopping.copied': 'Copied to clipboard',
    'shopping.copyFailed': 'Could not copy to clipboard.',
    'shopping.clear': 'Clear list',
    'shopping.confirmClear': 'Clear the whole shopping list?',

    'status.added': 'Added',
    'status.removed': 'Taken out',
    'status.reverted': 'Reverted',
    'status.archived': 'Archived',
    'status.saved': 'Saved',
    'status.deleted': 'Deleted',
    'status.itemAdded': '{name} added',
    'status.onShoppingList': '{name} on the shopping list ({amount}x)',

    'settings.locations': 'Storage locations',
    'settings.categories': 'Categories',
    'settings.units': 'Units',
    'settings.name': 'Name',
    'settings.kind': 'Kind',
    'settings.sortOrder': 'Sort order',
    'settings.colour': 'Colour',
    'settings.abbreviation': 'Abbreviation',
    'settings.stepSize': 'Step size',
    'settings.allowsPartial': 'Allows partial removal',
    'settings.defaultLocation': 'Default for new items',
    'settings.items': 'items',
    'settings.save': 'Save',
    'settings.delete': 'Delete',
    'settings.confirmDelete': 'Delete this? This can’t be undone.',
    'settings.confirmPartialChange': 'This recalculates stock for every item using this unit — any opened/partial amount will be rounded down. Continue?',
    'settings.addLocation': 'Add location',
    'settings.addCategory': 'Add category',
    'settings.addUnit': 'Add unit',

    'kind.Freezer': 'Freezer',
    'kind.Pantry': 'Pantry',

    'errors.name_required': 'A name is required.',
    'errors.quantity_negative': 'Quantity cannot be negative.',
    'errors.category_unknown': 'Unknown category.',
    'errors.location_unknown': 'Unknown location.',
    'errors.unit_unknown': 'Unknown unit.',
    'errors.barcode_invalid': 'This code cannot be used.',
    'errors.delta_zero': 'A change of zero does nothing.',
    'errors.delta_exceeds': 'Only {current} left; cannot remove {requested}.',
    'errors.location_name_exists': 'A location with that name already exists.',
    'errors.category_name_exists': 'A category with that name already exists.',
    'errors.unit_name_exists': 'A unit with that name already exists.',
    'errors.location_has_items': 'Move or archive the items in this location first.',
    'errors.category_has_items': 'Move or archive the items in this category first.',
    'errors.unit_has_items': 'Change the unit on those items first.',
    'errors.step_size_invalid': 'Step size must be at least 1.',
    'errors.generic': 'Request failed ({status}).',

    'hist.correction': 'Recalculated',
  },

  de: {
    'tabs.stock': 'Vorrat',
    'tabs.add': 'Hinzufügen',
    'tabs.shopping': 'Einkaufszettel',
    'tabs.settings': 'Einstellungen',

    'search.placeholder': 'Vorrat durchsuchen…',

    'scan.open': 'Barcode scannen',
    'scan.hint': 'Barcode vor die Kamera halten.',
    'scan.starting': 'Kamera wird gestartet…',
    'scan.torch': 'Licht',
    'scan.others': 'Andere Codes: zum Verwenden antippen',
    'scan.wrongItem': 'Falscher Artikel?',
    'scan.which': 'Welcher Artikel ist das?',
    'scan.whichHint': 'Das musst du pro Produkt nur einmal auswählen.',
    'scan.createNew': 'Neuen Artikel anlegen',
    'scan.cancel': 'Abbrechen',
    'scan.archived': 'Dieser Artikel ist archiviert.',
    'scan.restore': 'Wieder aufnehmen',
    'scan.linked': 'Barcode für {name} gespeichert',
    'scan.willLink': 'Wird mit Barcode {code} gespeichert',
    'scan.error.insecure': 'Die Kamera funktioniert nur über HTTPS. Öffne Larder über die https://-Adresse.',
    'scan.error.denied': 'Der Kamerazugriff ist blockiert. Erlaube ihn im Browser für diese Seite und versuche es erneut.',
    'scan.error.unavailable': 'Keine nutzbare Kamera gefunden.',
    'scan.error.decoder': 'Der Barcode-Leser konnte nicht geladen werden.',
    'scan.retry': 'Erneut versuchen',

    'empty.nothingStored': 'Noch nichts eingelagert.',
    'empty.addOnAddTab': 'Zum Hinzufügen oben auf + tippen.',
    'empty.noMatch': 'Keine Treffer für diese Filter.',

    'filter.clear': 'Filter entfernen',
    'filter.noBarcode': 'Ohne Barcode',

    'row.addedAgo': 'eingelagert {age}',
    'row.opened': 'angebrochen',
    'age.today': 'heute',
    'age.yesterday': 'gestern',
    'age.daysAgo': 'vor {n} Tagen',
    'age.monthsAgo': 'vor {n} Monaten',

    'detail.history': 'Verlauf',
    'detail.notes': 'Notizen',
    'detail.noHistory': 'Noch keine Bewegungen erfasst.',
    'detail.undo': 'Letzte Änderung zurücknehmen',
    'detail.archive': 'Artikel archivieren',
    'detail.confirmArchive': 'Diesen Artikel archivieren? Der Verlauf bleibt erhalten.',

    'add.whatIsIt': 'Was ist es?',
    'add.namePlaceholder': 'z. B. Gulasch',
    'add.howMuch': 'Wie viel?',
    'add.unit': 'Einheit',
    'add.category': 'Kategorie',
    'add.location': 'Lagerort',
    'add.notes': 'Notizen (optional)',
    'add.notesPlaceholder': 'Portionsgröße, Rezept, wer es gemacht hat…',
    'add.submit': 'Zum Vorrat hinzufügen',

    'edit.heading': 'Artikel bearbeiten',
    'edit.currentStock': 'Aktueller Bestand',
    'edit.save': 'Änderungen speichern',

    'shopping.addAria': 'Zum Einkaufszettel hinzufügen',
    'shopping.removeAria': 'Vom Einkaufszettel entfernen',
    'shopping.empty': 'Der Einkaufszettel ist noch leer.',
    'shopping.copy': 'In die Zwischenablage kopieren',
    'shopping.copied': 'In die Zwischenablage kopiert',
    'shopping.copyFailed': 'Kopieren in die Zwischenablage nicht möglich.',
    'shopping.clear': 'Liste leeren',
    'shopping.confirmClear': 'Den gesamten Einkaufszettel leeren?',

    'status.added': 'Hinzugefügt',
    'status.removed': 'Entnommen',
    'status.reverted': 'Zurückgesetzt',
    'status.archived': 'Archiviert',
    'status.saved': 'Gespeichert',
    'status.deleted': 'Gelöscht',
    'status.itemAdded': '{name} hinzugefügt',
    'status.onShoppingList': '{name} auf dem Einkaufszettel ({amount}x)',

    'settings.locations': 'Lagerorte',
    'settings.categories': 'Kategorien',
    'settings.units': 'Einheiten',
    'settings.name': 'Name',
    'settings.kind': 'Art',
    'settings.sortOrder': 'Reihenfolge',
    'settings.colour': 'Farbe',
    'settings.abbreviation': 'Abkürzung',
    'settings.stepSize': 'Schrittgröße',
    'settings.allowsPartial': 'Teilentnahme erlauben',
    'settings.defaultLocation': 'Standard für neue Artikel',
    'settings.items': 'Artikel',
    'settings.save': 'Speichern',
    'settings.delete': 'Löschen',
    'settings.confirmDelete': 'Wirklich löschen? Das kann nicht rückgängig gemacht werden.',
    'settings.confirmPartialChange': 'Das berechnet den Bestand aller Artikel mit dieser Einheit neu — angebrochene Mengen werden abgerundet. Fortfahren?',
    'settings.addLocation': 'Lagerort hinzufügen',
    'settings.addCategory': 'Kategorie hinzufügen',
    'settings.addUnit': 'Einheit hinzufügen',

    'kind.Freezer': 'Gefriertruhe',
    'kind.Pantry': 'Vorratskammer',

    'errors.name_required': 'Ein Name ist erforderlich.',
    'errors.quantity_negative': 'Die Menge darf nicht negativ sein.',
    'errors.category_unknown': 'Unbekannte Kategorie.',
    'errors.location_unknown': 'Unbekannter Lagerort.',
    'errors.unit_unknown': 'Unbekannte Einheit.',
    'errors.barcode_invalid': 'Dieser Code kann nicht verwendet werden.',
    'errors.delta_zero': 'Eine Änderung von null bewirkt nichts.',
    'errors.delta_exceeds': 'Nur noch {current} übrig; {requested} kann nicht entnommen werden.',
    'errors.location_name_exists': 'Ein Lagerort mit diesem Namen existiert bereits.',
    'errors.category_name_exists': 'Eine Kategorie mit diesem Namen existiert bereits.',
    'errors.unit_name_exists': 'Eine Einheit mit diesem Namen existiert bereits.',
    'errors.location_has_items': 'Verschiebe oder archiviere zuerst die Artikel an diesem Lagerort.',
    'errors.category_has_items': 'Verschiebe oder archiviere zuerst die Artikel dieser Kategorie.',
    'errors.unit_has_items': 'Ändere zuerst die Einheit dieser Artikel.',
    'errors.step_size_invalid': 'Die Schrittgröße muss mindestens 1 sein.',
    'errors.generic': 'Anfrage fehlgeschlagen ({status}).',

    'hist.correction': 'Neu berechnet',
  },
};

function detectDefaultLocale() {
  const saved = localStorage.getItem(LOCALE_KEY);
  if (saved === 'en' || saved === 'de') return saved;
  return (navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en';
}

let currentLocale = detectDefaultLocale();

const getLocale = () => currentLocale;

function setLocale(locale) {
  if (locale !== 'en' && locale !== 'de') return;
  currentLocale = locale;
  localStorage.setItem(LOCALE_KEY, locale);
}

function interpolate(str, params) {
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? params[k] : `{${k}}`));
}

/** Falls back to English, then to the raw key, so a missing entry never renders blank. */
function t(key, params) {
  const entry = DICT[currentLocale]?.[key] ?? DICT.en[key] ?? key;
  return interpolate(entry, params);
}

function formatAge(days) {
  if (days <= 0) return t('age.today');
  if (days === 1) return t('age.yesterday');
  if (days < 60) return t('age.daysAgo', { n: days });
  return t('age.monthsAgo', { n: Math.round(days / 30.44) });
}

const DATE_LOCALE = { en: 'en-GB', de: 'de-DE' };
const formatDateTime = (value) => new Date(value).toLocaleString(DATE_LOCALE[currentLocale]);

/** "delta_exceeds:4:99" -> interpolated message; a plain code just looks itself up. */
function translateErrorCode(code) {
  const [key, ...params] = String(code).split(':');
  if (key === 'delta_exceeds') {
    return t('errors.delta_exceeds', { current: params[0], requested: params[1] });
  }
  return t(`errors.${key}`);
}

/** ASP.NET validation problems arrive as { errors: { field: [code] } }. */
function translateApiError(data, status) {
  if (data?.errors) return Object.values(data.errors).flat().map(translateErrorCode).join(' ');
  return data?.title || t('errors.generic', { status });
}
