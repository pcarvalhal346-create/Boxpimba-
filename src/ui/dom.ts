/** Tiny DOM helpers for the HTML UI (no framework, CLAUDE.md II.4). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export function button(label: string, onClick: () => void, cls = '', testId = ''): HTMLButtonElement {
  const b = h('button', { class: `btn ${cls}`.trim(), type: 'button' }, label);
  if (testId) b.dataset.testid = testId;
  // pointerup keeps response snappy on touch and avoids the 300 ms click delay on old WebViews
  let armed = false;
  b.addEventListener('pointerdown', (e) => {
    armed = true;
    b.classList.add('pressed');
    e.preventDefault();
  });
  b.addEventListener('pointerleave', () => {
    armed = false;
    b.classList.remove('pressed');
  });
  b.addEventListener('pointerup', () => {
    b.classList.remove('pressed');
    if (armed && !b.disabled) onClick();
    armed = false;
  });
  b.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') onClick();
  });
  return b;
}
