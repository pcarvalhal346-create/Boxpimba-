import type { Run, RunSummary } from '../gameplay/Run';
import { ACHIEVEMENTS } from '../meta/achievements';
import { buy, price, type Profile, type RunRewards, type Settings, type ShopKind } from '../meta/profile';
import { BOSS_INFO } from '../bosses';
import { UPGRADES } from '../upgrades/catalog';
import { BALLS, PADDLES, ballById, paddleById, type BallDef, type PaddleDef } from '../upgrades/loadout';
import { CATEGORY_NAMES, RARITIES, type UpgradeDef } from '../upgrades/types';
import { TOTAL_STAGES, stageInfo } from '../levels/generator';
import { ELEMENTS } from '../elements/elements';
import { POWERS, POWER_IDS, type PowerId } from '../config/powers';
import { Hud } from './Hud';
import { duration, el, fmt, icon, type IconId } from './dom';
import licences from '../../THIRD_PARTY_LICENSES.txt?raw';

export interface UiHost {
  readonly profile: Profile;
  readonly run: Run | null;
  readonly hasCheckpoint: boolean;
  readonly graphics: { id: Settings['quality']; glass: boolean; fps: number };
  /** False when progress can't be written to this device */
  readonly persistent: boolean;
  play(): void;
  resumeSaved(): void;
  tutorial(): void;
  pause(): void;
  unpause(): void;
  abandon(): void;
  choose(id: string): void;
  menu(): void;
  present(item: { paddle: string; ball: string; kind: 'paddle' | 'ball' } | null): void;
  settingsChanged(): void;
  save(): void;
  resetProgress(): void;
  blip(id: 'tap' | 'pick' | 'unlock'): void;
}
type Kind = 'paddle' | 'ball';
type Screen = 'none' | 'menu' | 'equip' | 'progress' | 'stats' | 'settings' | 'licences' | 'guide' | 'choose' | 'pause' | 'result';

const ELEMENT_NAMES = Object.fromEntries(Object.entries(ELEMENTS).map(([k, v]) => [k, v.name])) as Record<string, string>;
const bossName = (id: string): string => BOSS_INFO.find((b) => b.id === id)?.name ?? '';

export class Ui {
  readonly hud: Hud;
  current: Screen = 'none';
  private node: HTMLElement | null = null;
  /** What the back button does on the current screen */
  private back: (() => void) | null = null;

  constructor(readonly root: HTMLElement, private readonly host: UiHost) {
    this.hud = new Hud(() => host.pause());
    root.append(this.hud.root);
    root.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button:not(.slab):not([data-quiet])')) host.blip('tap');
    });
  }

  // ───────────────────────── navigation

  private open(id: Screen, cls: string, back: (() => void) | null, ...children: (Node | false | null)[]): HTMLElement {
    this.close();
    const node = el('section', { class: `screen ${cls}`, 'data-screen': id }, ...children);
    let i = 0;
    node.querySelectorAll<HTMLElement>('.rise').forEach((c) => c.style.setProperty('--i', String(Math.min(9, i++))));
    this.root.append(node);
    void node.offsetWidth;
    node.classList.add('on');
    this.node = node;
    this.current = id;
    this.back = back;
    return node;
  }
  close(): void {
    const old = this.node;
    if (!old) return;
    this.node = null;
    this.current = 'none';
    this.back = null;
    old.inert = true;
    old.classList.add('off');
    old.classList.remove('on');
    setTimeout(() => old.remove(), 200);
  }
  /** System back button, Escape. Returns false when there is nowhere to go back to. */
  goBack(): boolean {
    if (!this.back) return false;
    this.back();
    return true;
  }
  private header(title: string, back: () => void, right: Node | null = null): HTMLElement {
    return el('header', { class: 'top rise' }, el('button', { class: 'round', 'aria-label': 'Voltar', 'data-id': 'back', click: back }, icon('back')), el('h2', {}, title), right);
  }
  private purse(): HTMLElement {
    return el('span', { class: 'purse num', 'data-id': 'shards', 'aria-label': `${this.host.profile.shards} fragmentos` }, icon('shard'), fmt(this.host.profile.shards));
  }

  // ───────────────────────── screens

  menu(): void {
    const { profile: p } = this.host;
    const gear = (kind: Kind, label: string, name: string): HTMLElement =>
      el('button', { 'data-id': `equip-${kind}`, click: () => this.equip(kind) }, el('small', {}, label), el('b', {}, name, icon('next')));
    const saved = this.host.hasCheckpoint;
    const node = this.open('menu', 'menu', null,
      el('div', { class: 'top' }, this.purse()),
      el('h1', { class: 'logo', 'aria-label': 'PRISM RIFT' },
        ...['a', 'b'].map((c) => el('span', { class: c, 'aria-hidden': 'true' }, 'PRISM', el('br'), 'RIFT')), el('i')),
      el('div', { class: 'fill' }),
      el('div', { class: 'gear rise' }, gear('paddle', 'Plataforma', paddleById(p.paddle).name), gear('ball', 'Bola', ballById(p.ball).name)),
      saved
        ? el('div', { class: 'stack rise' },
          el('button', { class: 'btn', 'data-id': 'resume', click: () => this.host.resumeSaved() }, 'Continuar partida'),
          this.confirmButton('btn quiet', 'play', 'Nova partida', 'Terminar a atual e começar outra', () => this.host.play()))
        : el('button', { class: 'btn rise', 'data-id': 'play', click: () => this.host.play() }, 'Jogar'),
      el('nav', { class: 'foot rise' },
        el('button', { class: 'link', 'data-id': 'progress', click: () => this.progress('upgrades') }, 'Progressão'),
        el('button', { class: 'link', 'data-id': 'stats', click: () => this.stats() }, 'Estatísticas'),
        el('button', { class: 'link', 'data-id': 'settings', click: () => this.settings(() => this.menu()) }, 'Definições')),
    );
    // The rift line follows the cut in the letters at any width
    const logo = node.querySelector<HTMLElement>('.logo')!;
    logo.style.setProperty('--tilt', `${(-Math.atan((0.47 * logo.offsetHeight) / (logo.offsetWidth * 1.1)) * 180) / Math.PI}deg`);
  }

  equip(kind: Kind, id?: string): void {
    const { host } = this;
    const p = host.profile;
    const list: readonly (PaddleDef | BallDef)[] = kind === 'paddle' ? PADDLES : BALLS;
    const owned = kind === 'paddle' ? p.paddles : p.balls;
    let index = Math.max(0, list.findIndex((i) => i.id === (id ?? p[kind])));
    const leave = (): void => { host.present(null); this.menu(); };

    const dots = el('div', { class: 'dots', 'aria-hidden': 'true' }, list.map(() => el('i')));
    const info = el('div', { class: 'info', 'aria-live': 'polite' });
    const action = el('div');
    const purse = el('span', { class: 'purse' });
    const stage = el('div', { class: 'stage fill' },
      el('button', { class: 'round prev', 'aria-label': 'Anterior', 'data-id': 'prev', click: () => go(-1) }, icon('back')),
      el('button', { class: 'round next', 'aria-label': 'Seguinte', 'data-id': 'next', click: () => go(1) }, icon('next')));

    const draw = (): void => {
      const item = list[index]!;
      const has = owned.includes(item.id);
      host.present({ paddle: kind === 'paddle' ? item.id : p.paddle, ball: kind === 'ball' ? item.id : p.ball, kind });
      [...dots.children].forEach((d, i) => { d.className = `${owned.includes(list[i]!.id) ? 'own' : ''} ${i === index ? 'on' : ''}`; });
      info.replaceChildren(
        el('h3', { 'data-id': 'item-name' }, item.name),
        ...('zones' in item && item.zones.length ? [el('div', { class: 'zones', role: 'img', 'aria-label': item.zones.map((z) => ELEMENT_NAMES[z]).join(', ') }, item.zones.map((z) => icon(z, z)))] : []),
        el('p', {}, item.trait), el('p', { class: 'cost' }, item.tradeoff));
      purse.replaceChildren(this.purse());
      const set = (): void => { p[kind] = item.id; host.save(); draw(); };
      if (p[kind] === item.id) action.replaceChildren(el('button', { class: 'btn', disabled: true, 'data-id': 'equipped' }, icon('check'), 'Equipado'));
      else if (has) action.replaceChildren(el('button', { class: 'btn', 'data-id': 'equip', click: set }, 'Equipar'));
      else if (item.boss) action.replaceChildren(el('button', { class: 'btn', disabled: true }, `Derrota: ${bossName(item.boss)}`));
      else {
        const missing = item.cost - p.shards;
        action.replaceChildren(el('button', {
          class: 'btn', disabled: missing > 0, 'data-id': 'buy',
          click: () => { if (buy(p, kind === 'paddle' ? 'paddles' : 'balls', item.id)) { host.blip('unlock'); set(); } },
        }, missing > 0 ? `Faltam ${fmt(missing)}` : 'Desbloquear', icon('shard'), missing > 0 ? '' : fmt(item.cost)));
      }
    };
    const go = (d: number): void => { index = (index + d + list.length) % list.length; draw(); };
    let sx: number | null = null;
    stage.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    stage.addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 36) go(e.clientX < sx ? 1 : -1); sx = null; });

    this.open('equip', 'equip', leave,
      el('header', { class: 'top' }, el('button', { class: 'round', 'aria-label': 'Voltar', 'data-id': 'back', click: leave }, icon('back')),
        this.tabs([['paddle', 'Plataforma'], ['ball', 'Bola']], kind, (k) => this.equip(k)), purse),
      stage, dots, info, action);
    draw();
  }

  /** What every element and capsule does, in one line each */
  private guide(): HTMLElement[] {
    const line = (id: IconId, color: number, name: string, text: string): HTMLElement =>
      el('div', { class: 'row', '--k': `#${color.toString(16).padStart(6, '0')}` }, icon(id, 'gem'), el('div', {}, el('b', {}, name), el('p', {}, text)));
    const row = (id: PowerId, name: string, text: string): HTMLElement => line(id, POWERS[id].color, name, text);
    return [
      el('h3', { class: 'group' }, 'Elementos'),
      row('ice', 'Gelo', 'Congela o bloco e os vizinhos. Congelado, qualquer bloco parte-se com um só toque, por mais duro que seja. É a única forma de partir um Monólito.'),
      row('fire', 'Fogo', 'Explode e atinge os blocos à volta. Sobre um bloco congelado, a explosão é muito maior.'),
      row('energy', 'Energia', 'O raio salta de bloco em bloco e chega onde a bola não passa.'),
      el('h3', { class: 'group' }, 'Luz'),
      line('light', 0xe250b4, 'Prisma', 'O bloco cor-de-rosa. Quando a bola lhe acerta, a luz sai em três raios: um queima, um congela e outro eletrifica o primeiro bloco que encontrar. Outro Prisma pelo caminho desvia o raio.'),
      line('light', 0xe6ebff, 'Mira da luz', 'Se a bola for a caminho de um Prisma, os tracejados mostram para onde sairá cada raio. Move a plataforma por baixo da bola para os apontar. Um anel marca o cristal-alvo que vai abrir. Podes desligá-la nas Definições.'),
      line('light', 0xe6ebff, 'Luz contra os bosses', 'Durante o combate surgem Prismas por baixo do boss. O gelo abranda-o, o fogo derrete a armadura do Leviatã e a cor certa quebra os obeliscos do Hélios.'),
      line('mirror', 0xdfe8ff, 'Espelho', 'Os raios fazem ricochete nele. Só se parte congelado e não é preciso destruí-lo para passar de nível.'),
      line('ice', 0xffffff, 'Cristal-alvo', 'Mostra um símbolo e só abre com o raio dessa cor. Larga sempre uma cápsula boa e fragmentos. Não é obrigatório.'),
      el('h3', { class: 'group' }, 'Cápsulas'),
      el('p', { class: 'note' }, 'Caem dos blocos marcados com um símbolo e das peças dos bosses. Só duas podem estar ativas ao mesmo tempo.'),
      ...POWER_IDS.filter((id) => !(id in ELEMENTS)).map((id) => row(id, POWERS[id].name, POWERS[id].text)),
    ];
  }
  private guideScreen(back: () => void): void {
    this.open('guide', 'veil', back, this.header('Guia', back), el('div', { class: 'fill scroll', tabindex: 0 }, this.guide()));
  }

  progress(tab: 'upgrades' | 'achievements' | 'guide'): void {
    const { host } = this;
    const p = host.profile;
    const list = el('div', { class: 'fill scroll', tabindex: 0 });
    const purse = el('span');
    const drawUpgrades = (): void => {
      purse.replaceChildren(this.purse());
      const special = UPGRADES.filter((u) => u.unlock);
      const base = UPGRADES.filter((u) => !u.unlock);
      const row = (u: UpgradeDef): HTMLElement => {
        const has = !u.unlock || p.upgrades.includes(u.id);
        const cost = price('upgrades' satisfies ShopKind, u.id);
        return el('div', { class: `row k-${u.category}${has ? '' : ' locked'}` },
          icon(u.rarity, 'gem', u.category),
          el('div', {}, el('b', {}, u.name), el('p', {}, u.describe(1))),
          has ? null : cost
            ? el('button', { class: 'buy', disabled: p.shards < cost, 'data-buy': u.id, 'aria-label': `Desbloquear ${u.name} por ${cost} fragmentos`,
              click: () => { if (buy(p, 'upgrades', u.id)) { host.blip('unlock'); host.save(); const y = list.scrollTop; drawUpgrades(); list.scrollTop = y; } } }, icon('shard'), fmt(cost))
            : el('span', { class: 'tag' }, 'Boss'));
      };
      list.replaceChildren(
        el('p', { class: 'note' }, 'As melhorias desbloqueadas passam a poder surgir nas escolhas entre níveis. Os fragmentos ganham-se a jogar.'),
        el('h3', { class: 'group' }, 'Por desbloquear'), ...special.filter((u) => u.unlock?.cost).map(row),
        el('h3', { class: 'group' }, 'Relíquias dos bosses'), ...special.filter((u) => u.unlock?.boss).map(row),
        el('h3', { class: 'group' }, 'De origem'), ...base.map(row));
    };
    const drawAchievements = (): void => {
      purse.replaceChildren(this.purse());
      list.replaceChildren(el('p', { class: 'note' }, `${p.achievements.length} de ${ACHIEVEMENTS.length} concluídas.`),
        ...ACHIEVEMENTS.map((a) => {
          const has = p.achievements.includes(a.id);
          return el('div', { class: `row${has ? '' : ' locked'}` }, icon('legendary', 'gem', has ? 'star' : undefined),
            el('div', {}, el('b', {}, a.name), el('p', {}, a.text)),
            has ? icon('check') : el('span', { class: 'purse num' }, icon('shard'), String(a.reward)));
        }));
    };
    this.open('progress', 'veil', () => this.menu(), this.header('Progressão', () => this.menu(), purse),
      this.tabs([['upgrades', 'Melhorias'], ['achievements', 'Conquistas'], ['guide', 'Guia']], tab, (t) => this.progress(t)), list);
    if (tab === 'upgrades') drawUpgrades();
    else if (tab === 'achievements') drawAchievements();
    else {
      purse.replaceChildren(this.purse());
      list.replaceChildren(...this.guide());
    }
  }

  stats(): void {
    const { stats: s, best } = this.host.profile;
    const fig = (k: string, v: string): HTMLElement => el('div', {}, el('dt', {}, k), el('dd', { class: 'num' }, v));
    this.open('stats', 'veil', () => this.menu(), this.header('Estatísticas', () => this.menu()),
      el('div', { class: 'fill scroll', tabindex: 0 },
        el('p', { class: 'label rise' }, 'Melhor pontuação'), el('p', { class: 'big num rise' }, fmt(s.bestScore)),
        el('dl', { class: 'figures rise' },
          fig('Partidas', fmt(s.runs)), fig('Vitórias', fmt(s.wins)), fig('Bosses vencidos', fmt(s.bosses)), fig('Maior combo', fmt(s.bestCombo)),
          fig('Blocos destruídos', fmt(s.bricks)), fig('Ressaltos perfeitos', s.paddleHits ? `${Math.round((s.perfects / s.paddleHits) * 100)} %` : '0 %'),
          fig('Tempo de jogo', duration(s.seconds)), fig('Fragmentos ganhos', fmt(s.shardsEarned))),
        el('h3', { class: 'group rise' }, 'Melhores partidas'),
        ...(best.length ? best.map((b) => el('div', { class: 'row rise' },
          el('div', {}, el('b', { class: 'num' }, fmt(b.score)), el('p', {}, `${paddleById(b.paddle).name} e ${ballById(b.ball).name}, ${duration(b.seconds)}`)),
          el('span', { class: 'tag' }, b.won ? 'Vitória' : `Nível ${b.stage + 1}`)))
          : [el('p', { class: 'note' }, 'Ainda não há partidas. A primeira aparece aqui.')])));
  }

  settings(back: () => void): void {
    const { host } = this;
    const s = host.profile.settings;
    const changed = (): void => { host.settingsChanged(); host.save(); };
    const slider = (label: string, key: 'sound' | 'music' | 'sensitivity', min: number, max: number, unit: (v: number) => string): HTMLElement => {
      const out = el('span', { class: 'num' }, unit(s[key]));
      const input = el('input', { type: 'range', min, max, step: 0.05, value: s[key], 'aria-label': label, 'data-id': key });
      const paint = (): void => { input.style.setProperty('--v', `${((s[key] - min) / (max - min)) * 100}%`); out.textContent = unit(s[key]); };
      input.addEventListener('input', () => { s[key] = Number(input.value); paint(); host.settingsChanged(); });
      input.addEventListener('change', () => { host.save(); if (key === 'sound') host.blip('pick'); });
      paint();
      return el('div', { class: 'set' }, el('label', {}, label, out), input);
    };
    const toggle = (label: string, key: 'shake' | 'haptics' | 'aim'): HTMLElement => {
      const b = el('button', { class: 'toggle', role: 'switch', 'aria-checked': String(s[key]), 'data-id': key, click: () => { s[key] = !s[key]; b.setAttribute('aria-checked', String(s[key])); changed(); } }, label, el('i'));
      return b;
    };
    const qualities: [Settings['quality'], string][] = [['auto', 'Auto'], ['low', 'Baixa'], ['medium', 'Média'], ['high', 'Alta']];
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Qualidade gráfica' }, qualities.map(([q, name]) => el('button', {
      'aria-pressed': String(s.quality === q), 'data-id': `q-${q}`,
      click: (e) => { s.quality = q; for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); changed(); describe(); },
    }, name)));
    const now = el('p', { class: 'note', 'data-id': 'graphics' });
    const describe = (): void => {
      const g = host.graphics;
      const name = qualities.find(([q]) => q === g.id)![1];
      now.textContent = `A usar: ${name}, cristal ${g.glass ? 'verdadeiro' : 'simples'}${g.fps ? `, ${g.fps} imagens por segundo` : ''}.`;
    };
    describe();
    const pct = (v: number): string => `${Math.round(v * 100)} %`;
    this.open('settings', 'veil', back, this.header('Definições', back),
      el('div', { class: 'fill scroll', tabindex: 0 },
        el('div', { class: 'set rise' }, el('label', {}, 'Qualidade gráfica'), seg, now),
        slider('Efeitos sonoros', 'sound', 0, 1, pct), slider('Ambiente', 'music', 0, 1, pct),
        slider('Sensibilidade do toque', 'sensitivity', 0.8, 2, (v) => `${v.toFixed(2).replace('.', ',')}×`),
        toggle('Tremor de ecrã', 'shake'), toggle('Vibração', 'haptics'), toggle('Mira da luz', 'aim'),
        ...(host.run ? [] : [
          el('div', { class: 'stack', '--i': 6 },
            el('span'),
            el('button', { class: 'btn quiet', 'data-id': 'tutorial', click: () => host.tutorial() }, 'Repetir o tutorial'),
            el('button', { class: 'btn quiet', 'data-id': 'licences', click: () => this.licences(back) }, 'Licenças'),
            this.confirmButton('btn quiet', 'reset', 'Apagar progresso', 'Apagar tudo, sem volta', () => { host.resetProgress(); this.menu(); })),
          el('p', { class: 'note', style: 'margin-top:18px' }, host.persistent
            ? 'O progresso fica guardado apenas neste dispositivo.'
            : 'Este dispositivo não deixa guardar dados: o progresso perde-se ao fechar.'),
        ])));
  }

  private licences(back: () => void): void {
    const up = (): void => this.settings(back);
    this.open('licences', 'veil', up, this.header('Licenças', up), el('div', { class: 'fill scroll', tabindex: 0 }, el('div', { class: 'prose' }, licences)));
  }

  choose(run: Run): void {
    const next = stageInfo(run.stage + 1);
    const node = this.open('choose', 'choose', () => this.host.pause(),
      el('h2', { class: 'rise' }, run.world.boss ? `${run.world.boss.info.name} caiu` : 'Escolhe uma melhoria'),
      el('p', { class: 'sub rise' }, next.isBoss ? `A seguir: ${bossName(next.biome.boss)}` : `A seguir: ${next.biome.name}, nível ${run.stage + 2} de ${TOTAL_STAGES}`),
      ...run.offer.map((u) => {
        const n = run.build.level(u.id);
        const slab = el('button', {
          class: `slab rise k-${u.category}`, 'data-upgrade': u.id,
          click: () => {
            if (node.classList.contains('gone')) return;
            node.classList.add('gone');
            slab.classList.add('taken');
            this.host.blip('pick');
            setTimeout(() => this.host.choose(u.id), 300);
          },
        }, icon(u.rarity, 'big', u.category),
        el('div', {}, el('span', { class: 'meta' }, `${RARITIES[u.rarity].name}, ${u.synergy ? 'sinergia' : CATEGORY_NAMES[u.category].toLowerCase()}${n ? `, nível ${n + 1}` : ''}`),
          el('b', {}, u.name), el('p', {}, u.describe(n + 1))));
        return slab;
      }));
  }

  pause(): void {
    const { host } = this;
    const run = host.run;
    const build = run ? [...run.build.stacks] : [];
    this.open('pause', 'veil', () => host.unpause(),
      el('header', { class: 'top rise' }, el('h2', {}, 'Pausa'), run ? el('span', { class: 'tag' }, `${run.biomeName}, ${run.stage + 1} de ${TOTAL_STAGES}`) : null,
        el('button', { class: 'link', 'data-id': 'pause-guide', click: () => this.guideScreen(() => this.pause()) }, 'Guia')),
      el('div', { class: 'fill scroll', tabindex: 0 }, run && el('div', { class: 'rise' },
        build.length ? el('h3', { class: 'group' }, 'As tuas melhorias') : el('p', { class: 'note' }, 'Ainda sem melhorias. A primeira escolha chega no fim deste nível.'),
        ...build.map(([id, n]) => {
          const u = UPGRADES.find((k) => k.id === id)!;
          return el('div', { class: `row k-${u.category}` }, icon(u.rarity, 'gem', u.category), el('div', {}, el('b', {}, u.name), el('p', {}, u.describe(n))),
            n > 1 && el('span', { class: 'tag num' }, `×${n}`));
        }))),
      el('div', { class: 'stack rise' },
        el('button', { class: 'btn', 'data-id': 'continue', click: () => host.unpause() }, 'Continuar'),
        el('div', { class: 'pair' },
          el('button', { class: 'btn quiet', 'data-id': 'pause-settings', click: () => this.settings(() => this.pause()) }, 'Definições'),
          this.confirmButton('btn quiet', 'abandon', 'Desistir', 'Confirmar?', () => host.abandon()))));
  }

  result(s: RunSummary, r: RunRewards): void {
    const gains = [
      ...r.unlocked.map((u) => el('div', { class: 'gain rise' }, icon('star'), el('span', {}, u), el('span', {}, 'Novo'))),
      ...r.achievements.map((a) => el('div', { class: 'gain rise' }, icon('check'), el('span', {}, a.name), el('span', { class: 'num' }, `+${a.reward}`))),
    ];
    const where = s.won ? `Atravessaste os três mundos em ${duration(s.seconds)}.` : `${stageInfo(s.stage).biome.name}, nível ${s.stage + 1} de ${TOTAL_STAGES}.`;
    this.open('result', 'result', () => this.host.menu(),
      el('h2', { class: 'rise', 'data-id': 'outcome' }, s.won ? 'A fenda abriu-se' : 'A luz apagou-se'), el('p', { class: 'where rise' }, where),
      el('p', { class: 'label rise' }, r.newBest ? 'Novo recorde' : 'Pontuação'), el('p', { class: 'big num rise' }, fmt(s.score)),
      el('div', { class: 'fill scroll', tabindex: 0 },
        el('dl', { class: 'figures rise' },
          ...([['Blocos', fmt(s.totals.bricks)], ['Maior combo', fmt(s.totals.bestCombo)], ['Ressaltos perfeitos', fmt(s.totals.perfects)], ['Tempo', duration(s.seconds)]] as const)
            .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', { class: 'num' }, v)))),
        el('div', { class: 'gain rise', style: 'margin-top:14px;font-size:19px' }, icon('shard'), el('span', {}, 'Fragmentos'), el('span', { class: 'num', 'data-id': 'earned' }, `+${fmt(r.shards)}`)),
        ...gains),
      el('div', { class: 'stack rise' },
        el('button', { class: 'btn', 'data-id': 'again', click: () => this.host.play() }, 'Jogar outra vez'),
        el('button', { class: 'link', 'data-id': 'to-menu', click: () => this.host.menu() }, 'Menu')));
  }

  // ───────────────────────── parts

  private tabs<T extends string>(items: readonly (readonly [T, string])[], active: T, pick: (id: T) => void): HTMLElement {
    return el('div', { class: 'tabs', role: 'tablist' }, items.map(([id, name]) => el('button', {
      role: 'tab', 'aria-selected': String(id === active), 'data-id': `tab-${id}`, click: () => { if (id !== active) pick(id); },
    }, name)));
  }
  /** Destructive actions need a second tap on the same button, which now says what will happen */
  private confirmButton(cls: string, id: string, label: string, confirm: string, run: () => void): HTMLElement {
    let armed = 0;
    const b = el('button', { class: cls, 'data-id': id, click: () => {
      if (armed) { clearTimeout(armed); armed = 0; run(); return; }
      b.className = 'btn danger';
      b.textContent = confirm;
      armed = window.setTimeout(() => { armed = 0; b.className = cls; b.textContent = label; }, 3200);
    } }, label);
    return b;
  }
}
