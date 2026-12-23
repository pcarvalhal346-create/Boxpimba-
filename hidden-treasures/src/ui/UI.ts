import type { Economy, TrackId } from '../economy/upgrades';
import { TRACKS } from '../economy/upgrades';
import { Inventory, SHELF_SLOTS, type Item, type Place } from '../inventory/Inventory';
import type { Settings } from '../save/save';
import { CATALOG, CATEGORIES, METALS, RARITIES, RARITY, byId, conditionName, priceOf, type Category, type Rarity } from '../treasures/catalog';

export type PanelId = 'mochila' | 'balcao' | 'armazem' | 'estante' | 'bancada' | 'diario' | 'pausa';
export interface UiHost {
  readonly inv: Inventory;
  readonly eco: Economy;
  readonly settings: Settings;
  thumb(def: string, condition: number): string;
  atCabin(): boolean;
  start(): void;
  close(): void;
  journal(): void;
  restart(): void;
  inspect(uid: number, clean: boolean): void;
  sell(uid: number): void;
  sellMany(uids: readonly number[]): void;
  move(uid: number, to: Place): void;
  buy(id: TrackId): void;
  changed(): void;
  command(c: 'interact' | 'toolNext' | 'bag' | 'escape'): void;
  hold(on: boolean): void;
  tick(kind: 'click' | 'paper' | 'deny'): void;
}
const PLACE: Record<Place, string> = { mochila: 'Mochila', armazem: 'Armazém', estante: 'Estante' };
const VELA = '<i class="vela" aria-hidden="true"></i>';
const money = (n: number): string => `${VELA}${n.toLocaleString('pt-PT')}`;
const grams = (g: number): string => (g >= 1000 ? `${(g / 1000).toFixed(1).replace('.', ',')} kg` : `${g} g`);
const KEYS = [['W A S D', 'andar'], ['Shift', 'correr'], ['1 2', 'ferramentas'], ['F', 'usar ferramenta'], ['E', 'interagir'], ['I', 'mochila'], ['J', 'diário'], ['Esc', 'pausa']]
  .map(([k, t]) => `<span>${k!.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')} ${t}</span>`).join('');
const day = (t: number): string => new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });

export class UI {
  private readonly el: Record<string, HTMLElement> = {};
  private panel: PanelId | null = null;
  private tab = '';
  private cat: Category | '' = '';
  private rar: Rarity | '' = '';
  private picked: number | null = null;
  private toastTimer = 0;
  private zoneTimer = 0;
  private sure = 0;
  private sureAct = '';
  private readonly cache = new Map<string, string>();

  constructor(root: HTMLElement, private readonly host: UiHost) {
    root.innerHTML = `
      <div id="hud" hidden>
        <div id="zone"></div>
        <div id="purse"><span id="money"></span><span id="load"></span></div>
        <div id="dot"></div>
        <div id="prompt"></div>
        <ol id="tools"><li data-tool="0"><kbd>1</kbd>Detetor</li><li data-tool="1"><kbd>2</kbd>Pá</li></ol>
        <aside id="guide"></aside>
        <div id="relock">Clica para continuar</div>
        <div id="touch">
          <button data-cmd="escape" class="tp" aria-label="Pausa">II</button><button data-cmd="bag" class="tb">Mochila</button>
          <button data-cmd="toolNext" class="tq">Trocar</button><button data-cmd="interact" class="te">Usar</button><button id="hold" class="tf">Fixar</button>
        </div>
      </div>
      <section id="title">
        <div class="mark"><p>Praia da Vela Mansa</p><h1>Hidden Treasures</h1>
          <p class="lead">O fim de tarde é longo, a maré está de feição e o velho detetor ainda tem pilhas.</p>
          <button class="go" data-act="start" id="start">Começar o passeio</button>
          <p class="keys" id="keys"></p></div>
      </section>
      <section id="panel" hidden role="dialog" aria-modal="true"></section>
      <section id="inspect" hidden></section>
      <div id="toast" role="status"></div>
      <div id="fade"></div>`;
    for (const id of ['hud', 'zone', 'money', 'load', 'dot', 'prompt', 'tools', 'guide', 'relock', 'touch', 'title', 'start', 'keys', 'panel', 'inspect', 'toast', 'fade', 'hold']) this.el[id] = root.querySelector<HTMLElement>(`#${id}`)!;
    this.el.keys!.innerHTML = KEYS;
    root.addEventListener('click', (e) => this.click(e.target as HTMLElement));
    root.addEventListener('input', (e) => this.input(e.target as HTMLInputElement));
    this.el.touch!.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      e.preventDefault();
      if (b.id === 'hold') {
        b.setPointerCapture(e.pointerId);
        host.hold(true);
      } else host.command(b.dataset.cmd as 'interact');
    });
    for (const n of ['pointerup', 'pointercancel']) this.el.hold!.addEventListener(n, () => host.hold(false));
  }

  // ---- heads-up display -------------------------------------------------------------------------
  /** writes only when something changed */
  private put(id: string, html: string): void {
    if (this.cache.get(id) === html) return;
    this.cache.set(id, html);
    this.el[id]!.innerHTML = html;
  }
  hud(tool: number, prompt: string, guide: string, aim: string): void {
    const cap = this.host.eco.value('mochila'), n = this.host.inv.items.mochila.length;
    this.put('money', money(this.host.eco.money));
    this.put('load', `<b class="${n >= cap ? 'full' : ''}">${n}</b> / ${cap}`);
    this.put('prompt', prompt);
    this.put('guide', guide);
    const k = `${tool}${aim}`;
    if (this.cache.get('tool') === k) return;
    this.cache.set('tool', k);
    this.el.tools!.querySelectorAll('li').forEach((l, i) => l.classList.toggle('on', i === tool));
    this.el.dot!.className = aim;
    this.el.hold!.textContent = tool ? 'Escavar' : 'Fixar';
  }
  zone(name: string, hint: string): void {
    this.el.zone!.innerHTML = `<strong>${name}</strong><span>${hint}</span>`;
    this.el.zone!.classList.add('on');
    clearTimeout(this.zoneTimer);
    this.zoneTimer = window.setTimeout(() => this.el.zone!.classList.remove('on'), 4600);
  }
  toast(text: string): void {
    this.el.toast!.textContent = text;
    this.el.toast!.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.el.toast!.classList.remove('on'), 2600);
  }
  relock(on: boolean): void {
    this.el.relock!.classList.toggle('on', on);
  }
  touchMode(): void {
    document.body.classList.add('touch');
  }
  title(on: boolean, returning = false): void {
    this.el.title!.hidden = !on;
    this.el.hud!.hidden = on;
    if (returning) this.el.start!.textContent = 'Continuar o passeio';
  }
  showHud(on: boolean): void {
    this.el.hud!.hidden = !on;
  }
  fadeIn(): void {
    this.el.fade!.classList.add('off');
  }

  // ---- panels -----------------------------------------------------------------------------------
  open(p: PanelId): void {
    this.panel = p;
    this.picked = null;
    this.cat = this.rar = '';
    this.tab = { mochila: 'mochila', balcao: 'vender', armazem: 'mochila', estante: 'mochila', bancada: 'mochila', diario: 'colecao', pausa: '' }[p];
    this.el.panel!.hidden = false;
    this.el.panel!.className = p;
    this.draw();
    this.el.panel!.scrollTop = 0;
  }
  shut(): void {
    this.panel = null;
    this.el.panel!.hidden = true;
    this.el.inspect!.hidden = true;
  }
  /** redraw after the game changed something */
  draw(): void {
    if (!this.panel) return;
    const p = this.panel;
    const scroll = this.el.panel!.querySelector('.scroll')?.scrollTop ?? 0;
    const head = (t: string, sub: string, tabs: readonly (readonly [string, string])[] = []): string =>
      `<header><div><h2>${t}</h2><p>${sub}</p></div>${tabs.length ? `<nav>${tabs.map(([id, n]) => `<button data-act="tab" data-id="${id}" class="${id === this.tab ? 'on' : ''}">${n}</button>`).join('')}</nav>` : ''}<button class="x" data-act="close" aria-label="Fechar">×</button></header>`;
    const inv = this.host.inv, n = (k: Place): string => `${PLACE[k]} <small>${inv.items[k].length}</small>`;
    let html = '';
    if (p === 'pausa') html = this.pause();
    else if (p === 'mochila') html = head('Mochila', `${inv.items.mochila.length} de ${this.host.eco.value('mochila')} lugares ocupados`) + this.shelfOf('mochila');
    else if (p === 'balcao') html = head('Balcão da Dona Celeste', `Tens ${money(this.host.eco.money)} velas`, [['vender', 'Vender'], ['equipamento', 'Equipamento']]) + (this.tab === 'vender' ? this.shelfOf('mochila', 'armazem') : this.shop());
    else if (p === 'armazem') html = head('Armazém', 'Aqui cabe tudo o que quiseres guardar', [['mochila', n('mochila')], ['armazem', n('armazem')]]) + this.shelfOf(this.tab as Place);
    else if (p === 'estante') html = head('Estantes', `${inv.items.estante.length} de ${SHELF_SLOTS} lugares com vista para a janela`, [['mochila', n('mochila')], ['armazem', n('armazem')], ['estante', n('estante')]]) + this.shelfOf(this.tab as Place);
    else if (p === 'bancada') html = head('Bancada de restauro', 'Uma escova macia, paciência e óleo de linhaça', [['mochila', n('mochila')], ['armazem', n('armazem')]]) + this.shelfOf(this.tab as Place);
    else html = head('Diário de descobertas', `${Object.keys(inv.book).length} de ${CATALOG.length} objetos conhecidos`, [['colecao', 'Coleção'], ['registo', 'Registo']]) + (this.tab === 'colecao' ? this.collection() : this.log());
    this.el.panel!.innerHTML = `<div class="sheet">${html}</div>`;
    const s = this.el.panel!.querySelector('.scroll');
    if (s) s.scrollTop = scroll;
  }

  private shelfOf(...places: Place[]): string {
    const all = places.flatMap((p) => this.host.inv.items[p]);
    const items = Inventory.filter(all, this.cat, this.rar);
    if (!items.some((i) => i.uid === this.picked)) this.picked = items[0]?.uid ?? null;
    const opt = (v: string, t: string, cur: string): string => `<option value="${v}" ${v === cur ? 'selected' : ''}>${t}</option>`;
    // only what is in the backpack and passes the filters: stored objects were kept on purpose
    const bulk = this.panel === 'balcao' ? this.bulk() : [];
    const filters = `<div class="filters"><label>Categoria <select id="fcat">${opt('', 'Todas', this.cat)}${Object.entries(CATEGORIES).map(([k, v]) => opt(k, v, this.cat)).join('')}</select></label>
      <label>Raridade <select id="frar">${opt('', 'Todas', this.rar)}${RARITIES.map((r) => opt(r, RARITY[r].name, this.rar)).join('')}</select></label>${bulk.length > 1 ? `<button data-act="sellall">Vender os ${bulk.length} da mochila por ${money(bulk.reduce((s, i) => s + priceOf(byId(i.def), i.condition), 0))}</button>` : ''}</div>`;
    const empty = all.length ? 'Nada corresponde a estes filtros.' : places[0] === 'mochila' ? 'A mochila está vazia. Lá fora há mais praia do que tarde.' : places[0] === 'armazem' ? 'O armazém ainda cheira só a madeira.' : 'As estantes estão à espera do primeiro achado.';
    const free = places.length === 1 && places[0] === 'mochila' && !this.cat && !this.rar ? Math.max(0, this.host.eco.value('mochila') - items.length) : 0;
    const grid = items.length
      ? `<div class="grid scroll">${items.map((i) => this.cell(i)).join('')}${'<span class="cell free"></span>'.repeat(free)}</div>`
      : `<p class="empty">${empty}</p>`;
    const it = items.find((i) => i.uid === this.picked);
    return `${all.length ? filters : ''}<div class="split"><div class="left">${grid}</div>${it ? `<aside class="card">${this.card(it)}</aside>` : ''}</div>`;
  }
  private bulk(): Item[] {
    return Inventory.filter(this.host.inv.items.mochila, this.cat, this.rar);
  }
  /** true on the second tap within four seconds, so nothing is lost by accident */
  private confirmed(act: string, b: HTMLElement, ask: string): boolean {
    if (this.sureAct === act && performance.now() - this.sure < 4000) {
      this.sureAct = '';
      return true;
    }
    this.sureAct = act;
    this.sure = performance.now();
    b.textContent = ask;
    this.host.tick('deny');
    return false;
  }
  private cell(i: Item): string {
    const d = byId(i.def);
    return `<button class="cell ${i.uid === this.picked ? 'on' : ''}" style="--r:${RARITY[d.rarity].color}" data-act="pick" data-id="${i.uid}" title="${d.name}"><img src="${this.host.thumb(i.def, i.condition)}" alt="${d.name}"></button>`;
  }
  private card(i: Item): string {
    const d = byId(i.def), place = this.host.inv.find(i.uid)!.place, value = priceOf(d, i.condition);
    const b = (act: string, t: string, main = false, off = false): string => `<button data-act="${act}" data-id="${i.uid}" class="${main ? 'go' : ''}" ${off ? 'disabled' : ''}>${t}</button>`;
    const shelfFull = this.host.inv.items.estante.length >= SHELF_SLOTS;
    let acts = b('inspect', 'Inspecionar', false);
    const store = place === 'mochila' ? b('armazem', 'Guardar no armazém') : b('mochila', 'Levar na mochila', false, this.host.inv.full);
    if (this.panel === 'balcao') acts = b('sell', `Vender por ${money(value)}`, true) + acts;
    else if (this.panel === 'armazem') acts = (place === 'mochila' ? b('armazem', 'Guardar no armazém', true) : b('mochila', 'Levar na mochila', true, this.host.inv.full)) + acts;
    else if (this.panel === 'estante') acts = (place === 'estante' ? b('armazem', 'Tirar da estante', true) : b('estante', shelfFull ? 'Estantes cheias' : 'Expor na estante', true, shelfFull)) + acts;
    else if (this.panel === 'bancada') acts = b('clean', i.restored ? 'Já restaurado' : 'Restaurar', true, i.restored) + acts;
    else if (this.host.atCabin()) acts += b('sell', `Vender por ${money(value)}`) + store + (shelfFull ? '' : b('estante', 'Expor na estante'));
    else acts += '<p class="note">Para vender ou guardar, passa pela cabana.</p>';
    return `<span class="rarity" style="--r:${RARITY[d.rarity].color}">${RARITY[d.rarity].name}</span><h3>${d.name}</h3><p>${d.description}</p>${this.facts(i)}<div class="acts">${acts}</div>`;
  }
  private facts(i: Item): string {
    const d = byId(i.def);
    return `<dl><dt>Categoria</dt><dd>${CATEGORIES[d.category]}</dd><dt>Material</dt><dd>${METALS[d.metal].name}</dd><dt>Peso</dt><dd>${grams(d.weight)}</dd><dt>Profundidade</dt><dd>${Math.round(i.depth * 100)} cm</dd>
      <dt>Estado</dt><dd>${conditionName(i.condition)}<meter min="0" max="1" value="${i.condition}"></meter></dd><dt>Valor estimado</dt><dd>${money(priceOf(d, i.condition))}</dd><dt>Encontrado</dt><dd>${i.zone}, ${day(i.found)}</dd></dl>`;
  }

  private shop(): string {
    const e = this.host.eco;
    return `<ul class="shop scroll">${TRACKS.map((t) => {
      const l = e.levels[t.id], cost = e.nextCost(t.id), next = t.levels[l + 1];
      return `<li><div><h3>${t.name}</h3><p>${t.about}</p></div><div class="lv"><span class="pips">${t.levels.map((_, i) => `<i class="${i <= l ? 'on' : ''}"></i>`).join('')}</span><span>${t.show(t.levels[l]!)}${next === undefined ? '' : ` <b>→ ${t.show(next)}</b>`}</span></div>
        ${cost === null ? '<button disabled>Completo</button>' : `<button data-act="buy" data-id="${t.id}" class="go" ${cost > e.money ? 'disabled' : ''}>${money(cost)}</button>`}</li>`;
    }).join('')}</ul>`;
  }
  private collection(): string {
    const book = this.host.inv.book;
    return `<div class="book scroll">${RARITIES.map((r) => `<h3 style="--r:${RARITY[r].color}">${RARITY[r].name}</h3><div class="row">${CATALOG.filter((d) => d.rarity === r).map((d) => {
      const k = book[d.id];
      return k
        ? `<article><img src="${this.host.thumb(d.id, Math.max(0.5, k.best))}" alt=""><div><h4>${d.name}</h4><p>${d.description}</p><small>${k.count === 1 ? 'Encontrado uma vez' : `Encontrado ${k.count} vezes`} · melhor estado: ${conditionName(k.best).toLowerCase()} · primeira vez em ${k.zone}, ${day(k.first)}</small></div></article>`
        : `<article class="unknown"><span>?</span><div><h4>Por descobrir</h4><small>${CATEGORIES[d.category]}</small></div></article>`;
    }).join('')}</div>`).join('')}</div>`;
  }
  private log(): string {
    const l = this.host.inv.log;
    return l.length ? `<ol class="log scroll">${l.map((x) => { const d = byId(x.def); return `<li style="--r:${RARITY[d.rarity].color}"><b>${d.name}</b><span>${conditionName(x.condition)}</span><span>${x.zone}</span><time>${new Date(x.at).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></li>`; }).join('')}</ol>` : '<p class="empty">Ainda não há nada escrito. A primeira página é sempre a melhor.</p>';
  }
  private pause(): string {
    const s = this.host.settings;
    const range = (k: keyof Settings, t: string, a: number, b: number, v: number): string => `<label>${t}<input type="range" data-set="${k}" min="${a}" max="${b}" step="0.05" value="${v}"></label>`;
    return `<header><div><h2>Pausa</h2><p>A maré espera por ti.</p></div></header><div class="set scroll">
      ${range('volume', 'Volume geral', 0, 1, s.volume)}${range('ambience', 'Mar e vento', 0, 1, s.ambience)}${range('effects', 'Detetor e efeitos', 0, 1, s.effects)}${range('sensitivity', 'Sensibilidade do rato', 0.2, 3, s.sensitivity)}
      <label class="check"><input type="checkbox" data-set="headBob" ${s.headBob ? 'checked' : ''}> Balanço da câmara ao andar</label>
      <div class="acts"><button class="go" data-act="close">Voltar à praia</button><button data-act="journal">Abrir o diário</button><button data-act="restart">Recomeçar do zero</button></div><p class="keys">${KEYS}</p></div>`;
  }

  // ---- inspector --------------------------------------------------------------------------------
  inspector(i: Item, mode: 'found' | 'view' | 'clean', isNew: boolean): void {
    const d = byId(i.def);
    this.el.panel!.hidden = true;
    const e = this.el.inspect!;
    e.hidden = false;
    e.className = mode;
    e.innerHTML = `<p class="hint">${mode === 'clean' ? 'Esfrega o objeto para o limpar' : 'Arrasta para rodar'}</p><aside class="card" style="--r:${RARITY[d.rarity].color}">
      ${mode === 'found' ? `<p class="over">${isNew ? 'Nova descoberta' : 'Mais um para a coleção'}</p>` : ''}<span class="rarity">${RARITY[d.rarity].name}</span><h2>${d.name}</h2><p>${d.description}</p>
      <div id="facts">${this.facts(i)}</div>${mode === 'clean' ? '<div class="scrub"><i></i></div>' : ''}<div class="acts"><button class="go" data-act="done">${mode === 'found' ? 'Guardar na mochila' : 'Voltar'}</button></div></aside>`;
  }
  scrub(k: number, i: Item): void {
    const bar = this.el.inspect!.querySelector<HTMLElement>('.scrub i');
    if (bar) bar.style.width = `${Math.round(k * 100)}%`;
    if (k < 1) return;
    this.el.inspect!.querySelector('#facts')!.innerHTML = this.facts(i);
    this.el.inspect!.querySelector('.hint')!.textContent = 'Como novo. Ou quase.';
  }
  /** closes the inspector, returning to the panel it was opened from */
  leaveInspector(): boolean {
    this.el.inspect!.hidden = true;
    if (!this.panel) return false;
    this.el.panel!.hidden = false;
    this.draw();
    return true;
  }

  // ---- events -----------------------------------------------------------------------------------
  private click(t: HTMLElement): void {
    const b = t.closest<HTMLElement>('[data-act]');
    if (!b) return;
    const act = b.dataset.act!, id = b.dataset.id ?? '', uid = Number(id), h = this.host;
    if (act === 'start') return h.start();
    if (act === 'close' || act === 'done') {
      h.tick('click');
      return h.close();
    }
    if (act === 'journal') return h.journal();
    if (act === 'restart') {
      if (this.confirmed(act, b, 'Carrega outra vez para apagar tudo')) h.restart();
      return;
    }
    if (act === 'sellall') {
      if (this.confirmed(act, b, 'Carrega outra vez para vender')) h.sellMany(this.bulk().map((i) => i.uid));
      return;
    }
    if (act === 'sell') return h.sell(uid);
    if (act === 'buy') return h.buy(id as TrackId);
    if (act === 'mochila' || act === 'armazem' || act === 'estante') return h.move(uid, act);
    if (act === 'inspect' || act === 'clean') return h.inspect(uid, act === 'clean');
    this.sureAct = '';
    h.tick('paper');
    if (act === 'tab') this.tab = id;
    if (act === 'pick') this.picked = uid;
    this.draw();
  }
  private input(t: HTMLInputElement): void {
    this.sureAct = '';
    if (t.id === 'fcat') this.cat = t.value as Category | '';
    else if (t.id === 'frar') this.rar = t.value as Rarity | '';
    else {
      const k = t.dataset.set as keyof Settings | undefined;
      if (!k) return;
      if (k === 'headBob') this.host.settings.headBob = t.checked;
      else this.host.settings[k] = Number(t.value);
      return this.host.changed();
    }
    this.draw();
  }
}
