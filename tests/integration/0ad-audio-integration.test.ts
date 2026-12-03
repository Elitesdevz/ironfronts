import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const audio = readFileSync(path.join(root, 'src/audio/engine/audio-manager.ts'), 'utf8');
const selection = readFileSync(path.join(root, 'src/app/selection.ts'), 'utf8');
const combat = readFileSync(path.join(root, 'src/app/army-presentation.ts'), 'utf8');
const sfx = path.join(root, 'public/audio/sfx');

describe('0 A.D. audio integration', () => {
  it('routes selection and movement through the UI volume bus', () => {
    expect(audio).toContain("select: '/audio/sfx/0ad-army-select.ogg'");
    expect(audio).toContain("move: '/audio/sfx/0ad-move-order.ogg'");
    expect(selection).toContain("audio.playUiCue('select')");
    expect(selection).toContain("audio.playUiCue('move')");
  });

  it('plays the selection cue when a newly selected city changes', () => {
    const start = selection.indexOf('function selectProvince(');
    const provinceSelection = selection.slice(start, selection.indexOf('const typingInField', start));

    expect(provinceSelection).toContain('const isNewProvinceSelection = info.id !== selectedProvinceId;');
    expect(provinceSelection).toContain("if (isNewProvinceSelection) void audio.playUiCue('select');");
  });
  it('plays the licensed close-battle cue through the SFX bus', () => {
    expect(audio).toContain("'close-battle': { url: '/audio/sfx/0ad-close-battle.ogg'");
    expect(combat).toContain("audio.playEffectCue('close-battle')");
    expect(audio).not.toMatch(/victory|defeat/i);
    expect(combat).not.toMatch(/campaignOutcomeShown|playEffectCue\(won/);
  });

  it('ships real Ogg files and attribution with the game', () => {
    for (const name of ['0ad-army-select.ogg', '0ad-move-order.ogg', '0ad-close-battle.ogg']) {
      const file = path.join(sfx, name);
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file).subarray(0, 4).toString('ascii')).toBe('OggS');
    }
    expect(readFileSync(path.join(sfx, '0ad-AUDIO-CREDITS.txt'), 'utf8')).toContain('Wildfire Games');
    expect(existsSync(path.join(sfx, '0ad-AUDIO-LICENSE.txt'))).toBe(true);
  });
});
