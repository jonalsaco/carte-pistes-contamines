/* Carte interactive des pistes — Les Contamines-Montjoie */
(function () {
  'use strict';
  const GEO = window.GEO, NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r) => (r || document).querySelector(s);
  const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TZ = 'Europe/Paris', KEY = 'contamines.v1';

  const LV = { v: 'verte', b: 'bleue', r: 'rouge', n: 'noire' };
  const LVS = { v: 'Vertes', b: 'Bleues', r: 'Rouges', n: 'Noires' };
  const LV_ORDER = { v: 0, b: 1, r: 2, n: 3 };
  const STL = { open: 'Ouverte', forecast: 'Ouverture prévue', closed: 'Fermée', unknown: 'Statut inconnu' };
  const STS = ['open', 'forecast', 'closed'];
  const ST_PLURAL = { open: 'Ouvertes', forecast: 'Prévues', closed: 'Fermées' };
  const ST_COLOR = { open: '#14783a', forecast: '#c27a00', closed: '#6b7685', unknown: '#8a95a3' };
  const ICON = {
    open: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>',
    forecast: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.2 1.4"/></svg>',
    closed: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    unknown: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M8 12v.1"/></svg>'
  };
  const LIFT_IC = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6l18 5"/><path d="M12 8.5V13"/><rect x="8.5" y="13" width="7" height="5" rx="1.2"/></svg>';
  const PIN_IC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';

  /* ---------- données ---------- */
  const ITEMS = GEO.pistes.map(p => Object.assign({ kind: 'piste' }, p)).concat(GEO.lifts.map(l => Object.assign({ kind: 'lift' }, l)));
  const BY = Object.fromEntries(ITEMS.map(i => [i.id, i]));
  ITEMS.forEach(i => { i.key = fold(i.name + ' ' + i.sector + ' ' + (i.type || '') + ' ' + (i.level ? LV[i.level] : '')); });

  const S = {
    status: new Set(STS), levels: new Set(['v', 'b', 'r', 'n']), kinds: new Set(['piste', 'lift']),
    sector: 'all', q: '', pinned: new Set(), sel: null, dim: true, view: 'map',
    data: { pistes: {}, lifts: {}, updated: null }, statusErr: false, weather: null, wplace: null, alertOff: false
  };
  const statusOf = i => (i.kind === 'piste' ? S.data.pistes : S.data.lifts)[i.id] || 'unknown';
  const vis = {};

  function visible(i) {
    if (!S.kinds.has(i.kind)) return false;
    if (S.sector !== 'all' && i.sector !== S.sector) return false;
    const st = statusOf(i);
    if (st === 'unknown' ? S.status.size !== 3 : !S.status.has(st)) return false;
    if (i.kind === 'piste' && !S.levels.has(i.level)) return false;
    if (S.q && !i.key.includes(S.q)) return false;
    return true;
  }

  /* ---------- préférences ---------- */
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ status: [...S.status], levels: [...S.levels], kinds: [...S.kinds], sector: S.sector, pinned: [...S.pinned], dim: S.dim })); } catch (e) { /* stockage indisponible */ }
  }
  function restore() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!j) return;
      const pick = (arr, ok) => Array.isArray(arr) ? arr.filter(x => ok.includes(x)) : [];
      const st = pick(j.status, STS), lv = pick(j.levels, ['v', 'b', 'r', 'n']), kd = pick(j.kinds, ['piste', 'lift']);
      if (st.length) S.status = new Set(st); if (lv.length) S.levels = new Set(lv); if (kd.length) S.kinds = new Set(kd);
      if (j.sector === 'all' || GEO.sectors.includes(j.sector)) S.sector = j.sector;
      S.pinned = new Set(pick(j.pinned, Object.keys(BY))); S.dim = j.dim !== false;
    } catch (e) { /* ignore */ }
  }

  /* ---------- dates ---------- */
  const parts = (d, o) => Object.fromEntries(new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: TZ, hourCycle: 'h23' }, o)).formatToParts(d).map(p => [p.type, p.value]));
  function when(iso) { const p = parts(new Date(iso), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); return p.weekday + ' ' + p.day + ' ' + p.month + ' à ' + p.hour + 'h' + p.minute; }
  function hhmm(iso) { const p = parts(new Date(iso), { hour: '2-digit', minute: '2-digit' }); return p.hour + 'h' + p.minute; }
  function ageText(ms) {
    const m = Math.round(ms / 60000);
    if (m < 2) return 'à l’instant'; if (m < 60) return 'il y a ' + m + ' min';
    const h = Math.round(m / 60); if (h < 36) return 'il y a ' + h + ' h';
    return 'il y a ' + Math.round(h / 24) + ' j';
  }
  function forecastDay(iso) {
    const d = new Date(iso), h = +parts(d, { hour: '2-digit' }).hour;
    const t = h < 12 ? d : new Date(d.getTime() + 864e5);
    const p = parts(t, { weekday: 'long', day: 'numeric', month: 'long' });
    return p.weekday + ' ' + p.day + ' ' + p.month;
  }

  /* ---------- carte : vue, zoom, déplacement ---------- */
  const mapwrap = $('.mapwrap'), mapEl = $('#map'), svg = $('#svg'), app = $('#app');
  const FIT = { x: 20, y: 100, w: 1880, h: 760 };
  const V = { cx: FIT.x + FIT.w / 2, cy: FIT.y + FIT.h / 2, z: 1 };
  let W = 0, H = 0, s0 = 1, world, ov, anim = null, hover = null, ready = false;
  const els = {};
  const scale = () => V.z * s0;
  const lerp = (a, b, t) => a + (b - a) * t;
  const zMax = () => Math.max(7, 2.6 / s0);

  function applyView() {
    if (!world) return;
    const s = scale();
    world.setAttribute('transform', 'translate(' + (W / 2 - V.cx * s) + ' ' + (H / 2 - V.cy * s) + ') scale(' + s + ')');
    positionOverlay();
  }
  function clampView() {
    V.z = Math.min(Math.max(V.z, 0.85), zMax());
    V.cx = Math.min(Math.max(V.cx, 0), GEO.w); V.cy = Math.min(Math.max(V.cy, 0), GEO.h);
  }
  function zoomAt(px, py, factor) {
    const s = scale(), wx = (px - (W / 2 - V.cx * s)) / s, wy = (py - (H / 2 - V.cy * s)) / s;
    V.z *= factor; clampView();
    const s2 = scale(); V.cx = wx - (px - W / 2) / s2; V.cy = wy - (py - H / 2) / s2; clampView(); applyView();
  }
  function animateTo(cx, cy, z, ms) {
    const a = { cx: V.cx, cy: V.cy, z: V.z }, t0 = performance.now(), dur = ms || 380;
    const id = anim = {};
    z = Math.min(Math.max(z, 0.85), zMax());
    (function step(now) {
      if (anim !== id) return;
      let t = Math.min(1, (now - t0) / dur); t = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      V.cx = lerp(a.cx, cx, t); V.cy = lerp(a.cy, cy, t); V.z = Math.exp(lerp(Math.log(a.z), Math.log(z), t));
      applyView(); if (t < 1) requestAnimationFrame(step); else anim = null;
    })(t0);
  }
  function fitAll() { animateTo(FIT.x + FIT.w / 2, FIT.y + FIT.h / 2, 1); }
  function flyTo(bbox) {
    const top = 64, bottom = (parseInt(mapwrap.style.getPropertyValue('--cardh')) || 200) + 20, side = 36;
    const bw = Math.max(bbox[2] - bbox[0], 60), bh = Math.max(bbox[3] - bbox[1], 60);
    const s = Math.min((W - 2 * side) / bw, Math.max(60, H - top - bottom) / bh, s0 * 4.5);
    const z = Math.max(1, s / s0);
    const cx = (bbox[0] + bbox[2]) / 2, cy = (bbox[1] + bbox[3]) / 2;
    const targetY = top + Math.max(60, H - top - bottom) / 2;
    animateTo(cx, cy - (targetY - H / 2) / (z * s0), z);
  }
  function onResize() {
    const r = mapEl.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    W = r.width; H = r.height; s0 = Math.min(W / FIT.w, H / FIT.h);
    if (!ready) {
      ready = true;
      // écran vertical : on cadre le cœur du domaine au lieu de tout faire tenir en largeur
      if (W / H < 0.9) { V.z = Math.max(1, Math.min(W / 700, H / 800) / s0); V.cx = 800; V.cy = 450; }
    }
    applyView();
  }

  /* gestes */
  const ptrs = new Map(); let pan = null, pinch = null;
  svg.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    anim = null; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) pan = { x: e.clientX, y: e.clientY, moved: false, target: e.target };
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: V.z }; if (pan) pan.moved = true;
    }
  });
  svg.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') showTip(e); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (ptrs.size === 2 && pinch) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const r = svg.getBoundingClientRect(), mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      zoomAt(mx, my, (pinch.z * d / pinch.d) / V.z);
      return;
    }
    if (!pan) return;
    if (!pan.moved && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) > 6) { pan.moved = true; svg.classList.add('drag'); hideTip(); try { svg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
    if (pan.moved) { const s = scale(); V.cx -= dx / s; V.cy -= dy / s; clampView(); applyView(); }
    p.x = e.clientX; p.y = e.clientY;
  });
  function endPtr(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) {
      const tap = pan && !pan.moved && e.type === 'pointerup';
      const t = tap ? e.target : null; pan = null; svg.classList.remove('drag');
      if (tap) { const h = t.closest && t.closest('[data-id]'); select(h ? h.dataset.id : null, { fly: false }); }
    } else if (ptrs.size === 1) { const [q] = [...ptrs.values()]; pan = { x: q.x, y: q.y, moved: true, target: null }; }
  }
  svg.addEventListener('pointerup', endPtr); svg.addEventListener('pointercancel', endPtr);
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideTip(); });
  svg.addEventListener('wheel', e => {
    e.preventDefault(); anim = null; const r = svg.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)));
  }, { passive: false });
  svg.addEventListener('dblclick', e => { const r = svg.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 1.8); });
  $('#zin').onclick = () => zoomAt(W / 2, H / 2, 1.5);
  $('#zout').onclick = () => zoomAt(W / 2, H / 2, 1 / 1.5);
  $('#zfit').onclick = fitAll;

  /* info-bulle (souris) */
  const tip = $('#tip');
  function showTip(e) {
    const h = e.target.closest && e.target.closest('[data-id]');
    if (!h) { hideTip(); return; }
    const it = BY[h.dataset.id], st = statusOf(it);
    tip.innerHTML = esc(it.name) + '<small>' + subtitle(it) + ' · ' + STL[st] + '</small>';
    const r = mapwrap.getBoundingClientRect(); tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.hidden = false;
    if (hover !== it.id) { hover = it.id; positionOverlay(); }
  }
  function hideTip() { tip.hidden = true; if (hover) { hover = null; positionOverlay(); } }
  const subtitle = i => i.kind === 'piste' ? 'Piste ' + LV[i.level] + ' · ' + i.sector : i.type + ' · ' + i.sector;

  /* ---------- carte : construction ---------- */
  const pathD = it => it.segs.map(s => 'M' + s.map(p => p[0] + ' ' + p[1]).join('L')).join('');
  function glyph(st) {
    const c = ST_COLOR[st];
    const g = { open: '<path d="M-4 0l2.5 3L4-3.5" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      forecast: '<circle r="4.6" stroke="#fff" stroke-width="1.6" fill="none"/><path d="M0-2.6V0l2 1.3" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
      closed: '<path d="M-3.4-3.4l6.8 6.8M3.4-3.4l-6.8 6.8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
      unknown: '<path d="M-2-2a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M0 4.2v.1" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>' }[st];
    return '<circle r="9" fill="' + c + '" stroke="#fff" stroke-width="2"/>' + g;
  }
  function buildMap() {
    const pistes = ITEMS.filter(i => i.kind === 'piste'), lifts = ITEMS.filter(i => i.kind === 'lift');
    const grp = list => list.map(i => { const d = pathD(i); return '<g data-g="' + i.id + '"><path class="halo" d="' + d + '"/><path class="cs" d="' + d + '"/><path class="ln" d="' + d + '"/></g>'; }).join('');
    const hits = ITEMS.map(i => '<path class="hit" data-id="' + i.id + '" d="' + pathD(i) + '"><title>' + esc(i.name) + '</title></path>').join('');
    svg.innerHTML = '<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fbbd6" stop-opacity="0"/><stop offset="1" stop-color="#9fbbd6"/></linearGradient></defs>' +
      '<g id="world"><rect x="-6000" y="-6000" width="13920" height="6000" fill="#46a0de"/>' +
      '<image href="plan.jpg" x="0" y="0" width="' + GEO.w + '" height="' + GEO.h + '"/>' +
      '<rect x="0" y="' + (GEO.h - 90) + '" width="' + GEO.w + '" height="90" fill="url(#fade)"/><rect x="-6000" y="' + GEO.h + '" width="13920" height="6000" fill="#9fbbd6"/>' +
      '<g id="gP">' + grp(pistes) + '</g><g id="gL">' + grp(lifts) + '</g><g id="gH">' + hits + '</g></g><g id="ov"></g>';
    world = $('#world'); ov = $('#ov');
    ITEMS.forEach(i => {
      const g = svg.querySelector('[data-g="' + i.id + '"]'), hit = svg.querySelector('.hit[data-id="' + i.id + '"]');
      const e = els[i.id] = { g: g, hit: hit, st: null };
      const mk = document.createElementNS(NS, 'g'); mk.setAttribute('class', 'mk'); mk.setAttribute('display', 'none'); ov.appendChild(mk); e.mk = mk;
    });
    // les étiquettes sont ajoutées après les icônes, pour rester au-dessus
    ITEMS.forEach(i => {
      const e = els[i.id];
      const lb = document.createElementNS(NS, 'g'); lb.setAttribute('data-id', i.id); lb.setAttribute('display', 'none');
      lb.innerHTML = '<rect height="20" rx="10"/><text y="14" text-anchor="middle">' + esc(i.name) + '</text>';
      ov.appendChild(lb); e.lb = lb; e.w = 0;
      e.spots = spots(i);
    });
  }

  /* points du tracé où l'étiquette peut se poser, du milieu vers les extrémités */
  function spots(it) {
    const seg = it.segs.slice().sort((a, b) => len(b) - len(a))[0], total = len(seg);
    return [.5, .35, .65, .22, .78, .1, .9].map(f => {
      let d = f * total;
      for (let k = 1; k < seg.length; k++) {
        const a = seg[k - 1], b = seg[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d <= l && l) return [lerp(a[0], b[0], d / l), lerp(a[1], b[1], d / l)];
        d -= l;
      }
      return seg[seg.length - 1];
    });
  }
  function len(seg) { let t = 0; for (let k = 1; k < seg.length; k++) t += Math.hypot(seg[k][0] - seg[k - 1][0], seg[k][1] - seg[k - 1][1]); return t; }

  function placeLabels(s, tx, ty) {
    const taken = [];
    const rank = i => S.sel === i.id ? 0 : hover === i.id ? 1 : foc.has(i.id) ? 2 : i.kind === 'piste' ? 3 : 4;
    ITEMS.slice().sort((a, b) => rank(a) - rank(b) || len(b.segs[0]) - len(a.segs[0])).forEach(i => {
      const e = els[i.id], r = rank(i);
      const wanted = vis[i.id] && (r < 3 || (s >= (r === 3 ? 0.65 : 1.1) && !(S.dim && foc.size && strong)));
      let box = null, px = 0, py = 0;
      if (wanted) {
        if (!e.w) { const t = e.lb.lastChild; e.lb.removeAttribute('display'); e.w = t.getComputedTextLength() + 16; }
        for (const p of e.spots) {
          const x = p[0] * s + tx, y = p[1] * s + ty;
          if (x < 0 || x > W || y < 0 || y > H) continue;
          const b = [x - e.w / 2 - 2, y - 12, x + e.w / 2 + 2, y + 12];
          if (r > 0 && taken.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
          box = b; px = x; py = y; break;
        }
      }
      if (!box) { e.lb.setAttribute('display', 'none'); return; }
      taken.push(box);
      e.lb.firstChild.setAttribute('x', -e.w / 2); e.lb.firstChild.setAttribute('width', e.w);
      e.lb.setAttribute('transform', 'translate(' + px + ' ' + (py - 10) + ')');
      e.lb.setAttribute('class', 'lb ' + (i.level || 'lift') + (S.sel === i.id ? ' sel' : ''));
      e.lb.setAttribute('opacity', r > 2 && S.dim && foc.size ? .6 : 1);
      e.lb.removeAttribute('display');
    });
  }

  function focusSet() {
    const f = new Set(); S.pinned.forEach(id => { if (vis[id]) f.add(id); });
    if (S.sel && vis[S.sel]) f.add(S.sel);
    return f;
  }
  let foc = new Set(), strong = false;
  function paint() {
    ITEMS.forEach(i => { vis[i.id] = visible(i); });
    foc = focusSet();
    const pinnedVisible = [...S.pinned].some(id => vis[id]);
    strong = S.dim && pinnedVisible;
    world.dataset.focus = S.dim && foc.size ? (pinnedVisible ? 'f-strong' : 'f-soft') : '';
    ITEMS.forEach(i => {
      const e = els[i.id], st = statusOf(i);
      e.g.setAttribute('class', 'it ' + i.kind + ' ' + (i.level || '') + ' ' + st + (vis[i.id] ? '' : ' off') + (foc.has(i.id) ? ' focus' : '') + (S.sel === i.id ? ' sel' : ''));
      e.hit.setAttribute('class', 'hit' + (vis[i.id] ? '' : ' off'));
      if (e.st !== st) { e.st = st; e.mk.innerHTML = glyph(st); }
    });
    positionOverlay();
  }
  function positionOverlay() {
    if (!world) return;
    const s = scale(), tx = W / 2 - V.cx * s, ty = H / 2 - V.cy * s, z = V.z;
    const far = s < 0.65 && S.kinds.has('piste');
    world.setAttribute('class', (world.dataset.focus || '') + (far ? ' far' : ''));
    const dimCls = S.dim && foc.size ? (strong ? 'mk d1' : 'mk d2') : 'mk', k = Math.max(0.55, Math.min(1, s / 0.5));
    ITEMS.forEach(i => {
      const e = els[i.id], on = vis[i.id];
      const x = i.anchor[0] * s + tx, y = i.anchor[1] * s + ty;
      const inView = x > -60 && x < W + 60 && y > -40 && y < H + 40;
      const f = foc.has(i.id);
      const showMk = on && inView && (i.kind === 'lift' || s >= 1.1 || f);
      if (showMk) { e.mk.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + (far && !f ? k * 0.7 : k) + ')'); e.mk.setAttribute('class', f ? 'mk' : dimCls); e.mk.removeAttribute('display'); }
      else e.mk.setAttribute('display', 'none');
    });
    placeLabels(s, tx, ty);
  }

  /* ---------- sélection, mise en avant ---------- */
  const isNarrow = () => window.matchMedia('(max-width:959px)').matches;
  function select(id, o) {
    o = o || {};
    S.sel = id && BY[id] ? id : null;
    renderCard(); update(); syncURL();
    if (S.sel && o.fly !== false) { if (o.fromList && isNarrow()) setView('map'); requestAnimationFrame(() => flyTo(BY[S.sel].bbox)); }
  }
  function togglePin(id) { S.pinned.has(id) ? S.pinned.delete(id) : S.pinned.add(id); save(); renderCard(); update(); }

  const card = $('#card');
  function syncURL() {
    const u = new URL(location.href);
    if (S.sel) u.searchParams.set('p', S.sel); else u.searchParams.delete('p');
    try { history.replaceState(null, '', u); } catch (e) { /* ignore */ }
  }
  async function share(btn) {
    const it = BY[S.sel], url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: it.name + ' · Les Contamines', url: url });
      else { await navigator.clipboard.writeText(url); btn.textContent = 'Lien copié'; }
    } catch (e) { if (e.name !== 'AbortError') window.prompt('Copie ce lien :', url); }
  }
  function renderCard() {
    const it = S.sel && BY[S.sel];
    if (!it) { card.hidden = true; mapwrap.classList.remove('has-card'); mapwrap.style.setProperty('--cardh', '0px'); return; }
    const st = statusOf(it), pinned = S.pinned.has(it.id);
    let info = '';
    if (it.kind === 'lift') info = '<span>Horaires ' + esc(it.hours) + '</span>';
    if (st === 'forecast' && S.data.updated) info += '<span>Ouvre le ' + esc(forecastDay(S.data.updated)) + '</span>';
    card.innerHTML = '<button class="x" aria-label="Fermer la fiche">×</button>' +
      '<div class="c-head">' + (it.kind === 'piste' ? '<i class="dot ' + it.level + '">' + it.level.toUpperCase() + '</i>' : '<span class="lift-ic">' + LIFT_IC + '</span>') +
      '<div><h3>' + esc(it.name) + '</h3><p>' + subtitle(it) + '</p></div></div>' +
      '<div class="c-info"><span class="pill ' + st + '">' + ICON[st] + STL[st] + '</span>' + info + '</div>' +
      '<div class="c-act"><button class="btn' + (pinned ? '' : ' primary') + '" data-act="pin" aria-pressed="' + pinned + '">' + PIN_IC + (pinned ? 'Retirer de la mise en avant' : 'Mettre en avant') + '</button>' +
      '<button class="btn" data-act="center" style="flex:0 0 auto">Centrer</button><button class="btn" data-act="share" style="flex:0 0 auto">Partager</button></div>';
    card.hidden = false; mapwrap.classList.add('has-card');
    requestAnimationFrame(() => mapwrap.style.setProperty('--cardh', (card.offsetHeight + 10) + 'px'));
  }
  card.addEventListener('click', e => {
    if (e.target.closest('.x')) return select(null);
    const a = e.target.closest('[data-act]'); if (!a || !S.sel) return;
    if (a.dataset.act === 'pin') togglePin(S.sel); else if (a.dataset.act === 'share') share(a); else flyTo(BY[S.sel].bbox);
  });

  /* ---------- filtres et liste ---------- */
  function toggleSet(set, key, all) {
    if (set.size === all.length) { set.clear(); set.add(key); }
    else if (set.has(key)) { set.delete(key); if (!set.size) all.forEach(k => set.add(k)); }
    else set.add(key);
  }
  const ALL_LV = ['v', 'b', 'r', 'n'], ALL_KD = ['piste', 'lift'];
  function counts() {
    const c = { piste: { open: 0, forecast: 0, closed: 0, unknown: 0 }, lift: { open: 0, forecast: 0, closed: 0, unknown: 0 } };
    const lv = {}; ALL_LV.forEach(k => lv[k] = { open: 0, total: 0 });
    ITEMS.forEach(i => { const st = statusOf(i); c[i.kind][st]++; if (i.kind === 'piste') { lv[i.level].total++; if (st === 'open') lv[i.level].open++; } });
    return { c, lv };
  }
  function renderFilters() {
    const { c, lv } = counts(), eng = S.status.size < 3;
    $('#quick').innerHTML =
      '<button class="chip" data-st="all" aria-pressed="' + !eng + '">Tout</button>' +
      STS.map(s => '<button class="chip" data-st="' + s + '" aria-pressed="' + (eng && S.status.has(s)) + '">' + ICON[s].replace('<svg', '<svg width="15" height="15"') + ST_PLURAL[s] + ' <b>' + c.piste[s] + '</b></button>').join('') +
      '<span class="sep"></span>' +
      '<button class="chip" data-kind="lift" aria-pressed="' + (S.kinds.size < 2 && S.kinds.has('lift')) + '">Remontées</button>';
    if (eng) $('#tiles').setAttribute('data-eng', '1'); else $('#tiles').removeAttribute('data-eng');
    $('#tiles').innerHTML = STS.map(s => '<button class="tile ' + s + '" data-st="' + s + '" aria-pressed="' + (eng && S.status.has(s)) + '"><span class="n">' + c.piste[s] + '</span><span class="l">Pistes ' + ST_PLURAL[s].toLowerCase() + '</span><span class="s">' + c.lift[s] + ' remontée' + (c.lift[s] > 1 ? 's' : '') + '</span></button>').join('');
    $('#tilesNote').textContent = (c.piste.forecast || c.lift.forecast) && S.data.updated ? 'Ouverture prévue pour le ' + forecastDay(S.data.updated) + '.' : '';
    const engL = S.levels.size < 4;
    $('#qlevels').innerHTML = ALL_LV.map(k => '<button class="chip" data-lv="' + k + '" aria-pressed="' + (engL && S.levels.has(k)) + '"><i class="dot ' + k + '">' + k.toUpperCase() + '</i>' + LVS[k].slice(0, -1) + '</button>').join('');
    $('#levels').innerHTML = ALL_LV.map(k => '<button class="chip" data-lv="' + k + '" aria-pressed="' + (engL && S.levels.has(k)) + '" title="pistes ouvertes / total"><i class="dot ' + k + '">' + k.toUpperCase() + '</i>' + LVS[k] + ' <b>' + lv[k].open + '/' + lv[k].total + '</b></button>').join('');
    $('#kinds').innerHTML = '<button class="chip" data-kind="piste" aria-pressed="' + (S.kinds.size < 2 && S.kinds.has('piste')) + '">Pistes</button><button class="chip" data-kind="lift" aria-pressed="' + (S.kinds.size < 2 && S.kinds.has('lift')) + '">Remontées</button>';
    $('#sector').value = S.sector; $('#dim').checked = S.dim;
  }
  function onFilterClick(e) {
    const b = e.target.closest('[data-st],[data-lv],[data-kind]'); if (!b) return;
    if (b.dataset.st === 'all') S.status = new Set(STS);
    else if (b.dataset.st) toggleSet(S.status, b.dataset.st, STS);
    else if (b.dataset.lv) toggleSet(S.levels, b.dataset.lv, ALL_LV);
    else if (b.dataset.kind) toggleSet(S.kinds, b.dataset.kind, ALL_KD);
    save(); update();
  }
  ['#quick', '#qlevels', '#tiles', '#levels', '#kinds'].forEach(s => $(s).addEventListener('click', onFilterClick));
  $('#sector').innerHTML = '<option value="all">Tous les secteurs</option>' + GEO.sectors.map(s => '<option>' + s + '</option>').join('');
  $('#sector').onchange = e => { S.sector = e.target.value; save(); update(); };
  $('#dim').onchange = e => { S.dim = e.target.checked; save(); update(); };
  $('#q').oninput = e => { S.q = fold(e.target.value.trim()); update(); };

  function rowHTML(i) {
    const st = statusOf(i), pinned = S.pinned.has(i.id);
    const lead = i.kind === 'piste' ? '<i class="dot ' + i.level + '">' + i.level.toUpperCase() + '</i>' : '<span class="lift-ic">' + LIFT_IC + '</span>';
    const meta = i.kind === 'piste' ? 'Piste ' + LV[i.level] : i.type + ' · ' + i.hours;
    return '<div class="row' + (S.sel === i.id ? ' sel' : '') + '" role="button" tabindex="0" data-row="' + i.id + '">' + lead +
      '<span><span class="nm">' + esc(i.name) + '</span><br><span class="mt">' + esc(meta) + '</span></span>' +
      '<span class="pill ' + st + '">' + ICON[st] + STL[st].replace('Ouverture prévue', 'Prévue') + '</span>' +
      '<button class="pin" data-pin="' + i.id + '" aria-pressed="' + pinned + '" aria-label="' + (pinned ? 'Retirer de la mise en avant : ' : 'Mettre en avant : ') + esc(i.name) + '">' + PIN_IC + '</button></div>';
  }
  function renderList() {
    const vp = ITEMS.filter(i => i.kind === 'piste' && vis[i.id]).length, vl = ITEMS.filter(i => i.kind === 'lift' && vis[i.id]).length;
    $('#count').textContent = (vp + vl) ? vp + ' piste' + (vp > 1 ? 's' : '') + ' et ' + vl + ' remontée' + (vl > 1 ? 's' : '') + ' affichée' + ((vp + vl) > 1 ? 's' : '') + ' (sur ' + GEO.pistes.length + ' et ' + GEO.lifts.length + ')' : '';
    if (!vp && !vl) { $('#list').innerHTML = '<div class="empty">Aucune piste ni remontée ne correspond à ces filtres.<br><button class="btn" data-reset>Réinitialiser les filtres</button></div>'; return; }
    const out = [];
    GEO.sectors.forEach(sec => {
      const all = ITEMS.filter(i => i.sector === sec), shown = all.filter(i => vis[i.id]); if (!shown.length) return;
      const ps = shown.filter(i => i.kind === 'piste').sort((a, b) => LV_ORDER[a.level] - LV_ORDER[b.level] || a.name.localeCompare(b.name, 'fr'));
      const ls = shown.filter(i => i.kind === 'lift');
      const po = all.filter(i => i.kind === 'piste' && statusOf(i) === 'open').length, pt = all.filter(i => i.kind === 'piste').length;
      out.push('<div class="sec"><h4>' + sec + '<span>' + po + '/' + pt + ' pistes ouvertes</span></h4>' + ps.map(rowHTML).join('') + ls.map(rowHTML).join('') + '</div>');
    });
    $('#list').innerHTML = out.join('');
  }
  const listEl = $('#list');
  listEl.addEventListener('click', e => {
    if (e.target.closest('[data-reset]')) { S.status = new Set(STS); S.levels = new Set(ALL_LV); S.kinds = new Set(ALL_KD); S.sector = 'all'; S.q = ''; $('#q').value = ''; save(); return update(); }
    const pin = e.target.closest('[data-pin]'); if (pin) return togglePin(pin.dataset.pin);
    const row = e.target.closest('[data-row]'); if (row) select(row.dataset.row, { fromList: true });
  });
  listEl.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-row]')) { e.preventDefault(); select(e.target.dataset.row, { fromList: true }); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.sel) select(null); });

  function renderPinbar() {
    const bar = $('#pinbar');
    if (!S.pinned.size) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.innerHTML = '<span class="lbl">En avant</span>' + [...S.pinned].map(id => '<button data-unpin="' + id + '" aria-label="Retirer ' + esc(BY[id].name) + '">' + esc(BY[id].name) + ' <span aria-hidden="true">×</span></button>').join('') + '<button class="clear" data-clear>Tout retirer</button>';
  }
  $('#pinbar').addEventListener('click', e => {
    const u = e.target.closest('[data-unpin]'); if (u) return togglePin(u.dataset.unpin);
    if (e.target.closest('[data-clear]')) { S.pinned.clear(); save(); renderCard(); update(); }
  });

  function update() {
    if (S.sel && !visible(BY[S.sel])) { S.sel = null; renderCard(); syncURL(); }
    paint(); renderFilters(); renderList(); renderPinbar(); renderFresh();
  }

  /* ---------- fraîcheur des statuts ---------- */
  function renderFresh() {
    const led = $('#led'), txt = $('#freshTxt'), al = $('#alert');
    if (!S.data.updated) { led.className = 'led old'; txt.textContent = 'Statuts indisponibles'; al.hidden = S.alertOff; al.innerHTML = '<span>Impossible de charger les statuts. Consulte <a href="https://www.lescontamines.net/ouverture.html" target="_blank" rel="noopener">la page officielle d’ouverture</a>.</span>'; return; }
    const age = Date.now() - new Date(S.data.updated).getTime();
    const cls = age < 45 * 60e3 ? 'ok' : age < 6 * 3600e3 ? 'mid' : 'old';
    led.className = 'led ' + cls;
    const q = parts(new Date(S.data.updated), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    txt.textContent = cls === 'ok' ? 'À jour · ' + hhmm(S.data.updated) : cls === 'mid' ? 'Statuts ' + ageText(age) : 'Statuts · ' + q.day + ' ' + q.month + ' ' + q.hour + 'h' + q.minute;
    $('#fresh').title = 'Statuts relevés le ' + when(S.data.updated) + ' (' + ageText(age) + ')';
    if (cls === 'old' && !S.alertOff) {
      al.hidden = false;
      al.innerHTML = '<span>Statuts relevés le ' + when(S.data.updated) + ' (' + ageText(age) + ') : ils ont peut-être changé. <a href="https://www.lescontamines.net/ouverture.html" target="_blank" rel="noopener">Voir la page officielle</a></span><button aria-label="Masquer ce message">×</button>';
    } else al.hidden = true;
  }
  $('#alert').addEventListener('click', e => { if (e.target.closest('button')) { S.alertOff = true; $('#alert').hidden = true; } });

  /* ---------- météo ---------- */
  const wi = k => {
    const cloud = '<path d="M13 36h22a8 8 0 0 0 1-15.9 11 11 0 0 0-21-1.7A8.6 8.6 0 0 0 13 36z" fill="#dfe7f0" stroke="#8da2b8" stroke-width="1.6" stroke-linejoin="round"/>';
    const sun = (cx, cy, r) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#ffb703"/><g stroke="#ffb703" stroke-width="2.4" stroke-linecap="round">' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => { const t = a * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return '<path d="M' + (cx + c * (r + 3.5)).toFixed(1) + ' ' + (cy + s * (r + 3.5)).toFixed(1) + 'L' + (cx + c * (r + 7)).toFixed(1) + ' ' + (cy + s * (r + 7)).toFixed(1) + '"/>'; }).join('') + '</g>';
    const flake = x => '<g stroke="#5aa2ff" stroke-width="2" stroke-linecap="round"><path d="M' + x + ' 38v7M' + (x - 3) + ' 39.5l6 4M' + (x + 3) + ' 39.5l-6 4"/></g>';
    const body = {
      clear: sun(24, 24, 9),
      partly: sun(18, 17, 6.5) + '<g transform="translate(5 5)">' + cloud + '</g>',
      cloud: cloud,
      fog: cloud + '<path d="M12 41h24M16 45h16" stroke="#8da2b8" stroke-width="2.2" stroke-linecap="round"/>',
      rain: cloud + '<path d="M17 39l-2 6M25 39l-2 6M33 39l-2 6" stroke="#3b82f6" stroke-width="2.4" stroke-linecap="round"/>',
      snow: cloud + flake(16) + flake(25) + flake(34),
      storm: cloud.replace('#dfe7f0', '#b6c2d0') + '<path d="M26 31l-6 9h5l-2 7 8-10h-5z" fill="#ffb703"/>'
    }[k] || cloud;
    return '<svg class="wi" viewBox="0 0 48 48" aria-hidden="true">' + body + '</svg>';
  };
  const T = t => t == null || isNaN(t) ? '–' : (Math.round(t) < 0 ? '−' : '') + Math.abs(Math.round(t)) + '°';
  const N = (n, d) => n == null || isNaN(n) ? '–' : n.toLocaleString('fr-FR', { maximumFractionDigits: d || 0 });
  function desc(code, label) { const w = Weather.wmo(code); return { icon: w[0], text: label || w[1] }; }

  function renderWeather() {
    const w = S.weather, root = $('#weather');
    if (!w || !w.places || !w.places.length) {
      root.innerHTML = '<div class="empty">Météo indisponible pour le moment.<br><a href="https://www.lescontamines.net/meteo.html" target="_blank" rel="noopener">Voir la météo de la station</a></div>'; $('#wchip').hidden = true; return;
    }
    if (!S.wplace || !w.places.some(p => p.id === S.wplace)) S.wplace = (w.places.find(p => p.id === 'signal') || w.places[0]).id;
    const note = w.live ? '<div class="w-note ok">Météo en direct (Open-Meteo), relevée à ' + hhmm(w.updated) + '. Températures ajustées à l’altitude.</div>'
      : '<div class="w-note">Météo en direct indisponible ici : dernières données de la station, ' + when(w.updated) + '. ' + esc(w.source || '') + '.</div>';
    const cards = w.places.slice().sort((a, b) => b.alt - a.alt).map(p => {
      const d = desc(p.now.code, p.now.label), gust = p.now.gust;
      return '<div class="wc">' + wi(d.icon) + '<div class="pl">' + esc(p.name) + '<small>' + N(p.alt) + ' m</small></div><div class="tt">' + T(p.now.t) + '</div><div class="ds">' + esc(d.text) + '</div>' +
        '<div class="ex"><span>Vent <b>' + N(p.now.wind) + ' km/h</b> ' + Weather.compass(p.now.dir) + '</span>' + (gust != null ? '<span>Rafales <b class="' + (gust >= 70 ? 'hot' : '') + '">' + N(gust) + ' km/h</b></span>' : '') + '</div></div>';
    }).join('');
    const fl = w.places.find(p => p.fl != null);
    const place = w.places.find(p => p.id === S.wplace);
    const seg = w.places.length > 1 ? '<div class="seg">' + w.places.slice().sort((a, b) => b.alt - a.alt).map(p => '<button data-wp="' + p.id + '" aria-pressed="' + (p.id === S.wplace) + '">' + esc(p.name) + '</button>').join('') + '</div>' : '';
    const fmtDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t);
    const todayStr = fmtDay(new Date()), tomorrowStr = fmtDay(new Date(Date.now() + 864e5));
    const upcoming = place.days.filter(d => d.date >= todayStr);
    const days = (upcoming.length ? upcoming : place.days).map(d => {
      const dt = new Date(d.date + 'T12:00:00'), p = parts(dt, { weekday: 'short', day: 'numeric', month: 'short' }), x = desc(d.code, d.label);
      const hi = d.tmax != null ? T(d.tmax) : T(d.t), lo = d.tmin != null ? T(d.tmin) : '';
      return '<div class="day"><span class="dn">' + (d.date === todayStr ? 'Auj.' : d.date === tomorrowStr ? 'Dem.' : p.weekday) + '</span><span class="dd">' + p.day + ' ' + p.month + '</span>' + wi(x.icon) +
        '<span class="hi">' + hi + '</span><span class="lo">' + (lo || '&nbsp;') + '</span>' +
        (d.snow != null && d.snow >= 0.5 ? '<span class="sn">' + N(d.snow, 0) + ' cm neige</span>' : '') +
        (d.gust != null ? '<span class="sm">rafales ' + N(d.gust) + '</span>' : '<span class="sm">' + esc(x.text) + '</span>') + '</div>';
    }).join('');
    let snow = '';
    if (w.snow && w.snow.length) {
      snow = '<h3 class="w-h">Neige au sol</h3><table class="snow"><thead><tr><th>Point</th><th>Alt.</th><th>Hauteur</th><th>24 h</th></tr></thead><tbody>' +
        w.snow.map(r => '<tr><td>' + esc(r.name) + '</td><td>' + N(r.alt) + ' m</td><td><b>' + N(r.cm) + '</b> cm<div class="bar"><i style="width:' + Math.min(100, r.cm / 1.3) + '%"></i></div></td><td>' + (r.d24 != null ? '+' + N(r.d24) + ' cm' : '–') + '</td></tr>').join('') +
        '</tbody></table><p class="src">' + esc(w.snowSource || 'Station') + (w.snowUpdated ? ', ' + when(w.snowUpdated) : '') + '. Valeurs saisies par la station : elles peuvent différer des mesures automatiques.</p>';
    }
    root.innerHTML = note + '<div class="w-places">' + cards + '</div>' + (fl ? '<p class="src">Isotherme 0 °C : environ ' + N(Math.round(fl.fl / 50) * 50) + ' m.</p>' : '') +
      '<h3 class="w-h">Prévisions 7 jours ' + seg + '</h3><div class="days">' + days + '</div>' + (w.live ? '' : '<p class="src">Températures indicatives au ' + esc(place.name) + ' (' + N(place.alt) + ' m).</p>') + snow +
      '<h3 class="w-h">À savoir</h3><div class="links"><a href="https://www.lescontamines.net/webcam.html" target="_blank" rel="noopener">Webcams de la station</a>' +
      '<a href="https://www.chamonix.com/bulletin-avalanche/BRA_MONT-BLANC.pdf" target="_blank" rel="noopener">Bulletin avalanche du massif du Mont-Blanc (hors pistes balisées uniquement)</a>' +
      '<a href="https://www.lescontamines.net/meteo.html" target="_blank" rel="noopener">Météo détaillée de la station</a></div>';
    const hi = w.places.reduce((a, b) => b.alt > a.alt ? b : a), lo = w.places.reduce((a, b) => b.alt < a.alt ? b : a), d = desc(hi.now.code, hi.now.label);
    const chip = $('#wchip'); chip.hidden = false;
    chip.innerHTML = wi(d.icon) + '<span>' + T(hi.now.t) + ' · ' + esc(hi.name) + '<small>' + (hi !== lo ? esc(lo.name) + ' ' + T(lo.now.t) + ' · ' : '') + esc(d.text) + (w.live ? '' : ' · relevé ' + (() => { const q = parts(new Date(w.updated), { day: 'numeric', month: 'short' }); return q.day + ' ' + q.month; })()) + '</small></span>';
  }
  $('#weather').addEventListener('click', e => { const b = e.target.closest('[data-wp]'); if (b) { S.wplace = b.dataset.wp; renderWeather(); } });
  $('#wchip').onclick = () => setView('weather');

  /* ---------- navigation ---------- */
  function setView(v) {
    S.view = v; app.dataset.view = v;
    document.querySelectorAll('.bottom button').forEach(b => { if (b.dataset.view === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    document.querySelectorAll('.sidetabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === (v === 'weather' ? 'weather' : 'list'))));
    requestAnimationFrame(() => { onResize(); positionOverlay(); });
  }
  document.querySelectorAll('.bottom button').forEach(b => b.onclick = () => setView(b.dataset.view));
  document.querySelectorAll('.sidetabs button').forEach(b => b.onclick = () => setView(b.dataset.tab));
  $('#legendBtn').onclick = () => { const l = $('#legend'); l.hidden = !l.hidden; $('#legendBtn').setAttribute('aria-expanded', String(!l.hidden)); };

  /* ---------- chargement ---------- */
  async function loadStatus() {
    try {
      const r = await fetch('data/status.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      S.data = { pistes: j.pistes || {}, lifts: j.lifts || {}, updated: j.updated || null }; S.statusErr = false;
    } catch (e) { S.statusErr = true; }
  }
  async function loadWeather() { try { S.weather = await Weather.load(); } catch (e) { S.weather = null; } }
  async function refreshAll(manual) {
    const b = $('#refresh'); if (manual) b.classList.add('spin');
    await Promise.all([loadStatus(), loadWeather()]);
    b.classList.remove('spin'); renderWeather(); renderCard(); update();
  }
  $('#refresh').onclick = () => refreshAll(true);
  setInterval(() => { if (!document.hidden) loadStatus().then(() => { renderCard(); update(); }); }, 5 * 60e3);
  setInterval(() => { if (!document.hidden) loadWeather().then(renderWeather); }, 30 * 60e3);
  setInterval(renderFresh, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAll(false); });

  /* ---------- démarrage ---------- */
  restore();
  buildMap();
  new ResizeObserver(onResize).observe(mapEl);
  onResize();
  update();
  setView('map');
  const wanted = new URLSearchParams(location.search).get('p');
  refreshAll(false).then(() => {
    if (!wanted || !BY[wanted]) return;
    // un lien partagé doit s'ouvrir même si des filtres enregistrés masquent la piste
    if (!visible(BY[wanted])) { S.status = new Set(STS); S.levels = new Set(ALL_LV); S.kinds = new Set(ALL_KD); S.sector = 'all'; update(); }
    select(wanted);
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* hors connexion indisponible */ });
  window.__app = { S, V, select, togglePin };
})();
