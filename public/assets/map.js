// Lightweight TopoJSON map: no map service, no library. Counties load first (~87 KB);
// constituencies load on first county selection; wards load per county.
import { withTimeout } from './timeout.js';
const NS = 'http://www.w3.org/2000/svg';
const S = 100; // degrees -> SVG units

function decodeTopo(topo) {
  const tr = topo.transform;
  const arcs = topo.arcs.map(arc => {
    let x = 0, y = 0;
    return arc.map(p => {
      if (!tr) return p;
      x += p[0]; y += p[1];
      return [x * tr.scale[0] + tr.translate[0], y * tr.scale[1] + tr.translate[1]];
    });
  });
  const ring = ids => {
    const pts = [];
    ids.forEach((id, i) => {
      const a = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
      pts.push(...(i ? a.slice(1) : a));
    });
    return pts;
  };
  const obj = Object.values(topo.objects)[0];
  return obj.geometries.filter(g => g.arcs).map(g => {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, d = '';
    let bestArea = -1, cx = 0, cy = 0;
    for (const poly of polys) {
      poly.forEach((r, ri) => {
        const pts = ring(r);
        let area = 0, sx = 0, sy = 0;
        pts.forEach(([lon, lat], i) => {
          const x = lon * S, y = -lat * S;
          if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
          d += (i ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2);
          if (ri === 0) { const [lon2, lat2] = pts[(i + 1) % pts.length]; const a = lon * (-lat2) - lon2 * (-lat); area += a; sx += (lon + lon2) * a; sy += (-lat - lat2) * a; }
        });
        d += 'Z';
        if (ri === 0 && Math.abs(area) > bestArea && area !== 0) { bestArea = Math.abs(area); cx = sx / (3 * area) * S; cy = sy / (3 * area) * S; }
      });
    }
    const p = g.properties || {};
    return { code: String(p.code), name: p.name, county: p.county_code, constituency: p.constituency_code, d, bbox: [minX, minY, maxX, maxY], c: [cx, cy] };
  });
}

const files = new Map();
async function load(url) {
  if (!files.has(url)) files.set(url, withTimeout(fetch(url).then(r => { if (!r.ok) throw new Error('map'); return r.json(); }).then(decodeTopo), 15000).catch(e => { files.delete(url); throw e; }));
  return files.get(url);
}
export const loadCounties = () => load('/data/counties.topojson');
export const loadConstituencies = () => load('/data/constituencies.topojson');
export const loadWards = county => load(`/data/wards/${county}.topojson`);

const union = list => list.reduce((b, f) => [Math.min(b[0], f.bbox[0]), Math.min(b[1], f.bbox[1]), Math.max(b[2], f.bbox[2]), Math.max(b[3], f.bbox[3])], [Infinity, Infinity, -Infinity, -Infinity]);

export class KenyaMap {
  constructor(svg, { onPick, onHover, names }) {
    this.svg = svg; this.onPick = onPick; this.onHover = onHover; this.names = names || (f => f.name);
    this.gCtx = document.createElementNS(NS, 'g');
    this.gMain = document.createElementNS(NS, 'g');
    this.gLab = document.createElementNS(NS, 'g');
    svg.append(this.gCtx, this.gMain, this.gLab);
    this.box = null; this.home = null;
    this.initPanZoom();
  }
  setBox(b) { this.box = b; this.svg.setAttribute('viewBox', b.map(n => n.toFixed(2)).join(' ')); }
  fit(bbox, pad = .08) {
    const w = bbox[2] - bbox[0], h = bbox[3] - bbox[1];
    const rect = this.svg.getBoundingClientRect(); const ar = (rect.width || 600) / (rect.height || 500);
    let W = w * (1 + pad * 2), H = h * (1 + pad * 2);
    if (W / H > ar) H = W / ar; else W = H * ar;
    const cx = (bbox[0] + bbox[2]) / 2, cy = (bbox[1] + bbox[3]) / 2;
    this.setBox([cx - W / 2, cy - H / 2, W, H]);
  }
  zoom(f) {
    if (!this.box) return; const [x, y, w, h] = this.box; const nw = w * f, nh = h * f;
    if (nw < 2 || nw > 3000) return;
    this.setBox([x + (w - nw) / 2, y + (h - nh) / 2, nw, nh]);
  }
  reset() { if (this.home) this.fit(this.home); }
  path(f, cls, label) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', f.d); p.setAttribute('class', cls); p.setAttribute('fill-rule', 'evenodd');
    if (label) {
      p.setAttribute('tabindex', '0'); p.setAttribute('role', 'button'); p.setAttribute('aria-label', label);
      const tt = document.createElementNS(NS, 'title'); tt.textContent = label; p.append(tt);
    }
    return p;
  }
  // main: clickable features; ctx: non-clickable context outlines; selected: code; labels: bool
  render({ main, ctx = [], ctxClick = null, selected = null, labels = false, fitTo = null, level }) {
    for (const layer of [this.gCtx, this.gMain, this.gLab]) layer.textContent = '';
    for (const f of ctx) {
      const p = this.path(f, 'region ctx dimmed', ctxClick ? this.names(f) : null);
      if (ctxClick) { p.addEventListener('click', () => ctxClick(f)); p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ctxClick(f); } }); }
      this.gCtx.append(p);
    }
    for (const f of main) {
      const name = this.names(f);
      const p = this.path(f, 'region' + (f.code === selected ? ' sel' : ''), name);
      p.dataset.code = f.code;
      p.addEventListener('click', () => { if (!this.dragged) this.onPick(f, level); });
      p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.onPick(f, level); } });
      p.addEventListener('pointerenter', () => this.onHover?.(name));
      p.addEventListener('focus', () => this.onHover?.(name));
      p.addEventListener('pointerleave', () => this.onHover?.(null));
      this.gMain.append(p);
    }
    const target = fitTo || union(main);
    if (level === 'country') this.home = target;
    this.fit(target);
    if (labels) {
      const scale = this.box[2] / (this.svg.getBoundingClientRect().width || 600);
      for (const f of main) {
        const w = f.bbox[2] - f.bbox[0], h = f.bbox[3] - f.bbox[1];
        if (w / scale < 70 || h / scale < 26) continue;
        const tx = document.createElementNS(NS, 'text');
        tx.setAttribute('x', f.c[0]); tx.setAttribute('y', f.c[1]); tx.setAttribute('class', 'maplabel');
        tx.setAttribute('style', `font-size:${(11 * scale).toFixed(3)}px;stroke-width:${(3 * scale).toFixed(3)}px`);
        tx.textContent = this.names(f); this.gLab.append(tx);
      }
    }
  }
  initPanZoom() {
    const svg = this.svg; let drag = null; const pts = new Map(); let pinch = null;
    const ratio = () => this.box[2] / svg.getBoundingClientRect().width;
    svg.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), box: [...this.box] }; drag = null; return; }
      drag = { x: e.clientX, y: e.clientY, box: [...this.box], moved: false }; this.dragged = false;
    });
    svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); const f = pinch.d / d;
        const [x, y, w, h] = pinch.box; const nw = Math.min(Math.max(w * f, 2), 3000), nh = nw * h / w;
        this.setBox([x + (w - nw) / 2, y + (h - nh) / 2, nw, nh]); this.dragged = true; return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add('dragging'); }
      this.dragged = true; const r = ratio();
      this.setBox([drag.box[0] - dx * r, drag.box[1] - dy * r, drag.box[2], drag.box[3]]);
    });
    const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; drag = null; svg.classList.remove('dragging'); setTimeout(() => { this.dragged = false; }, 0); };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    svg.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.15 : .87); }, { passive: false });
  }
}

