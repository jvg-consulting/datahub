/* JVG DataHub – upload page + admin console. Talks to the Apps Script web app in config.js (window.DH_API). */
(function () {
  'use strict';
  var API = window.DH_API || '', app = document.getElementById('app'), store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } }
  };
  var S = { meta: null, files: [], tok: store.get('dhTok'), dash: null, team: 'Contractual', staff: null, qTab: 'file' };
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n0(x) { return Number(x || 0).toLocaleString('en-IN'); }
  function toast(m, ms) { var t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('on'); }, ms || 3500); }
  function modal(html) { $('#mBody').innerHTML = html; $('#modal').hidden = false; }
  $('#mClose').onclick = function () { $('#modal').hidden = true; };
  function api(action, data) {
    if (!API || /PASTE/.test(API)) return Promise.reject(new Error('The DataHub is not connected yet (config.js).'));
    var body = Object.assign({ action: action }, data || {}); if (S.tok && !body.token) body.token = S.tok;
    var ctl = window.AbortController ? new AbortController() : null, tm = ctl && setTimeout(function () { ctl.abort(); }, action === 'subFile' ? 300000 : 90000);
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
      .catch(function (e) { throw new Error(e && e.name === 'AbortError' ? 'The DataHub server did not answer – please try again.' : 'Cannot reach the DataHub server. Check the internet, or the web app access must be "Anyone".'); })
      .then(function (r) { clearTimeout(tm); return r.text(); })
      .then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error(/authori|permission|sign in|accounts\.google/i.test(t) ? 'The DataHub web app needs authorisation – open the Apps Script and deploy again as "Anyone".' : 'Unexpected answer from the DataHub server.'); } })
      .then(function (j) { if (j.auth) { S.tok = null; store.set('dhTok', null); renderLogin(); throw new Error(j.msg); } if (!j.ok) throw new Error(j.msg || 'Something went wrong.'); return j; });
  }
  function device() { return (navigator.userAgent || '').replace(/\s+/g, ' ').slice(0, 110); }

  /* ================================================================ phone + header logic (same rules as the server) */
  function normMob(v) {
    var d = String(v === undefined || v === null ? '' : v).replace(/\.0+$/, '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); else if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1{7,}/.test(d) ? d : '';
  }
  var SYN = [
    ['alt', /^(alt|alternate|alternative|other|second|2nd|secondary)\s*(mobile|phone|number|no|contact|ph)|^(mobile|phone|contact)\s*(no\.?\s*)?(2|ii)$|whats\s*app/],
    ['mobile', /^(mobile|mob|phone|ph|cell|contact|contact\s*no|contact\s*number|mobile\s*no|mobile\s*number|phone\s*no|phone\s*number|number|tel|telephone|mobile\s*\/\s*phone)\b|mobile|phone|contact\s*no/],
    ['email', /e-?\s*mail|mail\s*id/],
    ['name', /^(candidate|student|employee|emp|applicant|worker|trainee|full|person)?\s*name$|^name\s*of|^candidate$|^applicant$|^name\b/],
    ['gender', /gender|^sex$|^m\s*\/\s*f$/],
    ['dob', /dob|date\s*of\s*birth|birth|^age$/],
    ['qual', /qualif|education|edu\b|^degree$|^course$|highest|academic/],
    ['trade', /trade|skill|branch|speciali|stream|discipline|designation|role|position|job\s*title/],
    ['exp', /experience|^exp\b|yoe|years|total\s*exp/],
    ['company', /company|employer|organi[sz]ation|firm|working\s*at/],
    ['native', /native|home\s*town|hometown|permanent|district|village|state|mandal/],
    ['cur', /current\s*loc|location|city|present|address|area|place|residence/]
  ];
  function keyOf(h) { var s = String(h || '').toLowerCase().replace(/[^a-z0-9@\/\s.-]/g, ' ').replace(/\s+/g, ' ').trim(); if (!s) return ''; for (var i = 0; i < SYN.length; i++) if (SYN[i][1].test(s)) return SYN[i][0]; return ''; }
  /** one worksheet (array of arrays) → standard records */
  function sheetToRecords(aoa) {
    aoa = aoa.filter(function (r) { return r && r.some(function (c) { return String(c).trim() !== ''; }); });
    if (!aoa.length) return [];
    var best = -1, bestScore = 0, map = null;
    for (var i = 0; i < Math.min(20, aoa.length); i++) {
      var m = {}, score = 0;
      aoa[i].forEach(function (h, j) { var k = keyOf(h); if (k && m[k] === undefined) { m[k] = j; score++; } });
      if (score > bestScore && (m.mobile !== undefined || m.name !== undefined || score >= 3)) { best = i; bestScore = score; map = m; }
    }
    var head = best >= 0 ? aoa[best].map(function (h) { return String(h).trim(); }) : [], body = aoa.slice(best + 1);
    if (!map || map.mobile === undefined) {                               // no header for the mobile → find the column that holds numbers
      map = map || {}; var w = Math.max.apply(null, body.slice(0, 200).map(function (r) { return r.length; })), bestC = -1, bestN = 0;
      for (var c = 0; c < w; c++) { var hit = body.slice(0, 200).filter(function (r) { return normMob(r[c]); }).length; if (hit > bestN) { bestN = hit; bestC = c; } }
      if (bestC >= 0) map.mobile = bestC;
      if (map.name === undefined) for (var c2 = 0; c2 < w; c2++) { if (c2 === map.mobile) continue; var txt = body.slice(0, 100).filter(function (r) { return /^[A-Za-z][A-Za-z .'-]{2,40}$/.test(String(r[c2] || '').trim()); }).length; if (txt > body.slice(0, 100).length * 0.5) { map.name = c2; break; } }
    }
    var used = {}; Object.keys(map).forEach(function (k) { used[map[k]] = 1; });
    return body.map(function (r) {
      var o = {}; Object.keys(map).forEach(function (k) { o[k] = String(r[map[k]] === undefined ? '' : r[map[k]]).trim(); });
      if (o.mobile && !normMob(o.mobile)) {                               // two numbers in one cell: "98480 12345 / 9000011122"
        var parts = String(o.mobile).split(/[\/,;&]| or /i).map(normMob).filter(String); if (parts.length) { o.mobile = parts[0]; if (parts[1] && !o.alt) o.alt = parts[1]; }
      }
      var extra = []; r.forEach(function (v, j) { if (!used[j] && String(v).trim()) extra.push((head[j] || 'Col ' + (j + 1)) + ': ' + String(v).trim()); });
      if (extra.length) o.notes = extra.join(' · ').slice(0, 500);
      return o;
    }).filter(function (o) { return o.name || o.mobile || o.email; });
  }

  /* ================================================================ PART 1 – upload page */
  var KIND = function (f) {
    var n = f.name.toLowerCase();
    if (/\.(xlsx|xlsm|xls|csv|ods)$/.test(n)) return { k: 'x', t: n.split('.').pop().toUpperCase().slice(0, 4) };
    if (/\.pdf$/.test(n)) return { k: 'p', t: 'PDF' };
    if (/\.(jpe?g|png|webp|heic|tiff?|bmp|gif)$/.test(n)) return { k: 'i', t: 'IMG' };
    if (/\.(docx?|odt|rtf|txt)$/.test(n)) return { k: 'w', t: 'DOC' };
    return null;
  };
  function renderUpload() {
    document.title = 'JVG DataHub – Share data';
    $('#topNav').innerHTML = '<a class="btn sec sm" href="?admin=1" title="Admin console">🔐<span class="il"> Admin login</span></a>';
    var types = (S.meta && S.meta.types) || ['Candidate database', 'Resumes / CVs', 'Other'];
    app.innerHTML =
      '<section class="hero">' +
      '<div><span class="eyebrow"><i></i>Master Data Centre · Live</span>' +
      '<h1>Share data with <span class="grad">JVG</span>.<br>Any format. One standard.</h1>' +
      '<p class="lead">Upload candidate lists, resumes, college or job-fair data in Excel, CSV, PDF, Word or even a photo of a printed list. Our DataHub reads it, standardises it and files it securely in the JVG Master Data Centre.</p>' +
      '<div class="feats">' +
      feat('📊', 'Excel, CSV, PDF, scans', 'Standard or messy – we map the columns') +
      feat('🤖', 'Automatic reading', 'Printed lists and CVs read with OCR') +
      feat('🔒', 'Private & secure', 'Encrypted transfer, restricted access') +
      feat('✉️', 'Instant receipt', 'Reference number + thank-you mail') +
      '</div></div>' +
      '<div class="card glow"><div class="steps"><div class="on" id="st1"></div><div id="st2"></div><div id="st3"></div></div>' +
      '<h2>Submit your data</h2><p class="sub">Takes less than a minute. Fields marked <em style="color:var(--c1);font-style:normal">*</em> are needed.</p>' +
      '<form id="uf" autocomplete="on" novalidate>' +
      '<div class="fg">' +
      fld('name', 'Your name', 'text', true, 'e.g. Ravi Kumar', 'name') + fld('org', 'Organisation', 'text', false, 'Company / college / agency', 'organization') +
      fld('phone', 'Phone', 'tel', true, '10-digit mobile', 'tel') + fld('email', 'E-mail (for your receipt)', 'email', false, 'you@example.com', 'email') +
      '<div class="f"><label>Type of data <em>*</em></label><select id="type" required><option value="">Choose…</option>' + types.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') + '</select></div>' +
      fld('place', 'From which place', 'text', true, 'City / district / state', 'address-level2') +
      '<div class="f full"><label>Note (optional)</label><textarea id="notes" placeholder="Anything we should know – trades, batch, year, job fair name…"></textarea></div>' +
      '</div>' +
      '<input class="hp" id="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<div class="drop" id="drop" tabindex="0"><div class="big">⇪</div><b>Drop files here or tap to choose</b><span>You can add many files at once</span>' +
      '<div class="chips"><span class="chip">XLSX</span><span class="chip">XLS</span><span class="chip">CSV</span><span class="chip">PDF</span><span class="chip">JPG / PNG</span><span class="chip">DOCX</span></div>' +
      '<input type="file" id="fileIn" multiple hidden accept=".xlsx,.xls,.xlsm,.csv,.ods,.pdf,.jpg,.jpeg,.png,.webp,.heic,.tif,.tiff,.bmp,.doc,.docx,.odt,.rtf,.txt"></div>' +
      '<ul class="files" id="files"></ul>' +
      '<label class="consent"><input type="checkbox" id="ok"> I confirm I have the right to share this data with JVG for recruitment purposes.</label>' +
      '<button class="btn wide" id="go" type="submit">Submit securely →</button>' +
      '<p class="note">🔒 Sent over an encrypted connection to the JVG Master Data Centre.</p>' +
      '</form></div></section>';
    var drop = $('#drop'), inp = $('#fileIn');
    drop.onclick = function () { inp.click(); };
    drop.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
    inp.onchange = function () { addFiles(inp.files); inp.value = ''; };
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { addFiles(e.dataTransfer.files); });
    $$('#uf input, #uf select').forEach(function (el) { el.addEventListener('input', function () { el.classList.remove('err'); stepper(); }); });
    $('#uf').onsubmit = function (e) { e.preventDefault(); submit(); };
    try { var last = JSON.parse(store.get('dhMe') || '{}'); ['name', 'org', 'phone', 'email', 'place'].forEach(function (k) { if (last[k]) $('#' + k).value = last[k]; }); } catch (e) { }
    renderFiles(); stepper();
  }
  function feat(ic, b, s) { return '<div class="feat"><div class="ic">' + ic + '</div><div><b>' + b + '</b><span>' + s + '</span></div></div>'; }
  function fld(id, lab, type, req, ph, ac) { return '<div class="f"><label for="' + id + '">' + lab + (req ? ' <em>*</em>' : '') + '</label><input id="' + id + '" type="' + type + '" placeholder="' + esc(ph) + '"' + (ac ? ' autocomplete="' + ac + '"' : '') + (req ? ' required' : '') + '></div>'; }
  function stepper() {
    var a = ['name', 'phone', 'type', 'place'].every(function (k) { var el = $('#' + k); return el && el.value.trim(); });
    $('#st2').classList.toggle('on', a); $('#st3').classList.toggle('on', a && S.files.length > 0);
  }
  function addFiles(list) {
    var max = ((S.meta && S.meta.maxMb) || 15) * 1024 * 1024;
    Array.prototype.forEach.call(list, function (f) {
      var k = KIND(f); if (!k) { toast('“' + f.name + '” is not a supported file type.'); return; }
      if (f.size > max) { toast('“' + f.name + '” is larger than ' + Math.round(max / 1048576) + ' MB.'); return; }
      if (S.files.some(function (x) { return x.f.name === f.name && x.f.size === f.size; })) return;
      var item = { f: f, k: k, rows: null, info: k.k === 'x' ? 'Reading…' : 'Will be read automatically (OCR)', state: '' };
      S.files.push(item);
      if (k.k === 'x') readSheet(item);
    });
    renderFiles(); stepper();
  }
  function readSheet(item) {
    var go = function () {
      if (!window.XLSX) { setTimeout(go, 300); return; }
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var wb = XLSX.read(new Uint8Array(fr.result), { type: 'array', cellDates: false, raw: false }), all = [];
          wb.SheetNames.forEach(function (sn) { all = all.concat(sheetToRecords(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' }))); });
          item.rows = all;
          var ok = all.filter(function (r) { return normMob(r.mobile) || normMob(r.alt); }).length;
          item.info = n0(all.length) + ' rows found · ' + n0(ok) + ' with a proper mobile' + (all.length - ok ? ' · ' + n0(all.length - ok) + ' will be set aside' : '');
          if (!all.length) { item.rows = null; item.info = 'No rows recognised – we will read it on our side'; }
        } catch (e) { item.rows = null; item.info = 'Will be read on our side'; }
        renderFiles();
      };
      fr.readAsArrayBuffer(item.f);
    };
    go();
  }
  function renderFiles() {
    var ul = $('#files'); if (!ul) return;
    ul.innerHTML = S.files.map(function (x, i) {
      return '<li class="file"><div class="fi ' + x.k.k + '">' + x.k.t + '</div><div class="fm"><div class="fn">' + esc(x.f.name) + '</div><div class="fs">' + (x.f.size / 1024 < 1024 ? Math.max(1, Math.round(x.f.size / 1024)) + ' KB' : (x.f.size / 1048576).toFixed(1) + ' MB') + ' · ' + esc(x.info) + '</div>' +
        '<div class="bar"><i style="width:' + (x.pct || 0) + '%"></i></div></div>' + (x.state ? '<span class="pill ' + (x.state === 'done' ? 'g' : x.state === 'err' ? 'r' : 'b') + '">' + (x.state === 'done' ? '✓' : x.state === 'err' ? '!' : '…') + '</span>' : '<button type="button" class="rm" data-i="' + i + '" aria-label="Remove">×</button>') + '</li>';
    }).join('');
    $$('.rm', ul).forEach(function (b) { b.onclick = function () { S.files.splice(Number(b.getAttribute('data-i')), 1); renderFiles(); stepper(); }; });
  }
  function b64(file) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(',')[1] || ''); }; fr.onerror = rej; fr.readAsDataURL(file); }); }
  function submit() {
    var need = ['name', 'phone', 'type', 'place'], bad = need.filter(function (k) { return !$('#' + k).value.trim(); });
    var ph = $('#phone').value.replace(/\D/g, ''); if (ph && ph.length < 10) bad.push('phone');
    var em = $('#email').value.trim(); if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) bad.push('email');
    bad.forEach(function (k) { $('#' + k).classList.add('err'); });
    if (bad.length) { toast('Please check the highlighted fields.'); $('#' + bad[0]).focus(); return; }
    if (!S.files.length) { toast('Please add at least one file.'); return; }
    if (!$('#ok').checked) { toast('Please tick the confirmation box.'); return; }
    var meta = { name: $('#name').value.trim(), org: $('#org').value.trim(), phone: $('#phone').value.trim(), email: em, type: $('#type').value, place: $('#place').value.trim(), notes: $('#notes').value.trim(), device: device() };
    store.set('dhMe', JSON.stringify({ name: meta.name, org: meta.org, phone: meta.phone, email: meta.email, place: meta.place }));
    var btn = $('#go'); btn.disabled = true; btn.textContent = 'Connecting…';
    var sub, total = { read: 0, valid: 0, discarded: 0, dup: 0 }, fails = 0;
    api('subStart', { meta: meta, website: $('#website').value }).then(function (j) {
      sub = j; btn.textContent = 'Uploading…';
      return S.files.reduce(function (p, item) { return p.then(function () { return sendFile(sub, item, total).catch(function (e) { fails++; item.state = 'err'; item.info = e.message; renderFiles(); }); }); }, Promise.resolve());
    }).then(function () {
      return api('subEnd', { id: sub.id, key: sub.key, files: S.files.length });
    }).then(function (j) { renderThanks(meta, j, fails); S.files = []; })
      .catch(function (e) { btn.disabled = false; btn.textContent = 'Submit securely →'; toast(e.message, 6000); });
  }
  function sendFile(sub, item, total) {
    item.state = 'up'; item.pct = 5; renderFiles();
    var add = function (a) { ['read', 'valid', 'discarded', 'dup'].forEach(function (k) { total[k] += a[k] || 0; }); };
    if (item.rows && item.rows.length) {
      var chunks = [], CH = 1500; for (var i = 0; i < item.rows.length; i += CH) chunks.push(item.rows.slice(i, i + CH));
      var smallEnough = item.f.size <= 8 * 1024 * 1024;
      return (smallEnough ? b64(item.f) : Promise.resolve('')).then(function (data) {
        return chunks.reduce(function (p, ch, k) {
          return p.then(function () {
            var q = { id: sub.id, key: sub.key, file: item.f.name, rows: ch }; if (k === 0 && data) { q.b64 = data; q.fileName = item.f.name; q.mime = item.f.type; }
            return api('subRows', q).then(function (j) { add(j.added); item.pct = Math.round((k + 1) / chunks.length * 100); renderFiles(); });
          });
        }, Promise.resolve());
      }).then(function () { item.state = 'done'; item.info = 'Received ✓'; renderFiles(); });
    }
    return b64(item.f).then(function (data) {
      item.pct = 40; item.info = 'Reading the file…'; renderFiles();
      return api('subFile', { id: sub.id, key: sub.key, fileName: item.f.name, mime: item.f.type || 'application/octet-stream', b64: data });
    }).then(function (j) { add(j.added); item.pct = 100; item.state = 'done'; item.info = 'Received ✓' + (j.added.read ? ' · ' + j.added.read + ' records read' : ' · kept for our team'); renderFiles(); });
  }
  function renderThanks(meta, j, fails) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    app.innerHTML = '<section class="thanks"><div class="tick"><svg viewBox="0 0 52 52"><path d="M14 27 l8 8 l16 -18"/></svg></div>' +
      '<span class="eyebrow"><i></i>Submission received</span><h1 style="font-size:clamp(28px,4.4vw,44px)">Thank you, <span class="grad">' + esc(meta.name.split(' ')[0]) + '</span>!</h1>' +
      '<p class="lead" style="margin:0 auto">Your data has reached the JVG Master Data Centre safely. Our team will take it forward.' + (meta.email ? ' A receipt has been sent to <b>' + esc(meta.email) + '</b>.' : '') + '</p>' +
      '<div class="ref">' + esc(j.id) + '</div>' +
      '<div class="kpis" style="text-align:left"><div class="kpi"><small>Records received</small><b>' + n0(j.read) + '</b></div><div class="kpi" style="--k:rgba(34,197,94,.22)"><small>Accepted</small><b>' + n0(j.valid) + '</b><span>new, with a proper mobile</span></div>' +
      '<div class="kpi" style="--k:rgba(139,92,246,.22)"><small>Already with us</small><b>' + n0(j.dup) + '</b></div><div class="kpi" style="--k:rgba(239,68,68,.2)"><small>Set aside</small><b>' + n0(j.discarded) + '</b><span>no / wrong mobile</span></div></div>' +
      (fails ? '<p class="bad" style="margin-top:14px">' + fails + ' file(s) could not be sent – please try them again.</p>' : '') +
      '<p class="muted" style="margin-top:18px">Please keep the reference number for any follow-up.</p>' +
      '<button class="btn" id="more" style="margin-top:8px">Upload more data</button></section>';
    $('#more').onclick = renderUpload;
  }

  /* ================================================================ PART 2 – admin console */
  function renderLogin(step, email) {
    document.title = 'JVG DataHub – Admin';
    $('#topNav').innerHTML = '<a class="btn sec sm" href="./">Upload page</a>';
    app.innerHTML = '<div class="login card glow"><span class="eyebrow"><i></i>Admin console</span><h2 style="margin-top:14px">' + (step === 'code' ? 'Enter your code' : 'Sign in') + '</h2>' +
      '<p class="sub">' + (step === 'code' ? 'We e-mailed a 6-digit code to <b>' + esc(email) + '</b>.' : 'Only JVG DataHub admins can sign in. We will e-mail you a one-time code.') + '</p>' +
      (step === 'code' ? '<div class="f"><label>Code</label><input id="code" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code" style="font-size:22px;letter-spacing:8px;text-align:center"></div>'
        : '<div class="f"><label>Admin e-mail</label><input id="aem" type="email" placeholder="you@company.com" autocomplete="email" value="' + esc(store.get('dhAdm') || '') + '"></div>') +
      '<button class="btn wide" id="lgo">' + (step === 'code' ? 'Sign in →' : 'Send code →') + '</button>' + (step === 'code' ? '<p class="note"><a href="#" id="back">Use another e-mail</a></p>' : '') + '</div>';
    var go = $('#lgo');
    if (step === 'code') {
      $('#code').focus(); $('#back').onclick = function (e) { e.preventDefault(); renderLogin(); };
      go.onclick = function () { go.disabled = true; api('verify', { email: email, code: $('#code').value.trim(), device: device() }).then(function (j) { S.tok = j.token; store.set('dhTok', j.token); renderAdmin(); }).catch(function (e) { go.disabled = false; toast(e.message); }); };
      $('#code').onkeydown = function (e) { if (e.key === 'Enter') go.click(); };
    } else {
      go.onclick = function () { var em = $('#aem').value.trim().toLowerCase(); if (!em) return; store.set('dhAdm', em); go.disabled = true; go.textContent = 'Sending the code…'; api('otp', { email: em }).then(function () { renderLogin('code', em); }).catch(function (e) { go.disabled = false; go.textContent = 'Send code →'; toast(e.message, 8000); }); };
      $('#aem').onkeydown = function (e) { if (e.key === 'Enter') go.click(); };
    }
  }
  var COLORS = { 'Not called yet': '#475569', 'Not responding': '#F59E0B', 'Wrong number': '#EF4444', 'Not interested': '#FB7185', 'Interested': '#38BDF8', 'CV shared': '#818CF8', 'Selected': '#22C55E', 'Rejected': '#A855F7', 'Joined': '#10B981' };
  function score(o) {
    var called = o.n - (o['Not called yet'] || 0); if (called < 5) return { reach: null, pos: null, g: 'N', called: called };
    var reach = (called - (o['Not responding'] || 0) - (o['Wrong number'] || 0)) / called, pos = ((o.Interested || 0) + (o['CV shared'] || 0) + (o.Selected || 0) + (o.Joined || 0) + (o.Rejected || 0)) / called;
    var s = reach * 0.5 + pos * 0.5, g = s >= 0.6 ? 'A' : s >= 0.45 ? 'B' : s >= 0.3 ? 'C' : 'D';
    return { reach: reach, pos: pos, g: g, called: called };
  }
  function pct(x) { return x === null ? '—' : Math.round(x * 100) + '%'; }
  function stack(o) { if (!o.n) return '<div class="stack"></div>'; return '<div class="stack" title="' + Object.keys(COLORS).map(function (k) { return k + ': ' + (o[k] || 0); }).join('\n') + '">' + Object.keys(COLORS).map(function (k) { return o[k] ? '<i style="width:' + (o[k] / o.n * 100) + '%;background:' + COLORS[k] + '"></i>' : ''; }).join('') + '</div>'; }
  function renderAdmin(refresh) {
    document.title = 'JVG DataHub – Admin console';
    $('#topNav').innerHTML = '<button class="btn sec sm" id="rf">↻ Refresh</button><button class="btn sec sm" id="so">Sign out</button>';
    $('#rf').onclick = function () { var b = this; b.disabled = true; b.innerHTML = '⏳ Refreshing…'; S._rf = true; renderAdmin(true); };
    $('#so').onclick = function () { api('logout', { token: S.tok }).catch(function () { }); S.tok = null; store.set('dhTok', null); renderLogin(); };
    if (!S.dash) app.innerHTML = '<div class="loading"><div class="spin"></div></div>';
    Promise.all([api('dash', { refresh: !!refresh }), S.staff ? Promise.resolve({ staff: S.staff }) : api('staff')]).then(function (r) {
      S.dash = r[0]; S.staff = r[1].staff; drawAdmin();
      if (S._rf) { S._rf = false; toast('✔ Updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' – calling sheets checked.'); }
    }).catch(function (e) {
      if (S._rf && S.dash) { S._rf = false; var b = $('#rf'); if (b) { b.disabled = false; b.innerHTML = '↻ Refresh'; } toast('⚠ Refresh failed: ' + e.message); return; } if (S.tok) app.innerHTML = '<div class="card"><h2>Could not load</h2><p class="sub">' + esc(e.message) + '</p><button class="btn" onclick="location.reload()">Try again</button></div>'; });
  }
  function drawAdmin() {
    var d = S.dash, k = d.kpi;
    app.innerHTML =
      '<div class="sech"><div><span class="eyebrow"><i></i>Admin console</span><h1 style="font-size:clamp(26px,3.6vw,38px);margin:12px 0 0">Master <span class="grad">Data Centre</span></h1></div><span class="muted">Signed in as ' + esc(d.me) + '</span></div>' +
      '<div class="kpis sec">' +
      kpi('Total records', k.total, k.todayRecs ? '+' + n0(k.todayRecs) + ' today' : 'all uploads', 'rgba(34,211,238,.2)') +
      kpi('Pending allocation', k.pool, 'ready to call', 'rgba(245,158,11,.25)', 'hl') +
      kpi('Allocated', k.allocated, n0(k.queued) + ' on the way · ' + n0(k.delivered) + ' in sheets', 'rgba(59,130,246,.22)') +
      kpi('Discarded', k.discarded, 'no / wrong mobile', 'rgba(239,68,68,.2)') +
      kpi('Duplicates', k.duplicate, 'already in the centre', 'rgba(139,92,246,.22)') +
      kpi('Submissions', k.subs, k.todaySubs ? n0(k.todaySubs) + ' today' : '', 'rgba(16,185,129,.2)') + '</div>' +
      '<div class="two sec"><div class="card glow" id="alloc"></div><div class="card" id="qAll"></div></div>' +
      '<div class="card sec" id="exec"></div>' +
      '<div class="card sec" id="quality"></div>' +
      '<div class="card sec" id="subs"></div>' +
      '<div class="card sec"><h2>Activity</h2><ul class="log">' + d.logs.map(function (l) { return '<li><small>' + esc(l.at) + '</small><div><b>' + esc(l.what) + '</b> <span class="muted">· ' + esc(l.who) + '</span><br><small>' + esc(l.det) + '</small></div></li>'; }).join('') + '</ul></div>';
    drawAlloc(); drawQAll(); drawExec(); drawQuality(); drawSubs();
  }
  function kpi(t, v, s, c, cls) { return '<div class="kpi ' + (cls || '') + '" style="--k:' + c + '"><small>' + t + '</small><b>' + n0(v) + '</b><span>' + esc(s || '') + '</span></div>'; }
  function drawAlloc() {
    var d = S.dash, el = $('#alloc'), st = S.staff || { Contractual: [], Permanent: [] }, list = st[S.team] || [];
    var typeOpts = Object.keys(d.poolType).sort().map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + ' (' + n0(d.poolType[t]) + ')</option>'; }).join('');
    var pf = (d.files || []).filter(function (f) { return f.pool > 0; });   // only files that still have pending data
    S.fsel = S.fsel || {}; Object.keys(S.fsel).forEach(function (k) { if (!pf.some(function (f) { return f.key === k; })) delete S.fsel[k]; });
    el.innerHTML = '<div class="sech"><h2>Allocate data</h2><div class="seg"><button data-t="Contractual" class="' + (S.team === 'Contractual' ? 'on' : '') + '">Contractual</button><button data-t="Permanent" class="' + (S.team === 'Permanent' ? 'on' : '') + '">Permanent</button></div></div>' +
      '<div class="row"><div class="f"><label>Data type</label><select id="aType"><option value="">All types</option>' + typeOpts + '</select></div>' +
      '<div class="f" style="position:relative"><label>Files with pending data</label><button type="button" class="fpick" id="fBtn"></button>' +
      '<div class="fpanel" id="fPan" hidden><div class="row" style="justify-content:space-between;margin-bottom:6px"><button type="button" class="btn sec sm" id="fAll">✔ Select all files</button><button type="button" class="btn sec sm" id="fNone">Clear</button></div>' +
      (pf.length ? pf.map(function (f) { return '<label class="fopt"><input type="checkbox" data-f="' + esc(f.key) + '"' + (S.fsel && S.fsel[f.key] ? ' checked' : '') + '><span><b>' + esc(f.file) + '</b> <em>(' + n0(f.pool) + ' pending' + (f.pool !== f.total ? ' of ' + n0(f.total) : '') + ')</em><br><small class="muted">' + esc(f.sub + ' · ' + (f.by || '') + ' · ' + (f.at || '') + ' · ' + (f.type || '')) + '</small></span></label>'; }).join('')
        : '<p class="muted">No file has pending data.</p>') + '</div></div></div>' +
      '<div class="row" style="margin-top:14px;align-items:center;justify-content:space-between"><div class="avail" id="avail">0<small>available for this choice</small></div>' +
      '<div class="row"><div class="f" style="min-width:110px"><label>Each person</label><input id="each" type="number" min="0" placeholder="e.g. 50"></div><button class="btn sec sm" id="fill" type="button">Apply to all</button><button class="btn sec sm" id="split" type="button">Split all equally</button></div></div>' +
      (st[S.team === 'Contractual' ? 'csError' : 'pmError'] ? '<p class="bad">' + esc(st[S.team === 'Contractual' ? 'csError' : 'pmError']) + '</p>' : '') +
      '<div class="people">' + (list.length ? list.map(function (p, i) { return '<div class="person"><div><b>' + esc(p.name) + '</b><span>' + esc(p.role) + '</span></div><input type="number" min="0" data-n="' + esc(p.name) + '" placeholder="0"></div>'; }).join('') : '<p class="muted">No ' + S.team.toLowerCase() + ' staff found.</p>') + '</div>' +
      '<div class="row" style="justify-content:space-between;align-items:center;margin-top:12px"><span class="muted" id="tot">Total 0</span><button class="btn" id="doAlloc">Allocate →</button></div>' +
      '<p class="note" style="text-align:left">' + (S.team === 'Contractual' ? 'Goes into each person\'s My Calls (masked mobile, Source “JVG DataHub”) within about 5 minutes.' : 'Written straight into each person\'s tracker (Daily Log); the tracker masks the number.') + ' Oldest data first.</p>';
    $$('.seg button', el).forEach(function (b) { b.onclick = function () { S.team = b.getAttribute('data-t'); drawAlloc(); }; });
    var chosen = function () { return pf.filter(function (f) { return S.fsel[f.key]; }); };
    var fLabel = function () {
      var c = chosen(), tot = pf.reduce(function (s, f) { return s + f.pool; }, 0);
      $('#fBtn').innerHTML = (!c.length || c.length === pf.length ? '📁 All files <em>(' + n0(tot) + ' pending)</em>' : c.length === 1 ? '📄 ' + esc(c[0].file) + ' <em>(' + n0(c[0].pool) + ')</em>' : '📁 ' + c.length + ' files <em>(' + n0(c.reduce(function (s, f) { return s + f.pool; }, 0)) + ' pending)</em>') + ' ▾';
    };
    var avail = function () {
      var t = $('#aType').value, c = chosen(); if (!c.length) c = pf;
      var n = c.reduce(function (s, f) { return s + (t ? f.types[t] || 0 : f.pool); }, 0);
      $('#avail').innerHTML = n0(n) + '<small>available for this choice</small>'; return n;
    };
    fLabel();
    $('#fBtn').onclick = function (e) { e.stopPropagation(); $('#fPan').hidden = !$('#fPan').hidden; };
    $('#fPan').onclick = function (e) { e.stopPropagation(); };
    document.addEventListener('click', function () { var p = $('#fPan'); if (p) p.hidden = true; });
    $$('[data-f]', el).forEach(function (c) { c.onchange = function () { if (c.checked) S.fsel[c.getAttribute('data-f')] = 1; else delete S.fsel[c.getAttribute('data-f')]; fLabel(); avail(); }; });
    $('#fAll').onclick = function () { $$('[data-f]', el).forEach(function (c) { c.checked = true; S.fsel[c.getAttribute('data-f')] = 1; }); fLabel(); avail(); };
    $('#fNone').onclick = function () { $$('[data-f]', el).forEach(function (c) { c.checked = false; }); S.fsel = {}; fLabel(); avail(); };
    var total = function () { var t = $$('[data-n]', el).reduce(function (s, i) { return s + (Number(i.value) || 0); }, 0); $('#tot').textContent = 'Total ' + n0(t); return t; };
    $('#aType').onchange = avail; avail();
    $$('[data-n]', el).forEach(function (i) { i.oninput = total; });
    $('#fill').onclick = function () { var v = Number($('#each').value) || 0; $$('[data-n]', el).forEach(function (i) { i.value = v || ''; }); total(); };
    $('#split').onclick = function () { var a = avail(), ins = $$('[data-n]', el); if (!ins.length || !isFinite(a)) return; var each = Math.floor(a / ins.length), extra = a - each * ins.length; ins.forEach(function (i, j) { i.value = each + (j < extra ? 1 : 0) || ''; }); total(); };
    $('#doAlloc').onclick = function () {
      var alloc = $$('[data-n]', el).map(function (i) { return { name: i.getAttribute('data-n'), n: Number(i.value) || 0 }; }).filter(function (x) { return x.n > 0; });
      var t = total(); if (!t) { toast('Enter how many records each person gets.'); return; }
      if (t > avail()) { toast('Only ' + n0(avail()) + ' available for this choice.'); return; }
      var btn = this; btn.disabled = true; btn.textContent = 'Allocating…';
      api('allocate', { team: S.team, alloc: alloc, type: $('#aType').value, files: chosen().map(function (f) { return f.key; }) }).then(function (j) {
        var errs = j.result.filter(function (x) { return x.error; });
        modal('<h2>✔ Allocated</h2><p class="sub">' + esc(j.note) + '</p><table class="tbl"><tr><th>Person</th><th class="n">Records</th><th></th></tr>' + j.result.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td class="n">' + n0(x.n) + '</td><td>' + (x.error ? '<span class="bad">' + esc(x.error) + '</span>' : '<span class="pill g">done</span>') + '</td></tr>'; }).join('') + '</table>' + (errs.length ? '<p class="bad">The failed ones went back to the pool.</p>' : ''));
        renderAdmin();
      }).catch(function (e) { btn.disabled = false; btn.textContent = 'Allocate →'; toast(e.message, 6000); });
    };
  }
  function drawQAll() {
    var q = S.dash.quality.all, s = score(q);
    $('#qAll').innerHTML = '<h2>Calling outcome – all allocated data</h2><p class="sub">Updates every hour from the calling sheets (↻ Refresh pulls it now).</p>' +
      '<div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="kpi"><small>Allocated</small><b>' + n0(q.n) + '</b></div><div class="kpi"><small>Reachable</small><b>' + pct(s.reach) + '</b><span>of called</span></div><div class="kpi"><small>Positive</small><b>' + pct(s.pos) + '</b><span>interested or better</span></div></div>' +
      '<div style="margin-top:14px">' + stack(q) + '</div><div class="legend">' + Object.keys(COLORS).map(function (k) { return '<span style="--c:' + COLORS[k] + '">' + k + ' <b style="color:#fff">' + n0(q[k] || 0) + '</b></span>'; }).join('') + '</div>';
  }
  /* ---- executives: what each person was given and what came of it (quality + outcome of the allocated data) */
  function drawExec() {
    var Q = S.dash.quality, ppl = {}; (S.dash.people || []).forEach(function (p) { ppl[p.name] = p; });
    var rows = (Q.person || []).filter(function (o) { return o.key; });
    var max = rows.reduce(function (m, o) { return Math.max(m, o.n); }, 1);
    $('#exec').innerHTML = '<div class="sech"><div><h2>Executives – data given and outcome</h2><p class="sub" style="margin:0">Per person: records allocated, how many reached their sheet, how many they have called and the result. Tap a name for the file-wise split.</p></div></div>' +
      (rows.length ? '<div class="scroll"><table class="tbl"><tr><th>Executive</th><th>Grade</th><th class="n">Allocated</th><th class="n">In sheet</th><th class="n">Called</th><th style="min-width:180px">Progress</th><th class="n">Not called</th><th class="n">Reachable</th><th class="n">Positive</th><th class="n">Interested</th><th class="n">CV shared</th><th class="n">Selected</th><th class="n">Joined</th><th>Last given</th></tr>' +
        rows.map(function (o) {
          var s = score(o), p = ppl[o.key] || {};
          return '<tr class="xrow" data-x="' + esc(o.key) + '" style="cursor:pointer"><td><b>' + esc(o.key) + '</b><br><small class="muted">' + esc((p.team || '') + (p.files ? ' · ' + p.files + ' file' + (p.files > 1 ? 's' : '') : '')) + '</small></td>' +
            '<td><span class="grade ' + s.g + '">' + (s.g === 'N' ? '–' : s.g) + '</span></td><td class="n">' + n0(o.n) + '</td><td class="n">' + n0(p.delivered || 0) + (p.queued ? '<br><small class="muted">' + n0(p.queued) + ' on the way</small>' : '') + '</td>' +
            '<td class="n">' + n0(s.called) + '</td><td><div style="width:' + Math.max(8, o.n / max * 100) + '%">' + stack(o) + '</div></td><td class="n">' + n0(o['Not called yet'] || 0) + '</td>' +
            '<td class="n">' + pct(s.reach) + '</td><td class="n">' + pct(s.pos) + '</td><td class="n">' + n0(o['Interested'] || 0) + '</td><td class="n">' + n0(o['CV shared'] || 0) + '</td><td class="n">' + n0(o['Selected'] || 0) + '</td><td class="n">' + n0(o['Joined'] || 0) + '</td><td><small>' + esc(p.last || '') + '</small></td></tr>' +
            '<tr class="xsub" data-xs="' + esc(o.key) + '" hidden><td colspan="14">' + xsplit(o.key) + '</td></tr>';
        }).join('') + '</table></div><div class="legend">' + Object.keys(COLORS).map(function (k) { return '<span style="--c:' + COLORS[k] + '">' + k + '</span>'; }).join('') + '</div>'
        : '<p class="muted">Nothing allocated yet.</p>');
    $$('.xrow', $('#exec')).forEach(function (tr) { tr.onclick = function () { var k = tr.getAttribute('data-x'); $$('[data-xs]', $('#exec')).forEach(function (x) { if (x.getAttribute('data-xs') === k) x.hidden = !x.hidden; }); }; });
  }
  function xsplit(name) {
    var list = (S.dash.quality.pf || []).filter(function (o) { return String(o.key).indexOf(name + '  ▸  ') === 0; });
    if (!list.length) return '<span class="muted">No file split.</span>';
    return '<table class="tbl" style="margin:4px 0 8px"><tr><th>File</th><th class="n">Given</th><th class="n">Called</th><th style="min-width:160px">Outcome</th><th class="n">Reachable</th><th class="n">Positive</th><th class="n">CV shared</th><th class="n">Selected</th><th class="n">Joined</th></tr>' +
      list.map(function (o) { var s = score(o); return '<tr><td>' + esc(String(o.key).split('  ▸  ')[1]) + '</td><td class="n">' + n0(o.n) + '</td><td class="n">' + n0(s.called) + '</td><td>' + stack(o) + '</td><td class="n">' + pct(s.reach) + '</td><td class="n">' + pct(s.pos) + '</td><td class="n">' + n0(o['CV shared'] || 0) + '</td><td class="n">' + n0(o['Selected'] || 0) + '</td><td class="n">' + n0(o['Joined'] || 0) + '</td></tr>'; }).join('') + '</table>';
  }
  function drawQuality() {
    var Q = S.dash.quality, tabs = [['file', 'By file'], ['sub', 'By submission'], ['org', 'By source / organisation'], ['type', 'By data type'], ['person', 'By caller'], ['pf', 'Caller × file'], ['team', 'By team']], subs = {};
    S.dash.subs.forEach(function (s) { subs[s.id] = s; });
    var rows = Q[S.qTab] || [];
    $('#quality').innerHTML = '<div class="sech"><div><h2>Data quality</h2><p class="sub" style="margin:0">How good is each source? Grade A–D from reachability and positive response (needs 5+ calls).</p></div><div class="seg">' + tabs.map(function (t) { return '<button data-q="' + t[0] + '" class="' + (S.qTab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="scroll"><table class="tbl"><tr><th>' + esc(tabs.filter(function (t) { return t[0] === S.qTab; })[0][1].replace('By ', '')) + '</th><th>Grade</th><th class="n">Allocated</th><th class="n">Called</th><th class="n">Reachable</th><th class="n">Positive</th><th class="n">CV shared</th><th class="n">Selected</th><th class="n">Joined</th><th class="n">Rejected</th><th class="n">Not resp.</th><th class="n">Wrong no.</th><th class="n">Not int.</th><th>Mix</th></tr>' +
      (rows.length ? rows.map(function (o) {
        var s = score(o), lab = S.qTab === 'sub' && subs[o.key] ? '<b>' + esc(o.key) + '</b><br><small class="muted">' + esc((subs[o.key].org || subs[o.key].name) + ' · ' + subs[o.key].type) + '</small>' : esc(o.key || '—');
        return '<tr><td>' + lab + '</td><td><span class="grade ' + s.g + '">' + (s.g === 'N' ? '–' : s.g) + '</span></td><td class="n">' + n0(o.n) + '</td><td class="n">' + n0(s.called) + '</td><td class="n">' + pct(s.reach) + '</td><td class="n">' + pct(s.pos) + '</td><td class="n">' + n0(o['CV shared']) + '</td><td class="n">' + n0(o.Selected) + '</td><td class="n">' + n0(o.Joined) + '</td><td class="n">' + n0(o.Rejected) + '</td><td class="n">' + n0(o['Not responding']) + '</td><td class="n">' + n0(o['Wrong number']) + '</td><td class="n">' + n0(o['Not interested']) + '</td><td>' + stack(o) + '</td></tr>';
      }).join('') : '<tr><td colspan="14" class="muted">Nothing allocated yet.</td></tr>') + '</table></div>';
    $$('[data-q]', $('#quality')).forEach(function (b) { b.onclick = function () { S.qTab = b.getAttribute('data-q'); drawQuality(); }; });
  }
  function drawSubs() {
    var d = S.dash;
    $('#subs').innerHTML = '<div class="sech"><div><h2>Submission log</h2><p class="sub" style="margin:0">Every upload, newest first. Standard sheet + original files are in Drive ▸ JVG DataHub – Master Data Centre.</p></div><input id="sq" placeholder="Search name, org, phone, type…" style="max-width:280px"></div>' +
      '<div class="scroll"><table class="tbl" id="subT"><tr><th>When</th><th>Reference</th><th>Uploaded by</th><th>Contact</th><th>Type · place</th><th class="n">Records</th><th class="n">Accepted</th><th class="n">Discarded</th><th class="n">Dup.</th><th class="n">In pool</th><th>Files</th><th></th></tr>' +
      d.subs.map(function (s) {
        return '<tr data-s="' + esc([s.name, s.org, s.phone, s.email, s.type, s.place, s.id].join(' ').toLowerCase()) + '"><td>' + esc(s.at) + '</td><td><b>' + esc(s.id) + '</b><br>' + (s.status === 'Received' ? '<span class="pill g">Received</span>' : '<span class="pill a">' + esc(s.status) + '</span>') + '</td>' +
          '<td><b>' + esc(s.name) + '</b><br><small class="muted">' + esc(s.org || '—') + '</small></td><td>' + esc(s.phone) + '<br><small class="muted">' + esc(s.email || 'no e-mail') + (s.mail && /Sent/.test(s.mail) ? ' · ✉ thanked' : '') + '</small></td>' +
          '<td>' + esc(s.type) + '<br><small class="muted">' + esc(s.place || '') + '</small></td><td class="n">' + n0(s.read) + '</td><td class="n ok">' + n0(s.valid) + '</td><td class="n bad">' + n0(s.bad) + '</td><td class="n">' + n0(s.dup) + '</td><td class="n">' + (s.pool ? '<span class="pill a">' + n0(s.pool) + '</span>' : '0') + '</td>' +
          '<td>' + (s.sheet ? '<a href="' + esc(s.sheet) + '" target="_blank" rel="noopener">Sheet</a> · ' : '') + (s.folder ? '<a href="' + esc(s.folder) + '" target="_blank" rel="noopener">Files</a>' : '') + '</td><td><button class="btn sec sm" data-v="' + esc(s.id) + '">View</button></td></tr>';
      }).join('') + '</table></div>';
    $('#sq').oninput = function () { var q = this.value.toLowerCase().trim(); $$('#subT tr[data-s]').forEach(function (tr) { tr.hidden = q && tr.getAttribute('data-s').indexOf(q) < 0; }); };
    $$('[data-v]', $('#subs')).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-v'); modal('<div class="loading" style="min-height:200px"><div class="spin"></div></div>');
        api('subRecords', { id: id }).then(function (j) {
          modal('<h2>' + esc(id) + '</h2><p class="sub">First ' + j.rows.length + ' records (mobiles partly hidden).</p><div class="scroll"><table class="tbl"><tr><th>ID</th><th>Name</th><th>Mobile</th><th>E-mail</th><th>Qualification</th><th>Experience</th><th>Location</th><th>Status</th><th>Reason / with</th><th>Outcome</th></tr>' +
            j.rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td>' + (i === 7 ? '<span class="pill ' + ({ Pool: 'a', Allocated: 'b', Discarded: 'r', Duplicate: 'r' }[c] || '') + '">' + esc(c) + '</span>' : esc(c)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>');
        }).catch(function (e) { modal('<p class="bad">' + esc(e.message) + '</p>'); });
      };
    });
  }

  /* ================================================================ install as an app (icon on the phone / desktop)
     As soon as the link opens, a box asks "Install the app?". Browsers only allow their own install window after a tap,
     and Chrome / Edge get it ready a few seconds after the page is opened – the box waits for it, then installs in one tap. */
  function initInstall(admin) {
    if (admin) { var ml = document.querySelector('link[rel="manifest"]'); if (ml) ml.href = 'manifest-admin.webmanifest'; }
    var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    if (standalone) { store.set('dhInstalled', '1'); return; }   // opened as the installed app – remember it for the browser tab
    var ua = navigator.userAgent || '', ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document),
      inApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|wv\)|GSA\//i.test(ua), android = /Android/i.test(ua), deferred = null, installed = false, waiting = false, open = false, waitT = null;
    var label = admin ? 'JVG DataHub Admin' : 'JVG DataHub', where = android || ios ? 'home screen' : 'computer';
    var snoozed = function () { return Number(store.get('dhNoInst') || 0) > Date.now(); };
    if (store.get('dhInstalled') === '1') installed = true;
    if (window.__bip) { deferred = window.__bip; window.__bip = null; installed = false; store.set('dhInstalled', ''); }   // caught by index.html before this script ran
    try { if (navigator.getInstalledRelatedApps) navigator.getInstalledRelatedApps().then(function (l) { if (l && l.length) { installed = true; store.set('dhInstalled', '1'); } }).catch(function () { }); } catch (e) { }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferred = e; installed = false; store.set('dhInstalled', '');   // Chrome offers install → it is not installed
      if (waiting) ready(); else if (!open && !snoozed()) ask();   // returning visit: ask at once
    });
    window.addEventListener('appinstalled', function () { deferred = null; installed = true; store.set('dhInstalled', '1'); close(); toast('✔ ' + label + ' is installed – find the icon on your ' + where + '.'); });
    var chip = document.createElement('button'); chip.className = 'btn sec sm'; chip.id = 'instChip'; chip.innerHTML = '📲<span class="il"> Install app</span>'; chip.title = 'Install the app'; chip.onclick = function () { ask(true); };
    var nav = $('#topNav'); new MutationObserver(function () { if (!$('#instChip')) nav.insertBefore(chip, nav.firstChild); }).observe(nav, { childList: true });
    nav.insertBefore(chip, nav.firstChild);
    var old = $('#instBar'); if (old) old.remove();
    function close() { open = false; waiting = false; clearTimeout(waitT); if ($('#modal') && $('#iBox')) $('#modal').hidden = true; }
    function ask(force) {
      if (installed && !deferred) { already(); return; }
      open = true;
      modal('<div id="iBox"><div style="display:flex;gap:14px;align-items:center"><img src="icon-192.png?v=7" style="width:64px;height:64px;border-radius:16px"><div><h2 style="margin:0">Install the ' + label + ' app?</h2><p class="sub" style="margin:2px 0 0">Get the app icon on your ' + where + ' – it opens in one tap, like a normal app.</p></div></div>' +
        '<div id="iMsg" class="sub" style="margin:14px 0 0;min-height:20px"></div>' +
        '<div style="display:flex;gap:10px;margin-top:14px"><button class="btn wide" id="iYes">📲 Yes, install</button><button class="btn sec" id="iNo" style="white-space:nowrap">Not now</button></div></div>');
      $('#iYes').onclick = go;
      $('#iNo').onclick = function () { store.set('dhNoInst', String(Date.now() + 86400000)); close(); };
      $('#mClose').onclick = function () { $('#modal').hidden = true; open = false; waiting = false; };
    }
    function go() {
      if (deferred) {
        var d = deferred; deferred = null; d.prompt();
        d.userChoice.then(function (c) { if (c.outcome === 'accepted') close(); else { $('#iMsg').textContent = 'Not installed. You can install it any time with 📲 Install app at the top.'; } });
        return;
      }
      if (installed) { already(); return; }
      if (inApp || ios) { manual(); return; }
      // Chrome / Edge: the browser is still getting the app ready – wait for it (usually a few seconds)
      waiting = true; var b = $('#iYes'); b.disabled = true; b.innerHTML = '⏳ Getting the app ready…';
      $('#iMsg').innerHTML = 'One moment…';
      check().then(function (miss) {
        if (!waiting) return;
        if (miss.length) { waiting = false; b.disabled = false; b.innerHTML = 'OK'; b.onclick = close;
          $('#iMsg').innerHTML = '⚠ The app cannot be installed yet – these files are missing on the website: <b>' + miss.map(esc).join(', ') + '</b>. Upload them to the DataHub GitHub page and try again.'; return; }
        waitT = setTimeout(function () { if (waiting) manual(true); }, 6000);   // waiting stays on: the box flips to Install now if the browser gets ready   // don't keep people waiting – show the browser's own way after 6 s
      });
    }
    function ready() {
      waiting = false; clearTimeout(waitT); var b = $('#iYes'); if (!b) return;
      b.disabled = false; b.innerHTML = '✅ Install now'; b.style.animation = 'pulse 1s 3'; b.onclick = go;
      $('#iMsg').innerHTML = '<b>Ready.</b> Click <b>Install now</b>, then <b>Install</b> in the browser\'s window.';
    }
    function already() {
      open = true;
      modal('<div id="iBox"><div style="display:flex;gap:14px;align-items:center"><img src="icon-192.png?v=7" style="width:64px;height:64px;border-radius:16px"><div><h2 style="margin:0">' + label + ' is already installed</h2><p class="sub" style="margin:2px 0 0">on this ' + (android || ios ? 'phone' : 'computer') + '</p></div></div>' +
        '<ol style="line-height:1.9;padding-left:22px;margin:16px 0 6px"><li>Open it from the <b>' + label + '</b> icon on your ' + (android || ios ? 'home screen' : 'desktop / Start menu') + '.</li>' +
        (android || ios ? '' : '<li>Or click the <b>Open in app</b> icon at the right end of the address bar.</li>') +
        '<li>To install it again: uninstall it first' + (android || ios ? ' (long-press the icon → Uninstall)' : ' (open the app → <b>⋮</b> → Uninstall)') + ', then reload this page.</li></ol><button class="btn wide" id="iOk">OK</button></div>');
      $('#iOk').onclick = close;
    }
    function check() {   // are the manifest and the icons really on the website?
      var miss = [], v = '?t=' + Date.now(), mf = (document.querySelector('link[rel="manifest"]') || {}).href || 'manifest.webmanifest';
      return fetch(mf + v, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (m) {
        return Promise.all((m.icons || []).map(function (i) { var f = String(i.src).split('?')[0]; return fetch(f + v, { cache: 'no-store' }).then(function (r) { if (!r.ok) miss.push(f); }).catch(function () { miss.push(f); }); }));
      }).then(function () { return miss; }).catch(function () { return [mf.split('/').pop().split('?')[0]]; });
    }
    function manual(slow) {
      var steps;
      if (inApp) steps = ['Tap the <b>⋮</b> or <b>…</b> menu at the top right.', 'Choose <b>Open in Chrome</b> (Android) or <b>Open in Safari</b> (iPhone).', 'The install box comes up there.'];
      else if (ios) steps = ['Tap the <b>Share</b> button <b>⬆︎</b> at the bottom of Safari.', 'Scroll and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b> – the ' + label + ' icon appears on your home screen.'];
      else if (android) steps = ['Tap the <b>⋮</b> menu at the top right of Chrome.', 'Tap <b>Install app</b> or <b>Add to Home screen</b>.', 'Tap <b>Install</b>.'];
      else steps = ['Click the <b>install icon ⊕</b> at the right end of the address bar,', 'or open the <b>⋮</b> menu → <b>Cast, save and share</b> → <b>Install page as app</b>.', 'Click <b>Install</b>.'];
      $('#iMsg').innerHTML = (slow ? 'Your browser has not switched on the one-tap install yet' + (android || ios ? '' : ' (if the app is already installed it never will – look for the <b>Open in app</b> icon at the right end of the address bar)') + '. Install it like this:' : 'On this phone the app is added like this:') +
        '<ol style="line-height:1.9;padding-left:22px;margin:8px 0 0">' + steps.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' + (slow ? '<div style="margin-top:6px">This box switches to <b>✅ Install now</b> by itself if the browser gets ready later.</div>' : '');
      var b = $('#iYes'); b.disabled = false; b.innerHTML = 'OK'; b.onclick = close;
    }
    // Ask on opening only when an install is really possible: Chrome/Edge said "ready" (or iPhone / WhatsApp, which need the steps).
    // When the app is already installed Chrome never says ready – then nothing pops up (the address bar shows "Open in app").
    if (!snoozed()) {
      if (deferred) setTimeout(function () { if (!open) ask(); }, 600);
      else if ((ios || inApp) && !installed) setTimeout(function () { if (!open) ask(); }, 900);
    }
  }

  /* ================================================================ start */
  var isAdmin = /[?&]admin\b/.test(location.search) || location.hash === '#admin';
  if (isAdmin) { $('#admLink').hidden = true; if (S.tok) renderAdmin(); else renderLogin(); }
  else {
    renderUpload();
    api('meta').then(function (m) { S.meta = m; if (m.company) $('#footCo').textContent = m.company; var keep = {}; ['name', 'org', 'phone', 'email', 'place', 'notes', 'type'].forEach(function (k) { var el = $('#' + k); if (el) keep[k] = el.value; }); renderUpload(); Object.keys(keep).forEach(function (k) { if (keep[k]) $('#' + k).value = keep[k]; }); stepper(); }).catch(function () { });
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });
  initInstall(isAdmin);
  window.__dh = { sheetToRecords: sheetToRecords, normMob: normMob };
})();
