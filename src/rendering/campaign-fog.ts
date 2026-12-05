import { createRaster } from './canvas2d/map-view';
import type { WorldManifest } from './types';

export const CAMPAIGN_FOG_TINT = [48, 47, 45] as const;
const HIDDEN_OPACITY = 0.4;
const CONTACT_OPACITY = 0.3;
const MAX_MASK_WIDTH = 2048;

export interface VisionCircle {
  x: number;
  z: number;
  inner: number;
  outer: number;
}

/** One reusable world-space mask for both renderers. Territory is rasterized
 * only when a capture or a vision agreement changes which provinces are clear. */
export class CampaignFog {
  readonly width: number;
  readonly height: number;
  private countries: ReadonlySet<number> | null = null;
  private circles: readonly VisionCircle[] = [];
  private mask?: CanvasRenderingContext2D;
  private territory?: CanvasRenderingContext2D;
  private territoryAlpha?: ImageData;
  private provinceSamples?: Uint16Array;
  private dirty = false;
  private territoryDirty = false;

  constructor(
    private readonly world: WorldManifest['world'],
    private readonly field: WorldManifest['fields']['provinceIds'],
    private readonly provinceData: Uint16Array,
    private readonly owners: Uint32Array,
  ) {
    this.width = Math.min(field.width, MAX_MASK_WIDTH);
    this.height = Math.round(field.height * this.width / field.width);
  }

  get image(): HTMLCanvasElement | undefined { return this.mask?.canvas; }
  get active(): boolean { return this.countries !== null; }

  setCoverage(countryIds: readonly number[] | null | undefined, circles: readonly VisionCircle[]): void {
    if (!countryIds) {
      if (this.countries) this.dirty = true;
      this.countries = null;
      this.circles = [];
      return;
    }
    if (!this.countries || countryIds.length !== this.countries.size || countryIds.some(id => !this.countries?.has(id))) {
      this.countries = new Set(countryIds);
      this.territoryDirty = this.dirty = true;
    }
    if (circles.length !== this.circles.length || circles.some(({ x, z, inner, outer }, index) => {
      const previous = this.circles[index];
      return x !== previous.x || z !== previous.z || inner !== previous.inner || outer !== previous.outer;
    })) {
      this.circles = circles;
      this.dirty = true;
    }
  }

  ownershipChanged(changes: ReadonlyArray<{ previousCountryId: number; countryId: number }>): void {
    const countries = this.countries;
    if (countries && changes.some(change => countries.has(change.previousCountryId) !== countries.has(change.countryId))) {
      this.territoryDirty = this.dirty = true;
    }
  }

  flush(): boolean {
    if (!this.dirty) return false;
    this.dirty = false;
    const ctx = this.mask ??= createRaster(this.width, this.height);
    ctx.clearRect(0, 0, this.width, this.height);
    if (!this.countries) return true;
    if (this.territoryDirty) this.rebuildTerritory(this.countries);

    // The contact shade is painted behind the unknown shade. Erasing the
    // union of the outer circles first avoids dark seams between overlapping eyes.
    ctx.fillStyle = `rgba(${CAMPAIGN_FOG_TINT.join(',')}, ${(HIDDEN_OPACITY - CONTACT_OPACITY) / (1 - CONTACT_OPACITY)})`;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = 'destination-out';
    this.clearCircles(ctx, 'outer');
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = `rgba(${CAMPAIGN_FOG_TINT.join(',')}, ${CONTACT_OPACITY})`;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = 'destination-out';
    this.clearCircles(ctx, 'inner');
    if (this.territory) ctx.drawImage(this.territory.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return true;
  }

  private clearCircles(ctx: CanvasRenderingContext2D, tier: 'inner' | 'outer'): void {
    if (!this.circles.length) return;
    const { width, height, wrapX } = this.world;
    ctx.save();
    ctx.scale(this.width / width, this.height / height);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    for (const circle of this.circles) {
      const radius = circle[tier];
      if (radius <= 0) continue;
      const x = wrapX ? ((circle.x % width) + width) % width : circle.x;
      appendDisk(ctx, x, circle.z, radius);
      if (wrapX && x < radius) appendDisk(ctx, x + width, circle.z, radius);
      if (wrapX && x + radius > width) appendDisk(ctx, x - width, circle.z, radius);
    }
    ctx.fill();
    ctx.restore();
  }

  private rebuildTerritory(countries: ReadonlySet<number>): void {
    const ctx = this.territory ??= createRaster(this.width, this.height);
    const alpha = this.territoryAlpha ??= ctx.createImageData(this.width, this.height);
    const samples = this.provinceSamples ??= this.sampleProvinces();
    const visibleProvinces = Uint8Array.from(this.owners, owner => countries.has(owner) ? 255 : 0);
    for (let i = 0; i < samples.length; i++) {
      const provinceId = samples[i];
      alpha.data[i * 4 + 3] = provinceId === 0 ? 0 : visibleProvinces[provinceId];
    }
    ctx.putImageData(alpha, 0, 0);
    this.territoryDirty = false;
  }

  private sampleProvinces(): Uint16Array {
    const samples = new Uint16Array(this.width * this.height);
    const stepX = this.field.width / this.width;
    const stepY = this.field.height / this.height;
    for (let y = 0; y < this.height; y++) {
      const row = Math.floor((y + 0.5) * stepY) * this.field.width;
      for (let x = 0; x < this.width; x++) {
        samples[y * this.width + x] = this.provinceData[row + Math.floor((x + 0.5) * stepX)];
      }
    }
    return samples;
  }
}

function appendDisk(ctx: CanvasRenderingContext2D, x: number, z: number, radius: number): void {
  ctx.moveTo(x + radius, z);
  ctx.arc(x, z, radius, 0, Math.PI * 2);
}
