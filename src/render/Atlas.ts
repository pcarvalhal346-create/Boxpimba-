import * as THREE from 'three';

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** trim offset inside the logical cell */
  ox: number;
  oy: number;
  cw: number;
  ch: number;
  pvx: number;
  pvy: number;
}
export interface AtlasAnim {
  frames: [string, number][];
  loop?: boolean;
}
export interface Atlas {
  id: string;
  texture: THREE.Texture;
  width: number;
  height: number;
  frames: Record<string, AtlasFrame>;
  anims: Record<string, AtlasAnim>;
}

interface AtlasJson {
  id: string;
  image: string;
  size: [number, number];
  frames: Record<string, AtlasFrame>;
  anims?: Record<string, AtlasAnim>;
}

// Vite resolves every atlas at build time (hashed names => SW precache friendly).
const jsons = import.meta.glob<AtlasJson>('../../assets/atlases/*.json', { eager: true, import: 'default' });
const pngs = import.meta.glob<string>('../../assets/atlases/*.png', { eager: true, import: 'default', query: '?url' });

export function atlasIds(): string[] {
  return Object.values(jsons).map((j) => j.id);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${url}`));
    img.src = url;
  });
}

/** AssetManager for textures (CLAUDE.md XI): keeps sources so textures can be rebuilt after context loss. */
export class AtlasStore {
  private readonly atlases = new Map<string, Atlas>();
  private readonly images = new Map<string, HTMLImageElement>();

  async loadAll(onProgress?: (done: number, total: number) => void): Promise<void> {
    const entries = Object.entries(jsons);
    let done = 0;
    await Promise.all(
      entries.map(async ([path, json]) => {
        const pngPath = path.replace(/\.json$/, '.png');
        const url = pngs[pngPath];
        if (!url) throw new Error(`atlas image missing for ${path}`);
        const img = await loadImage(url);
        this.images.set(json.id, img);
        this.atlases.set(json.id, {
          id: json.id,
          texture: makeTexture(img),
          width: json.size[0],
          height: json.size[1],
          frames: json.frames,
          anims: json.anims ?? {},
        });
        onProgress?.(++done, entries.length);
      }),
    );
  }

  get(id: string): Atlas {
    const a = this.atlases.get(id);
    if (!a) throw new Error(`atlas ${id} not loaded`);
    return a;
  }

  imageUrl(id: string): string | undefined {
    return this.images.get(id)?.src;
  }

  /** after webglcontextrestored: re-upload every texture from the kept images */
  restore(): void {
    for (const a of this.atlases.values()) a.texture.needsUpdate = true;
  }
}

function makeTexture(img: HTMLImageElement): THREE.Texture {
  const t = new THREE.Texture(img);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  // no colour management: palette values go to the screen untouched (8-bit flat colours)
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}
