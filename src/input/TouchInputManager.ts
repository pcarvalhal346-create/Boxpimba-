import { Btn, type InputFrame } from '../core/input';
import { STR } from '../data/strings.pt-PT';

/**
 * Pointer-Events-only touch controls (CLAUDE.md V.2, Adenda 1 landscape layout).
 * - defence cluster on the left thumb, punches on the right thumb, ★ uppercut centre-bottom;
 * - each contact tracked by pointerId; own hit-testing with touch areas larger than the drawing;
 * - sliding a finger inside a cluster transfers the press; presses are queued and consumed by the
 *   next simulation step (no debounce, no artificial delay).
 */
interface BtnDef {
  id: number;
  cls: string;
  label: string;
  sub?: string;
  /** centre position inside the cluster, in units of the button size */
  cx: number;
  cy: number;
  cluster: 'left' | 'right' | 'center';
}

const DEFS: BtnDef[] = [
  { id: Btn.DodgeL, cls: 'def', label: '◀', sub: STR.controls.dodgeL, cx: 0.5, cy: 0.5, cluster: 'left' },
  { id: Btn.DodgeR, cls: 'def', label: '▶', sub: STR.controls.dodgeR, cx: 1.95, cy: 0.5, cluster: 'left' },
  { id: Btn.Block, cls: 'blk', label: '▼', sub: STR.controls.block, cx: 1.22, cy: 1.42, cluster: 'left' },
  { id: Btn.JabL, cls: 'head', label: STR.controls.jabL, sub: STR.controls.left, cx: 0.5, cy: 0.5, cluster: 'right' },
  { id: Btn.JabR, cls: 'head', label: STR.controls.jabR, sub: STR.controls.right, cx: 1.62, cy: 0.5, cluster: 'right' },
  { id: Btn.BodyL, cls: 'body', label: STR.controls.bodyL, sub: STR.controls.left, cx: 0.5, cy: 1.6, cluster: 'right' },
  {
    id: Btn.BodyR,
    cls: 'body',
    label: STR.controls.bodyR,
    sub: STR.controls.right,
    cx: 1.62,
    cy: 1.55,
    cluster: 'right',
  },
  { id: Btn.Upper, cls: 'star', label: '★ ' + STR.controls.upper, sub: '', cx: 0.62, cy: 0.3, cluster: 'center' },
];
/** extra touchable margin around each cluster (CSS px) */
const TOUCH_PAD = 14;
const CLUSTER_SIZE: Record<BtnDef['cluster'], [number, number]> = {
  left: [2.45, 1.95],
  right: [2.12, 2.05],
  center: [1.25, 0.6],
};

export class TouchInputManager {
  readonly root: HTMLDivElement;
  private readonly els = new Map<number, HTMLElement>();
  private readonly pointers = new Map<number, number>();
  /** bits pressed since the last sample (queued, never lost) */
  private pressedQueue = 0;
  /** count of presses since the last sample, for get-up mashing */
  pressCount = 0;
  private held = 0;
  private keyHeld = 0;
  enabled = true;
  onAnyPress: ((id: number) => void) | null = null;
  private readonly upperEl: HTMLElement;
  private readonly starEls: HTMLElement[] = [];
  private lastStars = -1;

  constructor(parent: HTMLElement, debugKeys: boolean) {
    this.root = document.createElement('div');
    this.root.id = 'controls';
    const clusters = new Map<string, HTMLDivElement>();
    for (const c of ['left', 'right', 'center'] as const) {
      const d = document.createElement('div');
      d.className = `cluster ${c}`;
      const [w, h] = CLUSTER_SIZE[c];
      // the cluster element is TOUCH_PAD larger than the drawn buttons on every side: touch areas > drawings
      d.style.width = `calc(var(--btn) * var(--ctl-scale) * ${w} + ${2 * TOUCH_PAD}px)`;
      d.style.height = `calc(var(--btn) * var(--ctl-scale) * ${h} + ${2 * TOUCH_PAD}px)`;
      d.dataset.cluster = c;
      this.root.appendChild(d);
      clusters.set(c, d);
      d.addEventListener('pointerdown', this.onDown, { passive: false });
      d.addEventListener('pointermove', this.onMove, { passive: false });
      d.addEventListener('pointerup', this.onUp);
      d.addEventListener('pointercancel', this.onUp);
      d.addEventListener('lostpointercapture', this.onUp);
    }
    for (const def of DEFS) {
      const el = document.createElement('div');
      el.className = `ctl ${def.cls}`;
      el.dataset.btn = String(def.id);
      el.innerHTML = `<b>${def.label}</b>${def.sub ? `<span>${def.sub}</span>` : ''}`;
      const w = def.cls === 'star' ? 1.25 : 1,
        h = def.cls === 'star' ? 0.6 : 1;
      el.style.left = `calc(var(--btn) * var(--ctl-scale) * ${def.cx - w / 2} + ${TOUCH_PAD}px)`;
      el.style.top = `calc(var(--btn) * var(--ctl-scale) * ${def.cy - h / 2} + ${TOUCH_PAD}px)`;
      clusters.get(def.cluster)!.appendChild(el);
      this.els.set(def.id, el);
    }
    this.upperEl = this.els.get(Btn.Upper)!;
    const stars = document.createElement('span');
    stars.className = 'stars';
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('i');
      s.textContent = '★';
      stars.appendChild(s);
      this.starEls.push(s);
    }
    this.upperEl.appendChild(stars);
    parent.appendChild(this.root);
    if (debugKeys) this.bindKeys();
  }

  /** hit-test: nearest button centre within its cluster (touch area ≥ the drawn button + margin) */
  private hit(cluster: HTMLElement, x: number, y: number): number {
    let best = 0,
      bestD = Infinity;
    for (const el of cluster.querySelectorAll<HTMLElement>('.ctl')) {
      const r = el.getBoundingClientRect();
      const dx = x - (r.left + r.width / 2),
        dy = y - (r.top + r.height / 2);
      const reach = Math.max(r.width, r.height) * 0.5 + 18;
      const d = Math.hypot(dx, dy);
      if (d < reach && d < bestD) {
        bestD = d;
        best = Number(el.dataset.btn);
      }
    }
    return best;
  }

  private press(id: number): void {
    this.pressedQueue |= id;
    this.pressCount++;
    this.held |= id;
    this.els.get(id)?.classList.add('pressed');
    this.onAnyPress?.(id);
  }

  private release(id: number): void {
    // only release if no other pointer still holds this button
    for (const v of this.pointers.values()) if (v === id) return;
    this.held &= ~id;
    this.els.get(id)?.classList.remove('pressed');
  }

  private readonly onDown = (e: PointerEvent): void => {
    e.preventDefault();
    if (!this.enabled) return;
    const cluster = e.currentTarget as HTMLElement;
    const id = this.hit(cluster, e.clientX, e.clientY);
    if (!id) return;
    try {
      cluster.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointers in tests may not be capturable */
    }
    this.pointers.set(e.pointerId, id);
    this.press(id);
  };

  private readonly onMove = (e: PointerEvent): void => {
    const cur = this.pointers.get(e.pointerId);
    if (cur === undefined) return;
    e.preventDefault();
    const cluster = e.currentTarget as HTMLElement;
    const r = cluster.getBoundingClientRect();
    const outside =
      e.clientX < r.left - 24 || e.clientX > r.right + 24 || e.clientY < r.top - 24 || e.clientY > r.bottom + 24;
    const id = outside ? 0 : this.hit(cluster, e.clientX, e.clientY);
    if (id === cur) return;
    this.pointers.delete(e.pointerId);
    this.release(cur);
    if (id) {
      this.pointers.set(e.pointerId, id);
      this.press(id);
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    const cur = this.pointers.get(e.pointerId);
    if (cur === undefined) return;
    this.pointers.delete(e.pointerId);
    this.release(cur);
  };

  /** inject presses from HTML buttons (between rounds) or tests */
  inject(bits: number): void {
    this.pressedQueue |= bits;
    this.pressCount++;
  }

  sampleInto(frame: InputFrame): void {
    frame.pressed = this.pressedQueue;
    frame.held = this.held | this.keyHeld | this.pressedQueue;
    this.pressedQueue = 0;
  }

  releaseAll(): void {
    this.pointers.clear();
    this.held = 0;
    this.keyHeld = 0;
    this.pressedQueue = 0;
    for (const el of this.els.values()) el.classList.remove('pressed');
  }

  setStars(n: number, canUse: boolean): void {
    if (n === this.lastStars && this.upperEl.classList.contains('ready') === canUse) return;
    this.lastStars = n;
    this.starEls.forEach((s, i) => s.classList.toggle('on', i < n));
    this.upperEl.classList.toggle('ready', canUse);
    this.upperEl.classList.toggle('disabled', n === 0);
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    if (!v) this.releaseAll();
  }

  setLefty(v: boolean): void {
    this.root.classList.toggle('lefty', v);
  }

  /** development only (?debug=1): keyboard is never the primary interface */
  private bindKeys(): void {
    const map: Record<string, number> = {
      ArrowLeft: Btn.DodgeL,
      ArrowRight: Btn.DodgeR,
      ArrowDown: Btn.Block,
      a: Btn.JabL,
      s: Btn.JabR,
      z: Btn.BodyL,
      x: Btn.BodyR,
      ' ': Btn.Upper,
      Enter: Btn.Skip,
    };
    window.addEventListener('keydown', (e) => {
      const id = map[e.key];
      if (!id || e.repeat) return;
      this.pressedQueue |= id;
      this.pressCount++;
      this.keyHeld |= id;
      this.onAnyPress?.(id);
    });
    window.addEventListener('keyup', (e) => {
      const id = map[e.key];
      if (id) this.keyHeld &= ~id;
    });
  }
}
