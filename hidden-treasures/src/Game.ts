import * as THREE from 'three';
import { Sound } from './audio/Sound';
import { Particles } from './core/Particles';
import { Rng, clamp, damp } from './core/math';
import { beepInterval, centred, depthEstimate, read, type DetectorStats, type Reading } from './detection/detection';
import { Digging, HOLE_R, type Hole } from './digging/Digging';
import { Economy, type TrackId } from './economy/upgrades';
import { Inventory, type Item, type Place } from './inventory/Inventory';
import { Controls, type Command } from './player/Controls';
import { Player } from './player/Player';
import { SAVE_KEY, readStorage, writeStorage, type SaveData, type Settings } from './save/save';
import { Detector, type Rig } from './tools/Detector';
import { Shovel } from './tools/Shovel';
import { METALS, byId } from './treasures/catalog';
import { setReflections } from './treasures/models';
import { Showcase, studioEnv } from './treasures/Showcase';
import { Spawner } from './treasures/spawner';
import { UI, type PanelId, type UiHost } from './ui/UI';
import { Cabin, STATION_LABEL, type Station } from './world/Cabin';
import { START, inland, zoneAt } from './world/layout';
import { World } from './world/World';

type Mode = 'title' | 'play' | 'panel' | 'inspect';
const STEP = 1 / 60;
const STROKE = 1.05;
const DIG_REACH = 3;

const GUIDE = [
  'Anda com <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> e olha com o rato. Segue o passadiço em direção ao mar.',
  'Há qualquer coisa enterrada perto da <b>estaca de fita azul</b>, à direita do passadiço. Quanto mais perto a bobina, mais depressa apita o detetor.',
  'Carrega no botão do rato para manter a bobina à tua frente. Quando o sinal for mais forte, carrega em <kbd>E</kbd> para marcar o sítio.',
  'Muda para a pá com <kbd>2</kbd>, aponta à bandeira e mantém o botão do rato carregado para escavar.',
  'Lá está! Aponta ao objeto e carrega em <kbd>E</kbd> para o apanhar.',
  'Leva os achados à cabana das riscas, ao cimo do passadiço. Podes vender, restaurar, guardar ou expor.',
];
const GUIDE_TOUCH = [
  'Arrasta o lado esquerdo do ecrã para andar e o direito para olhar. Segue o passadiço em direção ao mar.',
  GUIDE[1]!,
  'Mantém <b>Fixar</b> carregado para segurar a bobina à tua frente. Quando o sinal for mais forte, toca em <b>Usar</b> para marcar o sítio.',
  'Toca em <b>Trocar</b> para pegar na pá, aponta à bandeira e mantém <b>Escavar</b> carregado.',
  'Lá está! Aponta ao objeto e toca em <b>Usar</b> para o apanhar.',
  GUIDE[5]!,
];

export class Game implements UiHost {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(66, 1, 0.05, 900);
  readonly world: World;
  readonly player: Player;
  readonly controls: Controls;
  readonly sound = new Sound();
  readonly eco = new Economy();
  readonly inv = new Inventory(() => this.eco.value('mochila'));
  readonly spawner: Spawner;
  readonly digging: Digging;
  readonly detector = new Detector();
  readonly shovel = new Shovel();
  readonly showcase: Showcase;
  settings: Settings;
  mode: Mode = 'title';
  tool = 0;
  reading: Reading = { strength: 0, target: null };
  flag: THREE.Vector3 | null = null;
  guide = 0;
  /** rolling average, milliseconds */
  frameMs = 16;

  private readonly ui: UI;
  private readonly fx = new Particles();
  private readonly marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly flagMesh: THREE.Group;
  private readonly ray = new THREE.Raycaster();
  private readonly aim = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly lookDelta = { x: 0, y: 0 };
  private readonly moveInput = { x: 0, z: 0, run: false };
  private readonly rig: Rig;
  private aimed = false;
  private problem: string | null = null;
  private station: Station | null = null;
  private found: Hole | null = null;
  private stroke: number | null = null;
  private struck = false;
  private soil = '#e6cd98';
  private smooth = 0;
  private centre = 0;
  private nearT = 0;
  private shaken = 0;
  private jitter = 0;
  private jitterT = 0;
  private beepT = 0;
  private flash = 0;
  private depthShown: number | null = null;
  private zoneId = '';
  private zoneT = 0;
  private indoors = 0;
  private acc = 0;
  private last = 0;
  private time = 0;
  private saveT = 0;
  private walked = 0;
  private item: Item | null = null;
  private cleaning = 0;
  private cleanFrom = 0;
  private brushT = 0;
  private ratio: number;
  private slow = 0;
  private wiped = false;
  private readonly touchy = matchMedia('(pointer: coarse)').matches;

  constructor(private readonly canvas: HTMLCanvasElement, uiRoot: HTMLElement, seed = 1701) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.12;
    r.autoClear = false;
    r.info.autoReset = false;
    this.ratio = Math.min(devicePixelRatio, this.touchy ? 1.5 : 2);

    setReflections(studioEnv(r));
    this.world = new World(this.touchy ? 1024 : 2048);
    this.showcase = new Showcase(r);
    this.player = new Player(this.world);
    this.controls = new Controls(canvas);
    this.digging = new Digging(this.world.terrain);

    const save = readStorage();
    this.settings = save.settings;
    this.eco.money = save.money;
    this.eco.levels = save.levels;
    this.inv.load(save.items, save.book, save.log);
    this.guide = save.guide;
    this.spawner = new Spawner(new Rng(save.buried.length ? Date.now() | 0 : seed), this.world.buriable);
    const first = this.firstFind();
    if (save.buried.length) this.spawner.restore(save.buried);
    else {
      this.spawner.add(byId('meia-vela'), first.x, first.z, 0.24);
    }
    this.spawner.fill();
    if (save.player) this.player.spawn(save.player.x, save.player.z, save.player.yaw);
    else this.player.spawn(START.x, START.z, START.yaw);

    this.marker = new THREE.Mesh(new THREE.RingGeometry(HOLE_R * 0.86, HOLE_R, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff6e0', transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.flagMesh = this.makeFlag('#cf5a45', 0.52);
    this.flagMesh.visible = false;
    const stake = this.makeFlag('#2f6690', 0.95);
    stake.position.set(first.x + 0.75, this.world.terrain.height(first.x + 0.75, first.z + 0.35), first.z + 0.35);
    this.world.scene.add(this.camera, this.digging.group, this.fx.mesh, this.marker, this.flagMesh, stake, this.shovel.group);
    this.detector.addTo(this.world.scene);
    this.world.cabin.display(this.inv.items.estante);

    this.rig = { eye: this.camera.position, yaw: 0, pitch: 0, dt: 0, time: 0, walk: 0, spread: 1, ground: (x, z) => Cabin.floorAt(x, z) ?? this.world.terrain.height(x, z) };
    this.ui = new UI(uiRoot, this);
    this.ui.title(true, save.log.length > 0 || save.guide > 0);
    if (this.touchy) {
      this.controls.touch = true;
      this.ui.touchMode();
    }

    this.player.onStep = () => this.sound.step(this.world.surface(this.player.x, this.player.z), this.moveInput.run);
    this.controls.onCommand = (c) => this.command(c);
    this.controls.onUnlock = () => this.openPanel('pausa');
    this.controls.onLockChange = (on) => this.ui.relock(!on && this.mode === 'play' && !this.controls.dragLook && !this.controls.touch);
    this.controls.onTouch = () => this.ui.touchMode();
    this.inspectorInput();
    addEventListener('resize', () => this.resize());
    addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return this.mode === 'title' ? undefined : this.sound.start();
      this.save();
      this.sound.suspend();
      if (this.mode === 'play') this.openPanel('pausa');
    });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.save();
    });
    this.applySettings();
    this.resize();
    requestAnimationFrame((t) => {
      this.last = t;
      this.frame(t);
      this.ui.fadeIn();
    });
  }

  /** a friendly first target beside the boardwalk */
  private firstFind(): { x: number; z: number } {
    for (let r = 0; r < 12; r += 0.5)
      for (let a = 0; a < 6.28; a += 0.5) {
        const x = -4.6 + Math.cos(a) * r, z = 13.5 + Math.sin(a) * r;
        if (this.world.buriable(x, z) && this.world.buriable(x + 0.8, z + 0.4) && this.world.terrain.slope(x, z) < 0.4) return { x, z };
      }
    return { x: 0, z: 14 };
  }
  private makeFlag(color: string, h: number): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, h, 6), new THREE.MeshLambertMaterial({ color: '#f0dfbd' }));
    pole.position.y = h / 2 - 0.05;
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.27, -0.075), new THREE.Vector2(0, -0.16)]);
    const cloth = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.25 }));
    cloth.position.y = h - 0.06;
    cloth.name = 'cloth';
    g.add(pole, cloth);
    g.traverse((o) => (o.castShadow = true));
    return g;
  }

  // ---- loop -------------------------------------------------------------------------------------
  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (document.hidden) return;
    this.advance(dt);
    // before drawing: resizing the canvas wipes it
    this.adapt(dt);
    this.draw(dt);
  };

  /** one frame of game logic; the tests call it directly to move time along */
  advance(dt: number): void {
    this.time += dt;
    const p = this.player, live = this.mode === 'play';
    if (live) {
      this.controls.look(this.lookDelta);
      p.turn(this.lookDelta.x, this.lookDelta.y);
      this.controls.move(this.moveInput);
      if (this.stroke !== null) this.moveInput.x = this.moveInput.z = 0;
      this.acc += dt;
      const x0 = p.x, z0 = p.z;
      while (this.acc >= STEP) {
        p.step(STEP, this.moveInput.x, this.moveInput.z, this.moveInput.run);
        this.acc -= STEP;
      }
      this.walked += Math.hypot(p.x - x0, p.z - z0);
    } else p.speed = damp(p.speed, 0, 8, dt);
    p.headBob = this.settings.headBob;
    p.crouch = damp(p.crouch, this.stroke !== null ? 1 : 0, 5, dt);

    if (this.mode === 'title') this.titleCamera();
    else p.place(this.camera, this.acc / STEP, this.time);
    this.camera.updateMatrixWorld();
    const eye = this.camera.position;
    this.world.update(this.time, eye);
    const home = this.mode !== 'title' && Cabin.inside(p.x, p.z);
    this.indoors = damp(this.indoors, home ? 1 : 0, 4, dt);
    this.sound.ambience(this.time, dt, inland(eye.x, eye.z), eye.y, this.indoors);

    const g = this.rig;
    g.yaw = p.yaw;
    g.pitch = p.pitch;
    g.dt = dt;
    g.time = this.time;
    g.walk = Math.min(1, p.speed);
    g.spread = clamp(this.camera.aspect / 1.4, 0.3, 1);
    const using = this.mode !== 'title' && !home;
    this.detector.update(g, using && this.tool === 0, live && this.controls.primary);
    if (live) {
      this.look(home);
      this.detect(dt, using && this.tool === 0);
      this.dig(dt, using);
      this.progress(dt, home);
    } else if (this.stroke !== null && this.mode === 'panel') this.stroke = null;
    this.shovel.update(g, using && this.tool === 1, this.stroke, this.stroke === null ? null : this.spot, this.soil);
    this.digging.update(dt, p.x, p.z);
    this.fx.update(dt);
    const cloth = Math.sin(this.time * 3.1) * 0.3 + 0.5;
    for (const f of this.world.scene.children) if (f.type === 'Group') { const c = f.getObjectByName('cloth'); if (c && f.children.length === 2) c.rotation.y = cloth; }
    if (this.mode === 'inspect') this.polish(dt);
  }

  private draw(dt: number): void {
    const r = this.renderer;
    r.info.reset();
    r.clear();
    r.render(this.world.scene, this.camera);
    if (this.showcase.active) this.showcase.render(dt);
  }

  private titleCamera(): void {
    const t = this.time * 0.05, c = this.camera;
    c.position.set(-33 + Math.sin(t) * 2.5, 0, 21 + Math.cos(t * 0.8) * 1.5);
    c.position.y = this.world.terrain.height(c.position.x, c.position.z) + 3.4;
    c.lookAt(2 + Math.sin(t * 0.7) * 3, 4.6, 15);
  }

  /** drops resolution, and then shadow updates, if the machine cannot keep up */
  private adapt(dt: number): void {
    this.frameMs = damp(this.frameMs, dt * 1000, 2, dt);
    this.slow = this.frameMs > 21 ? this.slow + dt : 0;
    if (this.slow < 2) return;
    this.slow = 0;
    if (this.ratio > 0.75) {
      this.ratio = Math.max(0.75, this.ratio * 0.82);
      this.resize();
    }
  }
  private resize(): void {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the coil in view on narrow screens
    this.camera.fov = w / h < 0.8 ? 76 : 66;
    this.camera.updateProjectionMatrix();
  }

  // ---- what the player is looking at ------------------------------------------------------------
  private look(home: boolean): void {
    this.camera.getWorldDirection(this.dir);
    this.ray.set(this.camera.position, this.dir);
    this.ray.far = 2.7;
    this.station = home ? ((this.ray.intersectObjects(this.world.cabin.stations, false)[0]?.object.userData.station as Station | undefined) ?? null) : null;
    this.aimed = !home && this.world.aim(this.camera.position, this.dir, DIG_REACH + 1.2, this.aim);
    this.found = null;
    if (this.aimed) {
      const near = Math.hypot(this.aim.x - this.player.x, this.aim.z - this.player.z) < DIG_REACH;
      const h = this.digging.at(this.aim.x, this.aim.z, 0.9);
      if (h && near && this.digging.exposed(h)) this.found = h;
      // the flag and any open hole attract the aim a little
      if (this.flag && this.flag.distanceTo(this.aim) < 0.7) this.aim.copy(this.flag);
      else if (h) this.aim.set(h.x, h.y, h.z);
      this.aimed = near;
      this.problem = h ? null : this.world.digProblem(this.aim.x, this.aim.z);
    }
    const m = this.marker, on = this.tool === 1 && this.aimed && !this.found && !this.digging.at(this.aim.x, this.aim.z, 0.1);
    m.visible = on;
    if (on) {
      const t = this.world.terrain, e = 0.4, { x, z } = this.aim;
      m.position.set(x, t.height(x, z) + 0.035, z);
      m.quaternion.setFromUnitVectors(UP, nrm.set(t.height(x - e, z) - t.height(x + e, z), 2 * e, t.height(x, z - e) - t.height(x, z + e)).normalize());
      m.material.color.set(this.problem ? '#c9603f' : '#fff6e0');
    }
  }

  private stats(): DetectorStats {
    const e = this.eco;
    return { range: e.value('alcance'), gain: e.value('sensibilidade'), noise: e.value('precisao'), maxDepth: e.value('profundidade') };
  }

  private detect(dt: number, on: boolean): void {
    this.flash = Math.max(0, this.flash - dt * 9);
    if (!on) return void (this.smooth = this.centre = 0);
    if ((this.jitterT -= dt) < 0) {
      this.jitterT = 0.11;
      this.jitter = Math.random() * 2 - 1;
    }
    const s = this.stats(), c = this.detector.coil;
    this.reading = read(this.spawner.buried, c.x, c.z, s, this.jitter);
    const { strength, target } = this.reading;
    this.smooth = damp(this.smooth, strength, strength > this.smooth ? 22 : 9, dt);
    const level = this.eco.value('metais'), metal = target ? METALS[byId(target.def).metal] : null;
    this.centre = centred(this.reading, s);
    const clear = this.centre > 0.35;
    if (clear && target && Math.abs((this.shaken -= dt)) >= 0 && this.shaken <= 0) {
      this.shaken = 0.45;
      this.depthShown = this.centre > 0.55 ? depthEstimate(target, s.noise) : null;
    } else if (!clear) {
      this.depthShown = null;
      this.shaken = 0;
    }
    const id = metal && clear && level > 0 ? metal.id + Math.round(this.jitter * s.noise * 14) : null;
    const label = !target ? 'à escuta' : !clear ? 'sinal fraco' : level === 0 ? 'metal' : level === 1 ? (metal!.family === 'Ferroso' ? 'ferroso' : 'não ferroso') : level === 2 ? metal!.family.toLowerCase() : metal!.name.toLowerCase();
    if (strength > 0) {
      this.beepT -= dt;
      const gap = beepInterval(strength);
      if (this.beepT > gap) this.beepT = gap;
      if (this.beepT <= 0) {
        this.beepT = gap;
        this.flash = 1;
        this.sound.beep(strength, level > 0 && metal ? metal.id : null);
      }
    } else this.beepT = 0;
    this.detector.draw({ strength: this.smooth, depth: this.depthShown, id, label, pinpoint: this.controls.primary }, this.flash);
  }

  private dig(dt: number, using: boolean): void {
    if (this.stroke === null) {
      if (!using || this.tool !== 1 || !this.controls.primary || !this.aimed || this.found) return;
      if (this.problem) return;
      this.stroke = 0;
      this.struck = false;
      this.spot.copy(this.aim);
      this.soil = this.world.soil(this.aim.x, this.aim.z);
      return;
    }
    const before = this.stroke;
    this.stroke += (dt * this.eco.value('pa')) / STROKE;
    const passed = (k: number): boolean => before < k && this.stroke! >= k;
    const open = this.digging.at(this.spot.x, this.spot.z);
    this.spot.y = this.world.terrain.height(this.spot.x, this.spot.z) - (open?.shown ?? 0) * 0.8;
    if (passed(0.24)) {
      this.sound.digIn();
      this.fx.burst(this.spot, 9, this.soil, 1, 1.5, 0.035, 0.6);
    }
    if (this.stroke >= 0.5 && !this.struck) {
      this.struck = true;
      const had = open?.target ?? null;
      const { hole, state } = this.digging.dig(this.spot.x, this.spot.z, this.soil, this.spawner.buried);
      if (this.flag && Math.hypot(this.flag.x - hole.x, this.flag.z - hole.z) < 0.8) this.setFlag(null);
      if (hole.target && (state === 'found' || !had)) this.sound.clink();
      if (state === 'found') this.fx.burst({ x: hole.x, y: hole.y - hole.dug + 0.2, z: hole.z }, 14, '#fff0b8', 0.5, 1.3, 0.02, 1.1, 0.8);
      if (state === 'bottom') this.ui.toast('Aqui não há nada. Experimenta um pouco ao lado.');
    }
    if (passed(0.62)) {
      this.sound.digOut();
      const s = this.player.yaw;
      this.fx.burst({ x: this.spot.x, y: this.spot.y + 0.35, z: this.spot.z }, 26, this.soil, 0.7, 2.1, 0.05, 0.95, 7, Math.cos(s) * 1.5, -Math.sin(s) * 1.5);
    }
    if (this.stroke >= 1) this.stroke = null;
  }

  // ---- progress, prompts ------------------------------------------------------------------------
  private progress(dt: number, home: boolean): void {
    const z = zoneAt(this.player.x, this.player.z), name = home ? 'cabana' : z.id;
    if (name === this.zoneId) this.zoneT = 0;
    else if ((this.zoneT += dt) > 1.2) {
      this.zoneId = name;
      this.zoneT = 0;
      if (home) this.ui.zone('Cabana das Riscas', 'Cheira a sal, a cera e a café.');
      else this.ui.zone(z.name, z.hint);
    }
    if (this.guide === 0 && this.walked > 3) this.guide = 1;
    else if (this.guide === 1 && this.reading.strength > 0.35) this.guide = 2;
    else if (this.guide === 2 && this.flag) this.guide = 3;
    // someone who already knows what to do skips ahead
    if (this.guide < 4 && this.digging.holes.some((h) => this.digging.exposed(h))) this.guide = 4;

    const key = this.controls.touch || this.touchy ? '' : '<kbd>E</kbd>';
    // held for a moment, so the hint does not flicker with every sweep
    this.nearT = this.centre > 0.66 ? 0.5 : this.nearT - dt;
    let prompt = '';
    if (this.station) prompt = `${key} ${STATION_LABEL[this.station]}`;
    else if (this.found) prompt = this.inv.full ? 'A mochila está cheia' : `${key} Apanhar`;
    else if (this.tool === 0 && !home && this.nearT > 0) prompt = `${key} Marcar o sítio`;
    else if (this.tool === 1 && this.aimed && this.problem && this.controls.primary) prompt = this.problem;
    const text = (this.touchy || this.controls.touch ? GUIDE_TOUCH : GUIDE)[this.guide] ?? '';
    const guide = this.controls.dragLook ? text.replace('olha com o rato', 'arrasta com o rato para olhar').replace('Carrega no botão do rato', 'Carrega em <kbd>F</kbd>').replace('o botão do rato', '<kbd>F</kbd>') : text;
    this.ui.hud(this.tool, prompt, guide, this.station || this.found ? 'hot' : '');
    if ((this.saveT += dt) > 20) {
      this.spawner.fill(this.player);
      this.save();
    }
  }

  private setFlag(p: THREE.Vector3 | null): void {
    this.flag = p;
    this.flagMesh.visible = !!p;
    if (p) this.flagMesh.position.copy(p);
  }

  command(c: Command): void {
    if (c === 'escape') {
      if (this.mode === 'play') this.openPanel('pausa');
      else if (this.mode !== 'title') this.close();
      return;
    }
    if (c === 'bag' || c === 'book') {
      if (this.mode === 'play') this.openPanel(c === 'bag' ? 'mochila' : 'diario');
      else if (this.mode === 'panel') this.close();
      return;
    }
    if (this.mode !== 'play' || this.stroke !== null) return;
    if (c === 'interact') this.interact();
    else if (c === 'click') {
      if (this.station) this.interact();
      else if (this.found && this.tool === 1) this.interact();
    } else {
      const t = c === 'tool1' ? 0 : c === 'tool2' ? 1 : 1 - this.tool;
      if (t !== this.tool) this.sound.wood();
      this.tool = t;
    }
  }
  private interact(): void {
    if (this.station) return this.openPanel(this.station);
    if (this.found) return this.pick(this.found);
    if (this.tool !== 0 || Cabin.inside(this.player.x, this.player.z)) return;
    const c = this.detector.coil, why = this.world.digProblem(c.x, c.z);
    if (why) return this.ui.toast(why);
    this.setFlag(new THREE.Vector3(c.x, this.world.terrain.height(c.x, c.z), c.z));
    this.sound.flag();
  }

  private pick(h: Hole): void {
    const b = h.target!, def = byId(b.def);
    const got = this.inv.collect(b.def, b.condition, b.depth, zoneAt(h.x, h.z).name, Date.now());
    if (!got) {
      this.sound.deny();
      return this.ui.toast('A mochila está cheia. O achado espera aqui por ti.');
    }
    this.spawner.take(b.uid);
    this.spawner.fill({ x: h.x, z: h.z });
    this.digging.clear(h);
    if (this.guide < 5) this.guide = 5;
    this.sound.discover(def.rarity);
    this.present(got.item, 'found', got.isNew);
    this.save();
  }

  // ---- panels and inspector ---------------------------------------------------------------------
  private setMode(m: Mode): void {
    this.mode = m;
    this.controls.playing = m === 'play';
    this.ui.showHud(m === 'play');
    if (m === 'play') this.controls.lock();
    else this.controls.unlock();
    this.ui.relock(m === 'play' && !this.controls.locked && !this.controls.dragLook && !this.controls.touch && !this.touchy);
  }
  private openPanel(p: PanelId): void {
    this.setMode('panel');
    if (p === 'pausa') this.sound.click();
    else if (p === 'mochila' || p === 'diario') this.sound.paper();
    else {
      this.sound.wood();
      if (this.guide === 5) this.guide = 6;
    }
    this.ui.open(p);
  }
  private present(i: Item, mode: 'found' | 'view' | 'clean', isNew = false): void {
    this.item = i;
    this.cleaning = mode === 'clean' ? 0 : -1;
    this.cleanFrom = i.condition;
    this.setMode('inspect');
    this.showcase.show(i.def, i.condition, mode === 'found');
    this.ui.inspector(i, mode, isNew);
  }
  journal(): void {
    this.openPanel('diario');
  }
  close(): void {
    if (this.mode === 'inspect') {
      this.showcase.hide();
      this.item = null;
      if (this.ui.leaveInspector()) return void (this.mode = 'panel');
    } else this.ui.shut();
    this.setMode('play');
    this.save();
  }
  private inspectorInput(): void {
    let id = -1, x = 0, y = 0;
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'inspect') return;
      [id, x, y] = [e.pointerId, e.clientX, e.clientY];
      c.setPointerCapture(id);
      this.showcase.grab(true);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || this.mode !== 'inspect') return;
      const dx = e.clientX - x, dy = e.clientY - y;
      [x, y] = [e.clientX, e.clientY];
      this.showcase.drag(dx, dy);
      if (this.cleaning >= 0 && this.cleaning < 1) this.scrub(Math.hypot(dx, dy));
    });
    const up = (): void => {
      id = -1;
      this.showcase.grab(false);
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.mode === 'inspect') this.showcase.wheel(e.deltaY);
    }, { passive: false });
  }
  private scrub(px: number): void {
    const i = this.item!;
    this.cleaning = Math.min(1, this.cleaning + px / 2600);
    if (this.brushT <= 0) {
      this.brushT = 0.09;
      this.sound.brush();
      this.showcase.shine(1);
    }
    if (this.cleaning >= 1) {
      this.inv.restore(i.uid);
      this.showcase.setCondition(i.condition);
      this.showcase.shine(40);
      this.sound.upgrade();
      this.world.cabin.display(this.inv.items.estante);
      this.save();
    } else this.showcase.setCondition(Math.min(1, this.cleanFrom + 0.3 * this.cleaning));
    this.ui.scrub(this.cleaning, i);
  }
  private polish(dt: number): void {
    this.brushT -= dt;
  }

  // ---- UiHost -----------------------------------------------------------------------------------
  thumb(def: string, condition: number): string {
    return this.showcase.thumb(def, condition);
  }
  atCabin(): boolean {
    return Cabin.inside(this.player.x, this.player.z);
  }
  start(): void {
    this.sound.start();
    this.ui.title(false);
    this.setMode('play');
  }
  restart(): void {
    this.wiped = true;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* storage unavailable: reloading is enough */
    }
    location.reload();
  }
  inspect(uid: number, clean: boolean): void {
    const hit = this.inv.find(uid);
    if (hit) this.present(hit.item, clean && !hit.item.restored ? 'clean' : 'view');
    this.sound.click();
  }
  sell(uid: number): void {
    const v = this.inv.sell(uid);
    if (!v) return;
    this.eco.money += v;
    this.sound.coins();
    this.after(`Vendido por ${v} velas`);
  }
  sellMany(uids: readonly number[]): void {
    let sum = 0;
    for (const u of uids) sum += this.inv.sell(u);
    if (!sum) return;
    this.eco.money += sum;
    this.sound.coins();
    this.after(`${uids.length} objetos vendidos por ${sum} velas`);
  }
  move(uid: number, to: Place): void {
    if (!this.inv.move(uid, to)) return this.sound.deny();
    this.sound.wood();
    this.after();
  }
  buy(id: TrackId): void {
    if (!this.eco.buy(id)) return this.sound.deny();
    this.sound.upgrade();
    this.after('Equipamento melhorado');
  }
  private after(msg?: string): void {
    this.world.cabin.display(this.inv.items.estante);
    this.ui.draw();
    if (msg) this.ui.toast(msg);
    this.save();
  }
  hold(on: boolean): void {
    this.controls.hold(on);
  }
  tick(k: 'click' | 'paper' | 'deny'): void {
    this.sound[k]();
  }
  changed(): void {
    this.applySettings();
    this.save();
  }
  private applySettings(): void {
    this.sound.setLevels(this.settings);
    this.controls.sensitivity = clamp(this.settings.sensitivity, 0.2, 3);
  }
  save(): void {
    this.saveT = 0;
    if (this.wiped) return;
    const p = this.player;
    const s: SaveData = { version: 1, money: this.eco.money, levels: this.eco.levels, items: this.inv.items, book: this.inv.book, log: this.inv.log, buried: this.spawner.buried, player: { x: p.x, z: p.z, yaw: p.yaw }, guide: this.guide, settings: this.settings };
    writeStorage(s);
  }
}
const UP = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
