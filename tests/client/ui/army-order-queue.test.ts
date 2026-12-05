import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const bootstrap = readFileSync(path.join(process.cwd(), 'src/app/selection.ts'), 'utf8');
const protocol = readFileSync(path.join(process.cwd(), 'packages/protocol/src/projection.ts'), 'utf8');

describe('map attack targeting and Shift order queue', () => {
  it('lets fleets and artillery choose armies at city centres while capture orders retain province targeting', () => {
    const helper = bootstrap.slice(
      bootstrap.indexOf('function attackOrderAt('),
      bootstrap.indexOf('function flashAttackTarget('),
    );
    expect(helper).toMatch(/domain === 'naval'[\s\S]*kind: 'attackArmy'[\s\S]*pickProvinceCenterAt/);
    expect(helper).toMatch(/category === 'artillery'[\s\S]*kind: 'attackArmy'[\s\S]*pickProvinceCenterAt/);
    expect(helper.indexOf('pickProvinceCenterAt')).toBeLessThan(helper.indexOf("if (targetArmyId) return"));
    expect(helper).toContain("kind: 'attackProvince', provinceId: centerProvinceId");
  });

  it('queues typed move, province-attack, and army-attack orders', () => {
    expect(protocol).toContain("| { kind: 'move'; x: number; z: number }");
    expect(protocol).toContain("| { kind: 'attackProvince'; provinceId: number; x: number; z: number }");
    expect(protocol).toContain("| { kind: 'attackArmy'; targetArmyId: string }");
    expect(bootstrap).toMatch(/const queuedMode = shiftKey && selectedArmyId && session\.ownsArmy\(selectedArmyId\)\s*&& \(targetingMode === 'move' \|\| targetingMode === 'attack'\) \? targetingMode : undefined/);
    expect(bootstrap).toContain('session.queueArmyOrder(selectedArmyId, queued)');
    expect(bootstrap).not.toContain('armyWaypointQueues');
  });
});
