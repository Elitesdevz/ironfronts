import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCatalogPresentation } from '../../../src/app/catalog-presentation';
import type { RemoteGameSession } from '../../../src/client/remote-session';

const root = process.cwd();
const gameUi = readFileSync(path.join(root, 'src/ui/shell/province-panel.ts'), 'utf8');
const mainTs = readFileSync(path.join(root, 'src/app/selection-views.ts'), 'utf8');

describe('province production and construction', () => {
  it('uses dedicated production pictograms and facility icons in the picker', () => {
    expect(gameUi).toContain("const icon = mode === 'build' ? FACILITY_ICON[option.id] : UNIT_PRODUCTION_ICON[family];");
    expect(gameUi).toContain("createIcon(icon, 'ifg-province-picker__thumb')");
  });

  it('uses the relevant speed and facility throughput for each queue ETA', () => {
    const session = { speedFor: (track: string) => track === 'training' ? 10 : 2 } as RemoteGameSession;
    const { orderEtaSeconds } = createCatalogPresentation(session);
    const order = { totalWork: 22, progressWork: 2, workRate: 2 };
    expect(orderEtaSeconds(order, 'training')).toBe(3_600);
    expect(orderEtaSeconds(order, 'construction')).toBe(18_000);
  });

  it('disables province actions while intent is pending and uses server affordability', () => {
    expect(gameUi).toContain("selected.commandPending === true || !option.affordable || !option.available");
    expect(gameUi).toContain("trainCommand.button.disabled = pending || prod.length === 0");
    expect(gameUi).toContain("buildCommand.button.disabled = pending || buildable.length === 0");
    expect(mainTs).toContain('session.productionOptions(provinceId)');
    expect(mainTs).toContain('commandPending: session.pendingForProvince(provinceId)');
  });
});
