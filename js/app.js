// Wanisa Renovations quotation, invoice and receipt generator: runs fully in the browser, nothing is uploaded.
// Only the company details, the number counters and your own price list are kept (localStorage).
// Client details are never stored: they exist in the open form and the PDF you download.
(function () {
  'use strict';

  var SERVICES = [
    'Electrician', 'Plumber', 'IKEA Furniture Assembly', 'Tile Installation',
    'Waterproofing', 'House Painting', 'Kitchen Sink Blockage',
  ];
  var OTHER = '__other__';
  var LIST = 'p:'; // option value of a price-list item: 'p:<id>'
  var UNITS = ['pcs', 'unit', 'set', 'point', 'sq ft', 'm²', 'ft', 'm', 'lot', 'job', 'day', 'hour', 'trip'];
  var DEFAULTS = {
    name: 'Wanisa Renovations',
    reg: '',
    address: 'Jalan Aman, Desa Aman Puri\n52100 Kuala Lumpur\nWilayah Persekutuan Kuala Lumpur, Malaysia',
    phone: '+60 14-630 8041',
    email: 'wanisarenovations@gmail.com',
    web: 'www.wanisarenovations.com',
    prefix: 'WR',
    nextQuote: 1,
    nextInvoice: 1,
    nextReceipt: 1,
    docType: 'invoice',
    bank: '',
    thanks: 'Thank you for choosing Wanisa Renovations!',
    quoteDays: 30,
    quoteTerms: 'Prices are in Ringgit Malaysia (RM).\n' +
      'Work starts after this quotation is accepted.\n' +
      'Any extra work found on site is quoted separately and only done after you agree to it.',
  };
  var KEY_SETTINGS = 'wanisa-receipt-settings';
  var KEY_PRICES = 'wanisa-price-list';
  var KEY_OLD_DRAFT = 'wanisa-receipt-draft'; // older versions saved the form here; removed on load

  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: still works, just not remembered */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  var settings = Object.assign({}, DEFAULTS, store.get(KEY_SETTINGS) || {});
  ['taxLabel', 'taxRate', 'taxReg'].forEach(function (k) { delete settings[k]; }); // tax option removed
  if (settings.next) { settings.nextInvoice = Math.max(settings.nextInvoice, settings.next); delete settings.next; } // one counter before

  // Wording and number series per document type
  var TYPES = {
    quote: {
      title: 'QUOTATION', noLabel: 'Quotation no.', code: 'QUO', counter: 'nextQuote', word: 'quotation', file: 'Quotation',
      party: 'PREPARED FOR', total: 'TOTAL QUOTED',
      payLine: function (s) { return 'This quotation is valid until ' + niceDate(s.valid) + '.'; },
      hint: 'A price offer before the work starts: shows how long the price is valid, not a bill. ' +
        'Customer agreed? Switch to Invoice and the customer and items stay.',
      notes: 'e.g. Price includes 2 coats of paint; customer supplies the tiles',
    },
    invoice: {
      title: 'INVOICE', noLabel: 'Invoice no.', code: 'INV', counter: 'nextInvoice', word: 'invoice', file: 'Invoice',
      party: 'CUSTOMER DETAILS', total: 'TOTAL',
      payLine: function (s) { return 'Payment method: ' + s.method; },
      hint: 'A bill for the work: shows the payment method, not marked as paid.',
      notes: 'e.g. 3-month workmanship warranty on the waterproofing',
    },
    receipt: {
      title: 'RECEIPT', noLabel: 'Receipt no.', code: 'RCP', counter: 'nextReceipt', word: 'receipt', file: 'Receipt',
      party: 'RECEIVED FROM', total: 'TOTAL PAID',
      payLine: function (s) { return 'Payment received in full by ' + s.method.toLowerCase() + '.'; },
      hint: 'Proof of payment: confirms the amount was paid in full.',
      notes: 'e.g. 3-month workmanship warranty on the waterproofing',
    },
  };
  var CODES = Object.keys(TYPES).map(function (t) { return TYPES[t].code; }).join('|');

  // ---------- money (whole sen, no floating point drift) ----------
  function toSen(v) { var n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? Math.round(n * 100) : 0; }
  function num(v) { var n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? n : 0; }
  function rm(sen) {
    return 'RM ' + (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function plain(sen) {
    return (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return iso(new Date()); }
  function addDays(isoDate, n) {
    var p = String(isoDate).split('-').map(Number);
    if (p.length !== 3 || !p[0]) return '';
    return iso(new Date(p[0], p[1] - 1, p[2] + n));
  }
  function docNo(type) { return settings.prefix + '-' + TYPES[type].code + '-' + new Date().getFullYear() + '-' + String(settings[TYPES[type].counter]).padStart(4, '0'); }
  function docType() {
    var c = document.querySelector('input[name="doc-type"]:checked');
    return c && TYPES[c.value] ? c.value : 'invoice';
  }
  function niceDate(isoDate) {
    var p = String(isoDate).split('-');
    if (p.length !== 3) return isoDate;
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p[1]) - 1];
    return Number(p[2]) + ' ' + m + ' ' + p[0];
  }
  function qtyText(i) { return String(i.qty) + (i.unit ? ' ' + i.unit : ''); }

  // ---------- price list (your own items with your usual price, saved on this device) ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function cleanPrices(list) {
    if (list && !Array.isArray(list) && Array.isArray(list.items)) list = list.items; // exported file
    if (!Array.isArray(list)) return [];
    return list.filter(function (p) { return p && typeof p.name === 'string' && p.name.trim(); }).map(function (p) {
      return {
        id: String(p.id || uid()).slice(0, 24),
        name: p.name.trim().slice(0, 80),
        desc: String(p.desc || '').trim().slice(0, 160),
        unit: String(p.unit || '').trim().slice(0, 12),
        price: Math.max(0, toSen(p.price) / 100),
      };
    });
  }
  var prices = cleanPrices(store.get(KEY_PRICES));
  function priceById(id) { for (var k = 0; k < prices.length; k++) if (prices[k].id === id) return prices[k]; return null; }
  function priceLabel(p) { return p.name + '  ·  ' + rm(toSen(p.price)) + (p.unit ? ' / ' + p.unit : ''); }
  function savePrices() { store.set(KEY_PRICES, prices); refreshSelects(); }

  // ---------- service rows ----------
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  function field(label, input, cls) {
    var l = el('label', { class: cls || '' });
    l.appendChild(document.createTextNode(label));
    l.appendChild(input);
    return l;
  }

  function fillServiceOptions(select) {
    select.textContent = '';
    select.appendChild(el('option', { value: '', text: 'Choose a service…' }));
    var main = el('optgroup', { label: 'Wanisa services' });
    SERVICES.forEach(function (s) { main.appendChild(el('option', { value: s, text: s })); });
    select.appendChild(main);
    if (prices.length) {
      var mine = el('optgroup', { label: 'My price list' });
      prices.forEach(function (p) { mine.appendChild(el('option', { value: LIST + p.id, text: priceLabel(p) })); });
      select.appendChild(mine);
    }
    select.appendChild(el('option', { value: OTHER, text: 'Other (type your own)' }));
  }

  function addItem(data) {
    data = data || {};
    var select = el('select', { 'aria-label': 'Service' });
    fillServiceOptions(select);
    select.value = data.service || '';

    var custom = el('input', { placeholder: 'e.g. Ceiling repair, gate motor', maxlength: '80' });
    custom.value = data.custom || '';
    var desc = el('input', { placeholder: 'optional, e.g. master bathroom floor', maxlength: '160' });
    desc.value = data.desc || '';
    var qty = el('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal' });
    qty.value = data.qty != null ? data.qty : 1;
    var unit = el('input', { list: 'units', placeholder: 'pcs', maxlength: '12', autocomplete: 'off' });
    unit.value = data.unit || '';
    var price = el('input', { type: 'number', min: '0', step: '0.01', inputmode: 'decimal', placeholder: '0.00' });
    price.value = data.price != null ? data.price : '';
    var amount = el('div', { class: 'amount', 'aria-live': 'polite' });
    var remove = el('button', { type: 'button', class: 'remove', 'aria-label': 'Remove this service', title: 'Remove', text: '×' });
    var keep = el('button', { type: 'button', class: 'btn btn--small btn--outline save-list', text: '+ Save to my price list' });

    var customLabel = field('Service name *', custom, 'custom');
    var row = el('div', { class: 'item' }, [
      field('Service *', select, 'service'),
      field('Details', desc, 'desc'),
      field('Qty', qty, 'qty'),
      field('Unit', unit, 'unit'),
      field('Price (RM) *', price, 'price'),
      amount,
      remove,
      customLabel,
      keep,
    ]);
    function syncCustom() { customLabel.hidden = keep.hidden = select.value !== OTHER; }

    select.addEventListener('change', function () {
      var p = select.value.indexOf(LIST) === 0 ? priceById(select.value.slice(LIST.length)) : null;
      if (p) {
        row.refs.listName = p.name;
        if (!desc.value.trim() || desc.value === row.refs.autoDesc) { desc.value = p.desc; row.refs.autoDesc = p.desc; }
        unit.value = p.unit;
        price.value = p.price ? p.price.toFixed(2) : '';
      }
      syncCustom();
      if (select.value === OTHER) custom.focus();
      update();
    });
    remove.addEventListener('click', function () {
      if (document.querySelectorAll('.item').length > 1) row.remove();
      else { select.value = ''; custom.value = ''; desc.value = ''; qty.value = 1; unit.value = ''; price.value = ''; }
      syncCustom(); update();
    });
    keep.addEventListener('click', function () {
      var name = custom.value.trim();
      if (!name) { custom.classList.add('invalid'); custom.focus(); status('Type the service name first, then save it to your price list.'); return; }
      var item = { name: name, desc: desc.value.trim(), unit: unit.value.trim(), price: price.value };
      var same = prices.filter(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })[0];
      if (same) {
        if (!window.confirm('“' + same.name + '” is already in your price list at ' + rm(toSen(same.price)) + '. Update it with this price and details?')) return;
        Object.assign(same, cleanPrices([Object.assign({ id: same.id }, item)])[0]);
      } else {
        same = cleanPrices([item])[0];
        prices.push(same);
      }
      savePrices();
      row.refs.listName = same.name;
      row.refs.autoDesc = same.desc;
      select.value = LIST + same.id;
      syncCustom(); update();
      status('Saved “' + same.name + '” to your price list. It is now in the Service list of every document.');
    });

    row.refs = { select: select, custom: custom, desc: desc, qty: qty, unit: unit, price: price, amount: amount, sync: syncCustom };
    if (select.value.indexOf(LIST) === 0) row.refs.listName = (priceById(select.value.slice(LIST.length)) || {}).name;
    $('items').appendChild(row);
    syncCustom();
    return row;
  }

  // The price list changed: rebuild every Service dropdown, keeping each row's choice.
  function refreshSelects() {
    document.querySelectorAll('.item').forEach(function (row) {
      var r = row.refs, v = r.select.value;
      fillServiceOptions(r.select);
      if (v.indexOf(LIST) === 0 && !priceById(v.slice(LIST.length))) { r.select.value = OTHER; r.custom.value = r.listName || ''; } // item was deleted: keep its name
      else r.select.value = v;
      if (r.select.value.indexOf(LIST) === 0) r.listName = priceById(r.select.value.slice(LIST.length)).name;
      r.sync();
    });
    update();
  }

  var statusTimer;
  function status(msg) {
    var s = $('list-status');
    s.textContent = msg; s.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () { s.hidden = true; }, 6000);
  }

  function readItems() {
    return Array.prototype.map.call(document.querySelectorAll('.item'), function (row) {
      var r = row.refs, v = r.select.value, name;
      if (v === OTHER) name = r.custom.value.trim();
      else if (v.indexOf(LIST) === 0) name = (priceById(v.slice(LIST.length)) || {}).name || r.listName || '';
      else name = v;
      var q = num(r.qty.value);
      var unitSen = toSen(r.price.value);
      return {
        row: row, name: name, desc: r.desc.value.trim(), qty: q, unit: r.unit.value.trim(), price: unitSen, total: Math.round(q * unitSen),
      };
    });
  }

  function state() {
    var items = readItems();
    var total = items.reduce(function (s, i) { return s + i.total; }, 0);
    return {
      type: docType(), number: $('r-number').value.trim(), date: $('r-date').value, method: $('r-method').value, valid: $('r-valid').value,
      client: { name: $('c-name').value.trim(), phone: $('c-phone').value.trim(), email: $('c-email').value.trim(), address: $('c-address').value.trim() },
      items: items, total: total, notes: $('r-notes').value.trim(),
    };
  }

  function update() {
    var s = state();
    s.items.forEach(function (i) { i.row.refs.amount.textContent = rm(i.total); });
    $('t-total').textContent = rm(s.total);
    $('t-label').textContent = TYPES[s.type].total.charAt(0) + TYPES[s.type].total.slice(1).toLowerCase();
  }

  // Nothing is saved, so warn before closing or reloading a filled-in form.
  function hasContent() {
    var s = state();
    return Boolean(s.client.name || s.client.phone || s.notes || s.items.some(function (i) { return i.name || i.price; }));
  }
  window.addEventListener('beforeunload', function (e) {
    if (!hasContent()) return;
    e.preventDefault();
    e.returnValue = '';
  });

  // ---------- validation ----------
  // The PDF fonts cover Latin letters (incl. accents); other scripts would print as garbage.
  var LATIN = /^[\u0000-ÿ‘’“”–•…€]*$/;
  function validate(s) {
    document.querySelectorAll('.invalid').forEach(function (e) { e.classList.remove('invalid'); });
    var bad = [];
    function flag(input, msg) { input.classList.add('invalid'); bad.push(msg); }
    if (!s.number) flag($('r-number'), 'number');
    if (!s.date) flag($('r-date'), 'date');
    if (s.type === 'quote') {
      if (!s.valid) flag($('r-valid'), 'valid-until date');
      else if (s.date && s.valid < s.date) flag($('r-valid'), 'valid-until date (it must be on or after the quotation date)');
    }
    if (!s.client.name) flag($('c-name'), 'client name');
    if (!s.client.phone) flag($('c-phone'), 'client phone');
    var filled = s.items.filter(function (i) { return i.name || i.price; });
    if (!filled.length) flag(s.items[0].row.refs.select, 'at least one service');
    filled.forEach(function (i) {
      if (!i.name) flag(i.row.refs.select.value === OTHER ? i.row.refs.custom : i.row.refs.select, 'service name');
      if (i.price <= 0) flag(i.row.refs.price, 'price');
      if (i.qty <= 0) flag(i.row.refs.qty, 'quantity');
    });
    var texts = [s.client.name, s.client.address, s.notes].concat(filled.map(function (i) { return i.name + i.desc + i.unit; }));
    if (!texts.every(function (t) { return LATIN.test(t); })) bad.push('Latin letters only (the PDF cannot print Chinese/Tamil/Jawi characters)');
    var err = $('form-error');
    err.hidden = !bad.length;
    err.textContent = bad.length ? 'Please check: ' + bad.filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ') + '.' : '';
    return bad.length ? null : Object.assign({}, s, { items: filled });
  }

  // ---------- PDF ----------
  var INK = [45, 45, 45], CHAR = [47, 47, 49], MUTED = [107, 101, 103], PEARL = [237, 233, 233], DOVE = [216, 209, 208];

  function buildPdf(s) {
    var JsPDF = window.jspdf.jsPDF;
    var doc = new JsPDF({ unit: 'mm', format: 'a4' });
    var W = 210, M = 16, R = W - M;
    var cfg = settings;
    var T = TYPES[s.type];
    var isQuote = s.type === 'quote';

    // letterhead: logo left, company details right
    var logoW = 64, logoH = logoW * window.WANISA_LOGO.h / window.WANISA_LOGO.w;
    doc.addImage(window.WANISA_LOGO.src, 'PNG', M, 14, logoW, logoH, 'logo', 'FAST');
    var y = 15;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, CHAR);
    doc.text(cfg.name, R, y, { align: 'right' }); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, MUTED);
    var lines = [];
    if (cfg.reg) lines.push('SSM: ' + cfg.reg);
    String(cfg.address || '').split('\n').forEach(function (l) { if (l.trim()) lines.push(l.trim()); });
    if (cfg.phone) lines.push('Tel / WhatsApp: ' + cfg.phone);
    if (cfg.email) lines.push(cfg.email);
    if (cfg.web) lines.push(cfg.web);
    lines.forEach(function (l) { doc.text(l, R, y, { align: 'right' }); y += 4; });
    y = Math.max(y, 14 + logoH) + 4;
    doc.setDrawColor.apply(doc, CHAR); doc.setLineWidth(0.8); doc.line(M, y, R, y);
    doc.setDrawColor.apply(doc, DOVE); doc.setLineWidth(0.3); doc.line(M, y + 1.4, R, y + 1.4);
    y += 12;

    // title + document facts
    doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.setTextColor.apply(doc, CHAR);
    doc.text(T.title, M, y);
    var facts = [[T.noLabel, s.number], ['Date', niceDate(s.date)], isQuote ? ['Valid until', niceDate(s.valid)] : ['Payment method', s.method]];
    var fy = y - 7;
    facts.forEach(function (f) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, MUTED);
      doc.text(f[0], R - 64, fy);
      doc.setFont('helvetica', 'bold'); doc.setTextColor.apply(doc, INK);
      doc.text(String(f[1]), R, fy, { align: 'right' });
      fy += 5;
    });
    y = Math.max(y + 10, fy + 4);

    // customer box
    doc.setFillColor.apply(doc, PEARL);
    var c = s.client;
    var clientLines = [c.phone, c.email].concat(c.address ? doc.splitTextToSize(c.address, 110) : []).filter(Boolean);
    var boxH = 13 + clientLines.length * 4.5;
    doc.roundedRect(M, y, R - M, boxH, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, MUTED);
    doc.text(T.party, M + 5, y + 6);
    doc.setFontSize(11.5); doc.setTextColor.apply(doc, INK);
    doc.text(c.name, M + 5, y + 11.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, MUTED);
    clientLines.forEach(function (l, k) { doc.text(l, M + 5, y + 16.5 + k * 4.5); });
    y += boxH + 7;

    // services table
    var hasUnit = s.items.some(function (i) { return i.unit; });
    doc.autoTable({
      startY: y,
      margin: { left: M, right: M, bottom: 18 },
      head: [['#', 'Service', 'Qty', 'Unit price (RM)', 'Amount (RM)']],
      body: s.items.map(function (i, k) {
        return [String(k + 1), i.desc ? i.name + '\n' + i.desc : i.name, qtyText(i), plain(i.price), plain(i.total)];
      }),
      theme: 'plain',
      styles: { font: 'helvetica', fontSize: 9.5, textColor: INK, cellPadding: { top: 3, bottom: 3, left: 3, right: 3 }, valign: 'top' },
      headStyles: { fillColor: CHAR, textColor: PEARL, fontStyle: 'bold', fontSize: 9 },
      alternateRowStyles: { fillColor: [248, 246, 246] },
      columnStyles: {
        0: { cellWidth: 11, halign: 'center', textColor: MUTED },
        2: { cellWidth: hasUnit ? 24 : 16, halign: 'center' },
        3: { cellWidth: 32, halign: 'right' },
        4: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: function (d) {
        if (d.section === 'head' && d.column.index >= 3) d.cell.styles.halign = 'right';
        if (d.section === 'head' && (d.column.index === 0 || d.column.index === 2)) d.cell.styles.halign = 'center';
      },
      didDrawPage: footer,
    });
    y = doc.lastAutoTable.finalY + 6;

    // total
    if (y + 40 > 270) { doc.addPage(); footer(); y = 24; }
    var tableEnd = y - 6;
    var tx = R - 80;
    y += 2;
    doc.setFillColor.apply(doc, CHAR);
    doc.roundedRect(tx - 4, y - 3, R - tx + 4, 11, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setTextColor.apply(doc, PEARL); doc.setFontSize(11);
    doc.text(T.total, tx, y + 4);
    doc.setFontSize(12.5); doc.text(rm(s.total), R - 3, y + 4.2, { align: 'right' });

    // left column next to the total: payment status / validity + notes + bank details
    var ly = tableEnd + 6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor.apply(doc, CHAR);
    doc.text(T.payLine(s), M, ly);
    ly += 6;
    function block(title, text, width) {
      if (!text) return;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      var t = doc.splitTextToSize(text, width);
      if (ly + 4 + t.length * 4.2 > 278) { doc.addPage(); footer(); ly = 24; y = 0; } // y = 0: the total box is on the page before
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, MUTED);
      doc.text(title, M, ly); ly += 4;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, INK);
      doc.text(t, M, ly); ly += t.length * 4.2 + 3;
    }
    block('NOTES', s.notes, tx - M - 12);
    block('PAYMENT DETAILS', cfg.bank, tx - M - 12);
    if (isQuote && cfg.quoteTerms) {
      ly = Math.max(ly, y + 16); // full width, below the total box
      block('TERMS', cfg.quoteTerms, R - M);
    }

    // thank-you line + note instead of a signature (quotation: a box for the customer to accept)
    var sy = isQuote ? ly + 6 : Math.max(y + 24, ly + 10);
    if (sy + (isQuote ? 44 : 6) > 272) { doc.addPage(); footer(); sy = 30; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor.apply(doc, CHAR);
    doc.text(cfg.thanks || '', M, sy);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, MUTED);
    doc.text(isQuote
      ? 'This is a computer-generated quotation. To accept, sign below or confirm by WhatsApp' + (cfg.phone ? ' to ' + cfg.phone : '') + '.'
      : 'This is a computer-generated ' + T.word + ' and does not require a signature.', M, sy + 5);
    if (isQuote) acceptance(sy + 11);

    // page numbers once all pages exist
    var n = doc.getNumberOfPages();
    for (var p = 1; p <= n; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor.apply(doc, MUTED);
      doc.text('Page ' + p + ' of ' + n, R, 290, { align: 'right' });
    }
    doc.setProperties({ title: T.file + ' ' + s.number, subject: T.file + ' for ' + c.name, author: cfg.name, creator: cfg.name });
    return doc;

    function acceptance(ay) {
      doc.setDrawColor.apply(doc, DOVE); doc.setLineWidth(0.4);
      doc.roundedRect(M, ay, R - M, 31, 2, 2, 'S');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, MUTED);
      doc.text('CUSTOMER ACCEPTANCE', M + 5, ay + 6);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, INK);
      doc.text('I accept this quotation (' + s.number + ', ' + rm(s.total) + ') and its terms.', M + 5, ay + 11.5);
      var cols = [['Name', M + 5, 58], ['Signature', M + 70, 58], ['Date', M + 135, R - M - 140]];
      cols.forEach(function (col) {
        doc.setDrawColor.apply(doc, MUTED); doc.setLineWidth(0.3);
        doc.line(col[1], ay + 23, col[1] + col[2], ay + 23);
        doc.setFontSize(8); doc.setTextColor.apply(doc, MUTED);
        doc.text(col[0], col[1], ay + 27);
      });
    }

    function footer() {
      doc.setDrawColor.apply(doc, DOVE); doc.setLineWidth(0.3); doc.line(M, 284, R, 284);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor.apply(doc, MUTED);
      doc.text(cfg.name + '  ·  ' + [cfg.phone, cfg.web].filter(Boolean).join('  ·  ') + '  ·  Computer-generated ' + T.word, M, 290);
    }
  }

  function fileName(s) {
    var who = s.client.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    return TYPES[s.type].file + '-' + s.number.replace(/[^A-Za-z0-9-]+/g, '') + (who ? '-' + who : '') + '.pdf';
  }

  // ---------- numbering: one series per document type ----------
  function numberOf(str) { var m = String(str).match(/(\d+)\s*$/); return m ? Number(m[1]) : 0; }
  // A number belongs to a series when it carries that type's code, e.g. WR-RCP-2026-0007
  function inSeries(number, type) { return new RegExp('-' + TYPES[type].code + '-\\d{4}-\\d+$').test(number); }
  function markUsed(s) {
    if (!inSeries(s.number, s.type)) return; // a number from another series or typed by hand does not move the counter
    var key = TYPES[s.type].counter;
    var used = numberOf(s.number);
    if (used >= settings[key]) { settings[key] = used + 1; store.set(KEY_SETTINGS, settings); }
  }

  // Switching type: labels follow, and an untouched number moves to that type's series.
  // Customer, items and notes stay, so an accepted quotation becomes the invoice in one click.
  var shownType = null;
  function applyType() {
    var prev = shownType;
    var t = docType();
    var T = TYPES[t];
    shownType = t;
    $('no-label').textContent = T.noLabel;
    $('type-hint').textContent = T.hint;
    $('method-wrap').hidden = t === 'quote';
    $('valid-wrap').hidden = t !== 'quote';
    $('r-notes').placeholder = T.notes;
    var current = $('r-number').value.trim();
    if (prev && (!current || inSeries(current, prev))) $('r-number').value = docNo(t);
    if (settings.docType !== t) { settings.docType = t; store.set(KEY_SETTINGS, settings); }
    update();
  }
  document.querySelectorAll('input[name="doc-type"]').forEach(function (r) { r.addEventListener('change', applyType); });

  // Valid-until follows the quotation date until you change it yourself
  var validTouched = false;
  function quoteDays() { return Math.max(1, Math.floor(num(settings.quoteDays)) || DEFAULTS.quoteDays); }
  $('r-valid').addEventListener('input', function () { validTouched = true; });
  $('r-date').addEventListener('input', function () { if (!validTouched) $('r-valid').value = addDays($('r-date').value, quoteDays()); });

  // ---------- form setup ----------
  function fill() {
    $('items').textContent = '';
    var t = TYPES[settings.docType] ? settings.docType : 'invoice';
    document.querySelector('input[name="doc-type"][value="' + t + '"]').checked = true;
    shownType = null;
    $('r-number').value = docNo(t);
    $('r-date').value = today();
    $('r-valid').value = addDays(today(), quoteDays());
    validTouched = false;
    $('r-method').value = 'Cash';
    ['c-name', 'c-phone', 'c-email', 'c-address', 'r-notes'].forEach(function (id) { $(id).value = ''; });
    addItem();
    $('form-error').hidden = true;
    applyType();
  }

  var units = $('units');
  UNITS.forEach(function (u) { units.appendChild(el('option', { value: u })); });

  $('add-item').addEventListener('click', function () { addItem().refs.select.focus(); update(); });
  $('receipt-form').addEventListener('input', update);
  $('receipt-form').addEventListener('change', update);

  $('preview').addEventListener('click', function () {
    var s = validate(state());
    if (!s) return;
    var win = window.open('', '_blank');
    var url = buildPdf(s).output('bloburl');
    if (win) win.location.href = url; else window.location.href = url;
  });
  $('receipt-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var s = validate(state());
    if (!s) return;
    buildPdf(s).save(fileName(s));
    markUsed(s);
  });
  $('new-receipt').addEventListener('click', function () {
    var s = state();
    var started = s.client.name || s.items.some(function (i) { return i.name || i.price; });
    if (started && !window.confirm('Start a new ' + TYPES[s.type].word + '? The current form will be cleared.')) return;
    markUsed(s);
    fill();
    $('c-name').focus();
  });

  // ---------- settings dialog ----------
  var SFIELDS = {
    name: 's-name', reg: 's-reg', address: 's-address', phone: 's-phone', email: 's-email', web: 's-web', prefix: 's-prefix',
    nextQuote: 's-next-quo', nextInvoice: 's-next-inv', nextReceipt: 's-next-rcp', bank: 's-bank', thanks: 's-thanks',
    quoteDays: 's-quote-days', quoteTerms: 's-quote-terms',
  };
  $('open-settings').addEventListener('click', function () {
    Object.keys(SFIELDS).forEach(function (k) { $(SFIELDS[k]).value = settings[k]; });
    $('settings').returnValue = '';
    $('settings').showModal();
  });
  $('settings').addEventListener('close', function () {
    if ($('settings').returnValue !== 'save') return;
    var oldDays = quoteDays();
    Object.keys(SFIELDS).forEach(function (k) { settings[k] = $(SFIELDS[k]).value.trim(); });
    ['nextQuote', 'nextInvoice', 'nextReceipt'].forEach(function (k) { settings[k] = Math.max(1, Math.floor(num(settings[k])) || 1); });
    settings.quoteDays = quoteDays();
    settings.prefix = settings.prefix || 'WR';
    settings.name = settings.name || DEFAULTS.name;
    store.set(KEY_SETTINGS, settings);
    var before = $('r-number').value.trim();
    if (!before || new RegExp('-(' + CODES + ')-\\d{4}-\\d+$').test(before)) $('r-number').value = docNo(docType()); // follow a changed prefix/counter
    if (!validTouched && settings.quoteDays !== oldDays) $('r-valid').value = addDays($('r-date').value, settings.quoteDays);
    update();
  });

  // ---------- price list dialog ----------
  // The dialog edits a copy; nothing changes until you press Save.
  function priceRow(p) {
    p = p || {};
    var name = el('input', { maxlength: '80', placeholder: 'e.g. Replace ceiling light point' });
    name.value = p.name || '';
    var desc = el('input', { maxlength: '160', placeholder: 'optional, printed under the name' });
    desc.value = p.desc || '';
    var unit = el('input', { list: 'units', maxlength: '12', placeholder: 'pcs', autocomplete: 'off' });
    unit.value = p.unit || '';
    var price = el('input', { type: 'number', min: '0', step: '0.01', inputmode: 'decimal', placeholder: '0.00' });
    price.value = p.price ? Number(p.price).toFixed(2) : '';
    var remove = el('button', { type: 'button', class: 'remove', 'aria-label': 'Delete this item', title: 'Delete', text: '×' });
    var row = el('div', { class: 'price-row' }, [
      field('Name *', name, 'p-name'), field('Details', desc, 'p-desc'), field('Unit', unit), field('Price (RM)', price), remove,
    ]);
    row.refs = { id: p.id || '', name: name, desc: desc, unit: unit, price: price };
    remove.addEventListener('click', function () { row.remove(); syncEmpty(); });
    $('price-rows').appendChild(row);
    syncEmpty();
    return row;
  }
  function syncEmpty() { $('prices-empty').hidden = Boolean(document.querySelector('.price-row')); }
  function readPriceRows(strict) {
    var ok = true;
    document.querySelectorAll('.price-row .invalid').forEach(function (e) { e.classList.remove('invalid'); });
    var list = Array.prototype.map.call(document.querySelectorAll('.price-row'), function (row) {
      var r = row.refs;
      var item = { id: r.id, name: r.name.value.trim(), desc: r.desc.value.trim(), unit: r.unit.value.trim(), price: r.price.value };
      if (!item.name && (item.desc || item.unit || item.price)) { r.name.classList.add('invalid'); ok = false; }
      if (item.name && !LATIN.test(item.name + item.desc + item.unit)) { r.name.classList.add('invalid'); ok = false; }
      return item;
    });
    if (strict && !ok) return null;
    return cleanPrices(list);
  }
  function pricesMsg(text, isError) {
    var m = $('prices-msg');
    m.textContent = text; m.hidden = !text;
    m.className = isError ? 'error' : 'hint ok';
  }

  $('open-prices').addEventListener('click', function () {
    $('price-rows').textContent = '';
    prices.forEach(priceRow);
    syncEmpty();
    pricesMsg('');
    $('prices').returnValue = '';
    $('prices').showModal();
  });
  $('add-price').addEventListener('click', function () { priceRow().refs.name.focus(); });
  $('prices-form').addEventListener('submit', function (e) {
    var by = e.submitter;
    if (!by || by.value !== 'save') return;
    var list = readPriceRows(true);
    if (!list) { e.preventDefault(); pricesMsg('Every item with details or a price needs a name, in Latin letters.', true); return; }
    prices = list;
    savePrices();
    status(prices.length ? 'Price list saved: ' + prices.length + ' item' + (prices.length === 1 ? '' : 's') + ' in the Service list.' : 'Price list cleared.');
  });

  // Export / import: move the price list to another phone or laptop as a small file
  $('export-prices').addEventListener('click', function () {
    var list = readPriceRows(false);
    if (!list.length) { pricesMsg('Nothing to export yet: add some items first.', true); return; }
    var blob = new Blob([JSON.stringify({ type: 'wanisa-price-list', version: 1, items: list }, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = el('a', { href: url, download: 'wanisa-price-list.json' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    pricesMsg('Exported ' + list.length + ' item' + (list.length === 1 ? '' : 's') + '. Open the tool on the other device and use Import.');
  });
  $('import-prices').addEventListener('click', function () { $('import-file').value = ''; $('import-file').click(); });
  $('import-file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    if (f.size > 512 * 1024) { pricesMsg('That file is too big to be a price list.', true); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); } catch (e) { data = null; }
      var incoming = cleanPrices(data);
      if (!incoming.length) { pricesMsg('No price-list items found in that file.', true); return; }
      var have = readPriceRows(false).map(function (p) { return p.name.toLowerCase(); });
      var added = 0;
      incoming.forEach(function (p) {
        if (have.indexOf(p.name.toLowerCase()) !== -1) return; // same name already in the list: keep yours
        p.id = uid(); priceRow(p); have.push(p.name.toLowerCase()); added++;
      });
      var skipped = incoming.length - added;
      pricesMsg('Imported ' + added + ' item' + (added === 1 ? '' : 's') + (skipped ? ' (' + skipped + ' already in your list, skipped)' : '') + '. Press Save to keep them.');
    };
    reader.onerror = function () { pricesMsg('Could not read that file.', true); };
    reader.readAsText(f);
  });

  store.del(KEY_OLD_DRAFT);
  fill();
})();
