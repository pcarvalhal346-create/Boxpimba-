type Child = Node | string | null | undefined | false;
type Props = Record<string, string | number | boolean | ((e: Event) => void) | null | undefined>;

/** Minimal element builder. Text always goes through text nodes, never innerHTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') node.addEventListener(k, v);
    else if (k === 'class') node.className = String(v);
    else if (k.startsWith('--')) node.style.setProperty(k, String(v));
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c) node.append(c);
  return node;
}

const NS = 'http://www.w3.org/2000/svg';
const cutGem = (n: number): string => {
  const p = (r: number, i: number): string => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return `${(12 + Math.cos(a) * r).toFixed(2)} ${(12 + Math.sin(a) * r).toFixed(2)}`;
  };
  const ring = (r: number): string => `M${Array.from({ length: n }, (_, i) => p(r, i)).join('L')}Z`;
  return ring(11.2) + ring(8) + Array.from({ length: n }, (_, i) => `M${p(11.2, i)}L${p(8, i)}`).join('');
};
/** 24×24 paths. A leading "~" means stroked instead of filled. */
const ICONS = {
  ice: '~M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5',
  fire: 'M12.6 1.5c.8 4.3 6.4 6.6 6.4 12.6a7 7 0 0 1-14 0c0-3 1.600-5 3.200-6.600 0 2 .7 3.200 1.800 3.700-.4-3.700.5-7.300 2.600-9.700z',
  energy: 'M14.500 1.500L4.500 13.500h6l-1.200 9L19.500 10h-6.300z',
  paddle: 'M1.500 12l3-3.500h15l3 3.500-3 3.500h-15zM7 17.500h10l-2 2.500H9z',
  ball: '~M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M3 21l4-4M2.500 15.500l2-2M8.500 21.500l2-2',
  defense: '~M12 2.500l8 3v6.500c0 5-3.600 8.200-8 9.500-4.400-1.300-8-4.500-8-9.500V5.500z',
  shard: 'M12 1.500l6 7.500-6 13.500L6 9z',
  life: 'M12 2l8 6.500L12 22 4 8.500z',
  back: '~M15 4l-8 8 8 8',
  next: '~M9 4l8 8-8 8',
  pause: 'M6.500 4.500h3.600v15H6.500zM13.900 4.500h3.600v15h-3.600z',
  check: '~M4 12.500l5.500 5.500L20 6.500',
  star: 'M12 2l2.700 7.300L22 12l-7.300 2.700L12 22l-2.700-7.300L2 12l7.300-2.700z',
  common: `~${cutGem(4)}`,
  rare: `~${cutGem(6)}`,
  epic: `~${cutGem(8)}`,
  legendary: `~${cutGem(12)}`,
} as const;
export type IconId = keyof typeof ICONS;

export function icon(id: IconId, cls = '', inner?: IconId): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `ico ${cls}`);
  svg.setAttribute('aria-hidden', 'true');
  const add = (key: IconId, parent: Element, width: number): void => {
    const d: string = ICONS[key];
    const path = document.createElementNS(NS, 'path');
    const stroked = d.startsWith('~');
    path.setAttribute('d', stroked ? d.slice(1) : d);
    path.setAttribute('fill', stroked ? 'none' : 'currentColor');
    if (stroked) {
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', String(width));
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('stroke-linecap', 'round');
    }
    parent.append(path);
  };
  add(id, svg, inner ? 0.7 : 2);
  if (inner) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('transform', 'translate(7.2 7.2) scale(.4)');
    add(inner, g, 2.4);
    svg.append(g);
  }
  return svg;
}

const nf = new Intl.NumberFormat('pt-PT', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
export const fmt = (n: number): string => nf.format(Math.round(n));
export const duration = (s: number): string => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min ${String(Math.floor(s % 60)).padStart(2, '0')} s`;
};
