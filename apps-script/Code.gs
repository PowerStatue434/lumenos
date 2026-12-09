/**
 * Lumen — Link Generator (Google Apps Script web app)
 *
 * Serves a small UI that turns any URL into a separate short link, and
 * redirects those links back to the original URL.
 *
 * Short link format:
 *   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?r=<id>
 *
 * Direct / stateless format:
 *   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?u=https%3A%2F%2Fexample.com
 *
 * JSON API (JSONP friendly):
 *   .../exec?api=create&u=example.com&alias=my-link&callback=cb
 *   .../exec?api=list&callback=cb
 *   .../exec?api=ping
 *
 * Deploy: Deploy > New deployment > Web app
 *   Execute as: Me
 *   Who has access: Anyone
 */

var STORE_KEY = 'lumen_links_v1';
var MAX_LINKS = 500;

/* ------------------------------ web entry points ------------------------------ */

function doGet(e) {
  var p = (e && e.parameter) || {};

  // tiny JSON API first, because `u` is shared with the redirect below
  // NOTE: Google strips a query parameter literally named "url" from the /exec
  // redirect, so the target is accepted as `u`, `target` or `link` instead.
  if (p.api === 'ping') {
    return _json({ ok: true, version: 2, at: new Date().toISOString() }, p.callback);
  }
  if (p.api === 'create') {
    return _json(_create(p.u || p.target || p.link || p.url, p.alias, p.title), p.callback);
  }
  if (p.api === 'list') {
    try {
      return _json({ ok: true, links: _list() }, p.callback);
    } catch (err) {
      return _json({ ok: false, error: String(err) }, p.callback);
    }
  }
  if (p.api === 'delete') {
    return _json(_delete(p.id), p.callback);
  }

  // ?r=<id>  -> redirect to a saved link
  if (p.r) return _redirect(_store()[p.r]);

  // ?u=<url> -> redirect without saving (works forever, even if storage is wiped)
  if (p.u) {
    var direct = _cleanUrl(p.u);
    if (direct) return _redirect({ url: direct, title: p.t || direct });
    return _error('That does not look like a valid http(s) URL.');
  }

  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Lumen — Link Generator')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  var data = {};
  try {
    data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    data = {};
  }
  var result = data.action === 'delete'
    ? _delete(data.id)
    : data.action === 'list'
      ? { ok: true, links: _list() }
      : _create(data.url, data.alias, data.title);

  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------ exposed to the UI ------------------------------ */

function createLink(url, alias, title) {
  return _create(url, alias, title);
}

function listLinks() {
  return _list();
}

function deleteLink(id) {
  return _delete(id);
}

/* ------------------------------ core logic ------------------------------ */

function _create(rawUrl, rawAlias, rawTitle) {
  try {
    var url = _cleanUrl(rawUrl);
    if (!url) return { ok: false, error: 'Enter a valid http(s) URL.' };

    var alias = String(rawAlias || '').trim();
    var id = alias ? _slug(alias) : _randomId();
    if (!id) return { ok: false, error: 'Alias needs at least one letter or number.' };

    var links = _store();
    if (links[id]) return { ok: false, error: 'The alias "' + id + '" is already taken.' };

    links[id] = {
      url: url,
      title: String(rawTitle || '').trim().slice(0, 120),
      created: new Date().toISOString()
    };
    _save(links);

    return { ok: true, id: id, url: url, shortUrl: shortUrl(id) };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

function _list() {
  var links = _store();
  return Object.keys(links)
    .map(function (id) {
      return {
        id: id,
        url: links[id].url,
        title: links[id].title || '',
        created: links[id].created || '',
        shortUrl: shortUrl(id)
      };
    })
    .sort(function (a, b) { return (b.created || '').localeCompare(a.created || ''); })
    .slice(0, MAX_LINKS);
}

function _delete(id) {
  var links = _store();
  if (!id || !links[id]) return { ok: false, error: 'Link not found.' };
  var url = links[id].url;
  delete links[id];
  _save(links);
  return { ok: true, id: id, url: url };
}

function shortUrl(id) {
  return _base() + '?r=' + encodeURIComponent(id);
}

function _base() {
  var url = ScriptApp.getService().getUrl() || '';
  return url.replace(/\/dev$/, '/exec');
}

/* ------------------------------ storage ------------------------------ */

function _store() {
  var raw = PropertiesService.getScriptProperties().getProperty(STORE_KEY);
  if (!raw) return {};
  try {
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    return {};
  }
}

function _save(links) {
  var keys = Object.keys(links);
  if (keys.length > MAX_LINKS) {
    keys.sort(function (a, b) {
      return String(links[a].created || '').localeCompare(String(links[b].created || ''));
    });
    keys.slice(0, keys.length - MAX_LINKS).forEach(function (k) { delete links[k]; });
  }
  PropertiesService.getScriptProperties().setProperty(STORE_KEY, JSON.stringify(links));
}

/* ------------------------------ helpers ------------------------------ */

function _cleanUrl(value) {
  if (!value) return '';
  var v = String(value).trim();
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  if (/\s/.test(v)) return '';
  var m = v.match(/^(https?):\/\/([^\/?#]+)([^\s]*)$/i);
  if (!m) return '';
  var scheme = m[1].toLowerCase();
  var host = m[2];
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return '';
  var hostname = host.split(':')[0].toLowerCase();
  if (hostname === 'localhost') return scheme + '://' + host + (m[3] || '');
  if (hostname.indexOf('.') === -1) return '';
  if (/^[.-]|[.-]$/.test(hostname)) return '';
  if (hostname.indexOf('..') !== -1) return '';
  return scheme + '://' + host + (m[3] || '');
}

function _slug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function _randomId() {
  var taken = _store();
  var alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  for (var attempt = 0; attempt < 50; attempt++) {
    var id = '';
    for (var i = 0; i < 6; i++) {
      id += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    if (!taken[id]) return id;
  }
  return 'l' + Date.now().toString(36);
}

function _redirect(link) {
  if (!link || !link.url) return _error('This link does not exist or was deleted.');
  var url = link.url;
  var title = link.title || url;
  var html =
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="robots" content="noindex">' +
    '<meta http-equiv="refresh" content="0;url=' + _esc(url) + '">' +
    '<title>Redirecting…</title>' +
    '<style>html,body{height:100%;margin:0;background:#0d0b1e;color:#e9e6ff;' +
    'font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;display:grid;place-items:center;text-align:center}' +
    'a{color:#ff7a59}small{color:#8f8ab8;display:block;margin-top:8px}</style></head>' +
    '<body><div><p>Redirecting to <a href="' + _esc(url) + '">' + _esc(title) + '</a>…</p>' +
    '<small>' + _esc(url) + '</small></div>' +
    '<script>location.replace(' + JSON.stringify(url) + ');</script></body></html>';
  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function _error(message) {
  var html =
    '<!doctype html><html><head><meta charset="utf-8"><title>Link not found</title>' +
    '<style>html,body{height:100%;margin:0;background:#0d0b1e;color:#e9e6ff;' +
    'font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center}</style></head>' +
    '<body><p>' + _esc(message) + '</p></body></html>';
  return HtmlService.createHtmlOutput(html);
}

function _json(payload, callback) {
  var body = JSON.stringify(payload);
  if (callback) {
    return ContentService
      .createTextOutput(String(callback).replace(/[^a-zA-Z0-9_.$]/g, '') + '(' + body + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

function _esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
