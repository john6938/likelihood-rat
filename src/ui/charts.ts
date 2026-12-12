/**
 * Small SVG chart toolkit. Conventions (validated for the dark theme with the
 * dataviz palette checker):
 *   same-author (SA) = blue  #3d8fe0, solid line
 *   different-author (DA) = amber #d98a26, dashed line
 * Identity is never colour alone: line style and direct labels repeat it,
 * every figure has a legend for ≥ 2 series, a table view and an SVG download.
 */
import { download, h, s } from './dom';

export const SA = '#3d8fe0';
export const DA = '#d98a26';
export const NEUTRAL = '#8a8a8a';

export interface Scale { (v: number): number; domain: [number, number]; range: [number, number]; ticks: number[]; invert(p: number): number }

export function linear(domain: [number, number], range: [number, number], nTicks = 5): Scale {
  const [d0, d1] = domain[0] === domain[1] ? [domain[0] - 1, domain[1] + 1] : domain;
  const f = ((v: number) => range[0] + ((v - d0) / (d1 - d0)) * (range[1] - range[0])) as Scale;
  f.domain = [d0, d1]; f.range = range;
  f.invert = (p) => d0 + ((p - range[0]) / (range[1] - range[0])) * (d1 - d0);
  f.ticks = niceTicks(d0, d1, nTicks);
  return f;
}

export function niceTicks(a: number, b: number, n: number): number[] {
  const span = b - a, step0 = span / Math.max(1, n), mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => span / st <= n) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}

export interface Frame {
  svg: SVGSVGElement;
  plot: SVGGElement;
  x: Scale;
  y: Scale;
  w: number;
  h: number;
  m: { t: number; r: number; b: number; l: number };
}

export interface FrameOpts {
  width?: number; height?: number;
  x: [number, number]; y: [number, number];
  xLabel: string; yLabel: string;
  title: string;
  xTicks?: number[]; yTicks?: number[];
  xFormat?: (v: number) => string; yFormat?: (v: number) => string;
}

/** Axes, recessive grid, titles. Accessible name from the title. */
export function frame(o: FrameOpts): Frame {
  const W = o.width ?? 520, H = o.height ?? 260, m = { t: 12, r: 16, b: 42, l: 52 };
  const x = linear(o.x, [m.l, W - m.r]), y = linear(o.y, [H - m.b, m.t]);
  if (o.xTicks) x.ticks = o.xTicks;
  if (o.yTicks) y.ticks = o.yTicks;
  const fx = o.xFormat ?? ((v: number) => String(+v.toPrecision(4))), fy = o.yFormat ?? ((v: number) => String(+v.toPrecision(4)));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': o.title, width: '100%', preserveAspectRatio: 'xMidYMid meet' });
  const grid = s('g', { class: 'grid' });
  for (const t of y.ticks) grid.append(s('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }));
  for (const t of x.ticks) grid.append(s('line', { x1: x(t), x2: x(t), y1: m.t, y2: H - m.b, class: 'v' }));
  const axes = s('g', { class: 'axes' },
    s('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }),
    s('line', { x1: m.l, x2: m.l, y1: m.t, y2: H - m.b }),
    x.ticks.map((t) => s('text', { x: x(t), y: H - m.b + 15, 'text-anchor': 'middle' }, fx(t))),
    y.ticks.map((t) => s('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, fy(t))),
    s('text', { x: (m.l + W - m.r) / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis-title' }, o.xLabel),
    s('text', { x: 12, y: (m.t + H - m.b) / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 12 ${(m.t + H - m.b) / 2})` }, o.yLabel));
  const plot = s('g', { class: 'plot' });
  svg.append(s('title', null, o.title), grid, axes, plot);
  return { svg, plot, x, y, w: W, h: H, m };
}

export function path(f: Frame, pts: [number, number][], attrs: Record<string, unknown>) {
  const d = pts.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).map(([a, b], i) => `${i ? 'L' : 'M'}${f.x(a).toFixed(1)},${f.y(b).toFixed(1)}`).join('');
  const el = s('path', { d, fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', ...attrs });
  f.plot.append(el);
  return el;
}

/** Filled area under a curve (to the x axis). */
export function area(f: Frame, pts: [number, number][], fill: string, opacity = 0.18) {
  if (!pts.length) return;
  const base = f.y(Math.max(f.y.domain[0], 0));
  const d = `M${f.x(pts[0][0])},${base}` + pts.map(([a, b]) => `L${f.x(a).toFixed(1)},${f.y(b).toFixed(1)}`).join('') + `L${f.x(pts[pts.length - 1][0])},${base}Z`;
  f.plot.append(s('path', { d, fill, 'fill-opacity': opacity, stroke: 'none' }));
}

export function vline(f: Frame, x: number, attrs: Record<string, unknown> = {}) {
  const el = s('line', { x1: f.x(x), x2: f.x(x), y1: f.m.t, y2: f.h - f.m.b, stroke: '#f0f0f0', 'stroke-width': 1.5, ...attrs });
  f.plot.append(el);
  return el;
}
export function hline(f: Frame, y: number, attrs: Record<string, unknown> = {}) {
  const el = s('line', { x1: f.m.l, x2: f.w - f.m.r, y1: f.y(y), y2: f.y(y), stroke: '#9a9a9a', 'stroke-width': 1, 'stroke-dasharray': '3 3', ...attrs });
  f.plot.append(el);
  return el;
}
export function label(f: Frame, x: number, y: number, text: string, attrs: Record<string, unknown> = {}) {
  const el = s('text', { x: f.x(x), y: f.y(y), class: 'direct-label', ...attrs }, text);
  f.plot.append(el);
  return el;
}

/** Histogram densities (area 1) over shared bins. */
export function histogram(values: number[], lo: number, hi: number, bins: number): { x0: number; x1: number; d: number }[] {
  const w = (hi - lo) / bins, c = new Array(bins).fill(0);
  for (const v of values) { const i = Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / w))); c[i]++; }
  return c.map((n, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, d: values.length ? n / (values.length * w) : 0 }));
}

export function bars(f: Frame, hist: { x0: number; x1: number; d: number }[], color: string, opacity = 0.35) {
  const g = s('g', null);
  for (const b of hist) {
    if (b.d <= 0) continue;
    const x0 = f.x(b.x0) + 1, x1 = f.x(b.x1) - 1, y = f.y(b.d), y0 = f.y(0);
    g.append(s('rect', { x: x0, y, width: Math.max(0.5, x1 - x0), height: Math.max(0, y0 - y), fill: color, 'fill-opacity': opacity }));
  }
  f.plot.append(g);
}

export interface LegendItem { label: string; color: string; dashed?: boolean }
export function legend(items: LegendItem[]): HTMLElement {
  return h('div', { class: 'legend' }, items.map((i) => h('span', { class: 'legend-item' },
    s('svg', { width: 22, height: 10, 'aria-hidden': 'true' },
      s('line', { x1: 1, x2: 21, y1: 5, y2: 5, stroke: i.color, 'stroke-width': 2.5, 'stroke-dasharray': i.dashed ? '4 3' : null })),
    i.label)));
}

/**
 * A figure: title, provenance badge (Illustrative / Simulated / Empirical),
 * chart, legend, and buttons to show a data table or download the SVG.
 */
export function figure(o: { title: string; badge: 'illustrative' | 'simulation' | 'empirical'; chart: SVGSVGElement; legend?: HTMLElement; caption?: string; table?: { head: string[]; rows: (string | number)[][] }; file?: string }): HTMLElement {
  const tableHost = h('div', { class: 'fig-table', hidden: true });
  const toggle = h('button', { class: 'mini-btn', 'aria-expanded': 'false', onclick: () => {
    tableHost.hidden = !tableHost.hidden;
    toggle.setAttribute('aria-expanded', String(!tableHost.hidden));
    if (!tableHost.hidden && !tableHost.childElementCount && o.table) {
      tableHost.append(h('table', { class: 'data-table' }, h('thead', null, h('tr', null, o.table.head.map((x) => h('th', null, x)))),
        h('tbody', null, o.table.rows.slice(0, 200).map((r) => h('tr', null, r.map((c) => h('td', null, typeof c === 'number' ? (+c.toPrecision(4)).toString() : c)))))));
      if (o.table.rows.length > 200) tableHost.append(h('p', { class: 'small muted' }, `First 200 of ${o.table.rows.length} rows.`));
    }
  } }, 'Table');
  const dl = h('button', { class: 'mini-btn', 'data-tip': 'Download this chart as an SVG file', onclick: () => {
    const clone = o.chart.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.insertBefore(s('style', null, CHART_CSS), clone.firstChild);
    clone.insertBefore(s('rect', { width: '100%', height: '100%', fill: '#2e2e2e' }), clone.firstChild);
    download(`${o.file ?? 'likelihood-rat-chart'}.svg`, clone.outerHTML, 'image/svg+xml');
  } }, 'SVG');
  return h('figure', { class: 'fig' },
    h('figcaption', { class: 'fig-head' }, h('span', { class: 'fig-title' }, o.title), modeBadge(o.badge), h('span', { class: 'fig-tools' }, o.table ? toggle : null, dl)),
    o.chart, o.legend ?? null, o.caption ? h('p', { class: 'fig-caption' }, o.caption) : null, tableHost);
}

export function modeBadge(mode: 'illustrative' | 'simulation' | 'empirical'): HTMLElement {
  const t = { illustrative: ['Illustrative', 'Made-up numbers chosen to explain a concept. Not a result.'], simulation: ['Simulated', 'Computed from synthetic data generated under stated assumptions. Not evidence about real texts.'], empirical: ['Empirical', 'Computed from real texts with the implemented methods.'] }[mode];
  return h('span', { class: `mode-badge mode-${mode}`, 'data-tip': t[1] }, t[0]);
}

/** Inline style for downloaded SVGs (the app's stylesheet does not travel with the file). */
const CHART_CSS = `text{font:11px Inter,system-ui,sans-serif;fill:#d0d0d0}.axis-title{fill:#bdbdbd}.grid line{stroke:#444;stroke-width:1}.axes line{stroke:#888}.direct-label{font-weight:600;fill:#f0f0f0}`;
