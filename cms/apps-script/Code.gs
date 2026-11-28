/**
 * Google Sheets CMS for the ceramics site.
 *
 * Two spreadsheets:
 *   - This (public) CMS sheet: Pages, Items, Site_Copy, imported from the CSVs
 *     in cms/. Shared "Anyone with the link can view" so the site build can
 *     read it. Never put private data here.
 *   - A private sheet, created by the script (Website > Open private sheet):
 *     Inquiries (filled by the website's forms) and Private_Settings. Never share it.
 *
 * Script properties (not visible to viewers of the sheet):
 *   GITHUB_TOKEN      fine-grained token for the site repo
 *   GITHUB_REPO       "owner/repo"
 *   PRIVATE_SHEET_ID  ID of the private spreadsheet (set automatically)
 */

var CONTENT_TABS = ['Pages', 'Items', 'Site_Copy'];
var INQUIRIES_TAB = 'Inquiries';
var INQUIRY_HEADERS = [
  'timestamp', 'form', 'mode', 'name', 'email', 'phone', 'delivery',
  'piece_type', 'quantity', 'size', 'glaze', 'dimensions', 'needed_by',
  'budget', 'memorial_name', 'availability', 'message'
];
var HONEYPOT_FIELD = 'website';

var PRIVATE_SHEET_PROP = 'PRIVATE_SHEET_ID';
var PRIVATE_SETTINGS_TAB = 'Private_Settings';
var PRIVATE_SETTINGS_HEADERS = ['key', 'value', 'notes'];
var PRIVATE_SETTINGS_DEFAULTS = [
  ['notification_email', '', 'Where new inquiry emails go. Blank = the script owner\'s email.'],
  ['studio_street_address', '', 'Private. Not published on the site.']
];
var PRIVATE_SETTINGS_NOTE =
  'Private values the script may use but the website never publishes. Do not share this spreadsheet.';

var DROPDOWNS = {
  Items: {
    destination: ['shop', 'gallery', 'urn_example'],
    status: ['available', 'sold', 'archived', 'reference', 'draft']
  },
  Pages: {
    status_mode: ['open', 'closed']
  }
};

// Column widths in pixels, by header name. Anything not listed gets DEFAULT_WIDTH.
var DEFAULT_WIDTH = 120;
var COLUMN_WIDTHS = {
  slug: 90, nav_label: 110, active: 60, sort_order: 80, status_mode: 100,
  page_title: 260, meta_description: 360, hero_drive_id: 220,
  id: 80, destination: 110, status: 100, title: 220, price: 70,
  usps_shipping: 100, category: 120, dimensions: 140, glaze: 160, year: 60,
  drive_image_id: 220, description: 400,
  key: 180, value: 480,
  timestamp: 150, form: 90, mode: 80, name: 150, email: 200, phone: 120,
  message: 400, notes: 360
};
var WRAP_COLUMNS = ['meta_description', 'description', 'value', 'message', 'notes'];

// ---------------------------------------------------------------------------
// Menu

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Website')
    .addItem('Format sheets', 'formatSheets')
    .addItem('Publish changes', 'publishChanges')
    .addItem('Open private sheet', 'openPrivateSheet')
    .addSeparator()
    .addItem('Set GitHub settings…', 'promptGithubSettings')
    .addToUi();
}

// ---------------------------------------------------------------------------
// Helpers

/**
 * Returns { headers: [...], rows: [{header: value}, ...] } for a tab, or null if missing.
 * Reads the active (CMS) spreadsheet unless another spreadsheet is passed.
 */
function readTab(name, ss) {
  var sheet = (ss || SpreadsheetApp.getActiveSpreadsheet()).getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 1) return null;
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = values.slice(1).map(function (row) {
    var obj = {};
    headers.forEach(function (h, i) { if (h) obj[h] = row[i]; });
    return obj;
  });
  return { headers: headers, rows: rows };
}

/** Map of header name -> 1-based column index for a sheet's first row. */
function headerIndex(sheet) {
  var lastCol = sheet.getLastColumn();
  var map = {};
  if (lastCol < 1) return map;
  sheet.getRange(1, 1, 1, lastCol).getValues()[0].forEach(function (h, i) {
    var key = String(h).trim();
    if (key && !(key in map)) map[key] = i + 1;
  });
  return map;
}

function toBool(v) {
  if (v === true || v === false) return v;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === 'y' || s === '1' || s === 'x';
}

/** Stop user-supplied text from being interpreted as a formula. */
function safeCell(v) {
  var s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// ---------------------------------------------------------------------------
// Format sheets

function formatSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var missing = [];

  CONTENT_TABS.forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) { missing.push(name); return; }
    formatContentSheet(sheet, DROPDOWNS[name] || {});
  });

  // Inquiries live in the private sheet, never in this public one.
  var priv = getPrivateSpreadsheet();
  formatInquiriesSheet(ensureInquiriesSheet(priv));
  formatSettingsSheet(ensurePrivateSettingsSheet(priv));

  var ui = SpreadsheetApp.getUi();
  var oldInquiries = ss.getSheetByName(INQUIRIES_TAB);
  if (oldInquiries && oldInquiries.getLastRow() > 1) {
    ui.alert(
      'Private data in the public sheet',
      'This spreadsheet has an "' + INQUIRIES_TAB + '" tab with ' + (oldInquiries.getLastRow() - 1) +
      ' row(s). Anyone with the link can read it.\n\nNew inquiries now go to the private sheet ' +
      '(Website > Open private sheet). Copy these rows there if you want to keep them, then delete ' +
      'the "' + INQUIRIES_TAB + '" tab from this spreadsheet.',
      ui.ButtonSet.OK
    );
  }

  if (missing.length) {
    ui.alert(
      'Formatted, but these tabs were not found: ' + missing.join(', ') +
      '.\nImport the CSVs as tabs with exactly these names, then run Format sheets again.'
    );
  } else {
    ss.toast('Sheets formatted.', 'Website', 5);
  }
}

function formatContentSheet(sheet, dropdowns) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return;
  var cols = headerIndex(sheet);
  var dataRows = Math.max(sheet.getMaxRows() - 1, 1);

  styleHeader(sheet, lastCol);

  // active: TRUE/FALSE text -> real booleans -> checkboxes.
  if (cols.active) {
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      var range = sheet.getRange(2, cols.active, lastRow - 1, 1);
      var vals = range.getValues().map(function (r) {
        return [r[0] === '' ? false : toBool(r[0])];
      });
      range.setValues(vals);
    }
    sheet.getRange(2, cols.active, dataRows, 1)
      .setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build())
      .setHorizontalAlignment('center');
  }

  // Dropdowns.
  Object.keys(dropdowns).forEach(function (header) {
    var col = cols[header];
    if (!col) return;
    var rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(dropdowns[header], true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, col, dataRows, 1).setDataValidation(rule);
  });

  setWidths(sheet, cols, lastCol);
}

function ensureInquiriesSheet(ss) {
  var sheet = ss.getSheetByName(INQUIRIES_TAB);
  if (!sheet) {
    sheet = ss.insertSheet(INQUIRIES_TAB);
    sheet.getRange(1, 1, 1, INQUIRY_HEADERS.length).setValues([INQUIRY_HEADERS]);
    return sheet;
  }
  // Add any missing headers at the end; never reorder existing columns.
  var cols = headerIndex(sheet);
  var toAdd = INQUIRY_HEADERS.filter(function (h) { return !cols[h]; });
  if (toAdd.length) {
    var start = sheet.getLastColumn() + 1;
    if (sheet.getMaxColumns() < start + toAdd.length - 1) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), start + toAdd.length - 1 - sheet.getMaxColumns());
    }
    sheet.getRange(1, start, 1, toAdd.length).setValues([toAdd]);
  }
  return sheet;
}

function formatInquiriesSheet(sheet) {
  var lastCol = sheet.getLastColumn();
  var cols = headerIndex(sheet);
  styleHeader(sheet, lastCol);
  if (cols.timestamp) {
    sheet.getRange(2, cols.timestamp, Math.max(sheet.getMaxRows() - 1, 1), 1)
      .setNumberFormat('yyyy-mm-dd hh:mm');
  }
  setWidths(sheet, cols, lastCol);
}

function formatSettingsSheet(sheet) {
  var lastCol = sheet.getLastColumn();
  styleHeader(sheet, lastCol);
  setWidths(sheet, headerIndex(sheet), lastCol);
}

function styleHeader(sheet, lastCol) {
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, lastCol).setFontWeight('bold').setBackground('#f1f1ef');
}

function setWidths(sheet, cols, lastCol) {
  for (var c = 1; c <= lastCol; c++) sheet.setColumnWidth(c, DEFAULT_WIDTH);
  Object.keys(cols).forEach(function (h) {
    if (COLUMN_WIDTHS[h]) sheet.setColumnWidth(cols[h], COLUMN_WIDTHS[h]);
    if (WRAP_COLUMNS.indexOf(h) !== -1) {
      sheet.getRange(2, cols[h], Math.max(sheet.getMaxRows() - 1, 1), 1)
        .setWrap(true).setVerticalAlignment('top');
    }
  });
}

// ---------------------------------------------------------------------------
// Private spreadsheet (inquiries and private settings; never shared)

/**
 * Opens the private spreadsheet by the ID in Script Properties, creating it
 * (with its tabs) if the ID is missing or the file can no longer be opened.
 * It is created in the owner's My Drive; moving it next to the CMS sheet would
 * need full Drive access, so the README asks the owner to move it by hand.
 */
function getPrivateSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PRIVATE_SHEET_PROP);
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (err) {
      console.error('Could not open private sheet ' + id + ': ' + err);
      throw new Error('The private sheet (ID ' + id + ') could not be opened. If it was deleted, ' +
        'remove the ' + PRIVATE_SHEET_PROP + ' script property and try again.');
    }
  }

  // doPost already holds the script lock; only take it (and release it) if we don't.
  var lock = LockService.getScriptLock();
  var tookLock = !lock.hasLock();
  if (tookLock) lock.waitLock(30000);
  try {
    id = props.getProperty(PRIVATE_SHEET_PROP); // created while we waited?
    if (id) return SpreadsheetApp.openById(id);

    var cmsName = SpreadsheetApp.getActiveSpreadsheet().getName();
    var priv = SpreadsheetApp.create(cmsName + ' \u2014 Private (do not share)');
    props.setProperty(PRIVATE_SHEET_PROP, priv.getId());

    var first = priv.getSheets()[0];
    var inquiries = ensureInquiriesSheet(priv);
    formatInquiriesSheet(inquiries);
    formatSettingsSheet(ensurePrivateSettingsSheet(priv));
    if (first.getName() !== INQUIRIES_TAB && first.getName() !== PRIVATE_SETTINGS_TAB) {
      priv.deleteSheet(first);
    }
    priv.setActiveSheet(inquiries);
    return priv;
  } finally {
    if (tookLock) lock.releaseLock();
  }
}

function ensurePrivateSettingsSheet(ss) {
  var sheet = ss.getSheetByName(PRIVATE_SETTINGS_TAB);
  if (!sheet) {
    sheet = ss.insertSheet(PRIVATE_SETTINGS_TAB);
    sheet.getRange(1, 1, 1, PRIVATE_SETTINGS_HEADERS.length).setValues([PRIVATE_SETTINGS_HEADERS]);
    sheet.getRange(1, 1).setNote(PRIVATE_SETTINGS_NOTE);
  }
  var cols = headerIndex(sheet);
  if (!cols.key || !cols.value) return sheet; // headers edited by hand; leave it alone

  // Seed any default keys that are missing; never overwrite existing values.
  var existing = {};
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, cols.key, sheet.getLastRow() - 1, 1).getValues().forEach(function (r) {
      existing[String(r[0]).trim()] = true;
    });
  }
  PRIVATE_SETTINGS_DEFAULTS.forEach(function (d) {
    if (existing[d[0]]) return;
    var row = new Array(sheet.getLastColumn());
    for (var i = 0; i < row.length; i++) row[i] = '';
    row[cols.key - 1] = d[0];
    row[cols.value - 1] = d[1];
    if (cols.notes) row[cols.notes - 1] = d[2];
    sheet.appendRow(row);
  });
  return sheet;
}

/** Value of a key in the private sheet's Private_Settings tab ('' if missing). */
function getPrivateSetting(key, ss) {
  var tab = readTab(PRIVATE_SETTINGS_TAB, ss || getPrivateSpreadsheet());
  if (!tab) return '';
  var value = '';
  tab.rows.forEach(function (r) {
    if (String(r.key).trim() === key) value = String(r.value == null ? '' : r.value).trim();
  });
  return value;
}

function openPrivateSheet() {
  var priv = getPrivateSpreadsheet();
  var url = priv.getUrl();
  var esc = function (s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:sans-serif;font-size:14px;line-height:1.5">' +
    '<p><a href="' + esc(url) + '" target="_blank" rel="noopener">Open ' + esc(priv.getName()) + '</a></p>' +
    '<p>It holds form inquiries and private settings. Keep it private: do not share it ' +
    'or turn on link sharing.</p></div>'
  ).setWidth(420).setHeight(160);
  SpreadsheetApp.getUi().showModalDialog(html, 'Private sheet');
}

// ---------------------------------------------------------------------------
// Publish (GitHub repository_dispatch)

function publishChanges() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GITHUB_TOKEN');
  var repo = props.getProperty('GITHUB_REPO');

  if (!token || !repo) {
    ui.alert('GitHub settings are missing. Use Website > Set GitHub settings… first.');
    return;
  }

  var response;
  try {
    response = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/dispatches', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      payload: JSON.stringify({ event_type: 'sheet-updated' }),
      muteHttpExceptions: true
    });
  } catch (err) {
    ui.alert('Could not reach GitHub: ' + err);
    return;
  }

  var code = response.getResponseCode();
  if (code >= 200 && code < 300) {
    ss.toast('Publishing started. The site updates in a few minutes.', 'Website', 8);
  } else {
    ui.alert('Publish failed (HTTP ' + code + ')\n\n' + response.getContentText());
  }
}

function promptGithubSettings() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var currentRepo = props.getProperty('GITHUB_REPO') || '';
  var hasToken = !!props.getProperty('GITHUB_TOKEN');

  var repoRes = ui.prompt(
    'GitHub repository',
    'Enter owner/repo' + (currentRepo ? ' (currently: ' + currentRepo + '). Leave blank to keep it.' : ', e.g. yourname/yoursite'),
    ui.ButtonSet.OK_CANCEL
  );
  if (repoRes.getSelectedButton() !== ui.Button.OK) return;
  var repo = repoRes.getResponseText().trim()
    .replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');

  var tokenRes = ui.prompt(
    'GitHub token',
    'Paste the fine-grained token' + (hasToken ? '. Leave blank to keep the saved one.' : '.'),
    ui.ButtonSet.OK_CANCEL
  );
  if (tokenRes.getSelectedButton() !== ui.Button.OK) return;
  var token = tokenRes.getResponseText().trim();

  if (repo) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      ui.alert('That does not look like owner/repo. Nothing was saved.');
      return;
    }
    props.setProperty('GITHUB_REPO', repo);
  }
  if (token) props.setProperty('GITHUB_TOKEN', token);

  SpreadsheetApp.getActiveSpreadsheet().toast('GitHub settings saved.', 'Website', 5);
}

// ---------------------------------------------------------------------------
// Form endpoint (deployed as a web app)

function doPost(e) {
  var params = (e && e.parameter) || {};

  // Honeypot: bots fill every field. Pretend success, store nothing.
  if (params[HONEYPOT_FIELD] && String(params[HONEYPOT_FIELD]).trim() !== '') {
    return jsonResponse({ ok: true });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonResponse({ ok: false, error: 'busy' });
  }

  var record = {};
  var priv;
  try {
    priv = getPrivateSpreadsheet();
    var sheet = ensureInquiriesSheet(priv);
    var cols = headerIndex(sheet);
    var width = sheet.getLastColumn();
    var row = new Array(width);
    for (var i = 0; i < width; i++) row[i] = '';

    var extras = [];
    Object.keys(params).forEach(function (key) {
      if (key === HONEYPOT_FIELD || key === 'timestamp') return;
      var value = String(params[key]).slice(0, 5000);
      if (key !== 'message' && cols[key]) {
        row[cols[key] - 1] = safeCell(value);
        record[key] = value;
      } else if (key !== 'message' && value.trim() !== '') {
        extras.push(key + ': ' + value);
      }
    });

    var message = String(params.message || '').slice(0, 10000);
    if (extras.length) message = (message ? message + '\n\n' : '') + extras.join('\n');
    record.message = message;
    if (cols.message) row[cols.message - 1] = safeCell(message);
    if (cols.timestamp) row[cols.timestamp - 1] = new Date();

    sheet.appendRow(row);
    SpreadsheetApp.flush();
  } catch (err) {
    console.error(err);
    return jsonResponse({ ok: false, error: 'save_failed' });
  } finally {
    lock.releaseLock();
  }

  try {
    sendNotification(record, priv);
  } catch (err) {
    console.error('Notification email failed: ' + err);
  }

  return jsonResponse({ ok: true });
}

/** Emails the owner. Recipient: Private_Settings notification_email, else the script owner. */
function sendNotification(record, priv) {
  var to = getPrivateSetting('notification_email', priv);
  if (!to || to.indexOf('@') === -1) to = Session.getEffectiveUser().getEmail();
  if (!to) return;

  var kind = record.form || 'website';
  var who = record.name || record.email || 'someone';
  var lines = INQUIRY_HEADERS
    .filter(function (h) { return h !== 'timestamp' && record[h]; })
    .map(function (h) { return h + ': ' + record[h]; });

  var options = {
    to: to,
    subject: 'New ' + kind + ' inquiry from ' + who,
    body: lines.join('\n') + '\n\nAll inquiries (private sheet): ' + priv.getUrl()
  };
  if (record.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) options.replyTo = record.email;
  MailApp.sendEmail(options);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Simple health check so opening the /exec URL in a browser shows something. */
function doGet() {
  return jsonResponse({ ok: true, service: 'inquiries' });
}
