import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';

const root = process.cwd();
const iconsSrc = readFileSync(path.join(root, 'src/ui/icons.ts'), 'utf8');
const credits = readFileSync(path.join(root, 'CREDITS.md'), 'utf8');

describe('HUD art and third-party notices', () => {
  it('loads HUD raster icons from the Ironfronts artwork directory', () => {
    expect(iconsSrc).not.toContain('icons/0ad/');
    expect(existsSync(path.join(root, 'src/ui/assets/icons/0ad'))).toBe(false);
    const stems = new Set([...iconsSrc.matchAll(/\bironfrontsPng\('([^']+)'\)/g)].map(match => match[1]));
    for (const stem of stems) {
      const file = path.join(root, 'src/ui/assets/icons/ironfronts', `${stem}.png`);
      expect(existsSync(file), `${stem}.png missing`).toBe(true);
    }
  });

  it('ships 32 px cursor art with transparent margins', () => {
    for (const cursor of ['action-attack.png', 'cursor-no.png', 'cursor-rally.png']) {
      const png = PNG.sync.read(readFileSync(path.join(root, 'public/cursors', cursor)));
      expect([png.width, png.height]).toEqual([32, 32]);
      expect(png.data[3]).toBe(0);
    }
  });

  it('retains the upstream source and license for the attack alert sound', () => {
    const notice = 'public/audio/sfx/0ad-AUDIO-CREDITS.txt';
    const license = 'public/audio/sfx/0ad-AUDIO-LICENSE.txt';
    expect(credits).toContain(notice);
    expect(credits).toContain(license);
    expect(readFileSync(path.join(root, notice), 'utf8')).toContain('interface/alarm/alarmattackunit_1.ogg');
  });
});
