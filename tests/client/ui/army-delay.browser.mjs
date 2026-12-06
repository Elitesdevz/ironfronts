// Run with the local Vite server active: node tests/client/ui/army-delay.browser.mjs
import assert from 'node:assert/strict';
import { launchCheckPage } from '../../../scripts/qa/browser.mjs';

const origin = process.env.IRONFRONTS_PREVIEW_URL ?? 'http://127.0.0.1:5173';
const { browser, page, errors } = await launchCheckPage({ width: 375, height: 740 });

try {
  await page.route('**/army-delay-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><link rel="stylesheet" href="/src/ui/game-ui.css?direct"><section class="ifg-army-panel"></section>',
  }));
  await page.goto(`${origin}/army-delay-test`);
  await page.evaluate(async () => {
    const { DEMO_ARMY, renderSelectedArmyPanel } = await import('/src/ui/army.ts');
    const { showArmyDelayDialog } = await import('/src/ui/army-delay-dialog.ts');
    const minute = 60_000;
    const start = new Date(2026, 11, 5, 23, 50).getTime();
    const host = document.querySelector('.ifg-army-panel');
    let elapsed = 0;
    let fresh = true;
    const submissions = [];
    window.delayTest = {
      advance(ms) { elapsed += ms; },
      disconnect() { fresh = false; },
      submissions,
      arm() { render(true); },
    };

    function render(canDelay) {
      renderSelectedArmyPanel(host, { ...DEMO_ARMY, own: true, canDelay, delayDisabledReason: 'Issue a movement order first.' },
        command => {
          if (command !== 'delay') return;
          showArmyDelayDialog({
            signal: new AbortController().signal,
            read: () => ({ now: start + elapsed, fresh, rows: [
              { id: 'a', name: 'First Army', orderSerial: 1, destination: 'Paris', travelMs: 20 * minute - elapsed * 0.8 },
              { id: 'b', name: 'Second Army', orderSerial: 2, destination: 'Calais', travelMs: 10 * minute - elapsed },
              { id: 'c', name: 'Reserve', reason: 'Issue a movement order first.' },
            ] }),
            submit: async (orders, schedule) => { submissions.push({ orders, schedule }); return { ok: true }; },
          });
        });
    }

    render(false);
  });

  const command = page.getByRole('button', { name: 'Delay', exact: true });
  assert(await command.isDisabled());
  await command.hover();
  await page.getByRole('tooltip').getByText('Issue a movement order first.').waitFor();
  await page.evaluate(() => window.delayTest.arm());
  assert.deepEqual(await page.locator('.ifg-army-panel__commands--primary button').evaluateAll(
    buttons => buttons.map(button => button.getAttribute('aria-label')),
  ), ['Move', 'Attack', 'Delay', 'Retreat', 'Split', 'Stop', 'Upgrade']);
  await command.click();

  const dialog = page.getByRole('dialog', { name: 'Delay movement' });
  const slider = dialog.getByRole('slider');
  const minutes = dialog.getByLabel('Minutes', { exact: true });
  const date = dialog.getByLabel('Date', { exact: true });
  const time = dialog.getByLabel('Time (24h)');
  const confirm = dialog.getByRole('button', { name: 'Confirm delay' });
  await dialog.getByText(/3 armies selected.*2 eligible/).waitFor();
  assert(await dialog.getByRole('button', { name: 'Synchronize arrival' }).isEnabled());
  assert(await dialog.getByRole('button', { name: 'Resume now' }).isHidden());
  assert.equal(await dialog.locator('.ifg-delay-dialog__labels .is-wait').nth(1).textContent(), 'Wait 10m');
  await minutes.fill('30');
  assert.equal(await slider.inputValue(), '30');
  assert.equal(await date.inputValue(), '2026-12-06');
  assert.equal(await time.inputValue(), '00:40');
  await slider.evaluate(input => {
    input.focus();
    input.value = '15';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await minutes.inputValue(), '15');
  assert.equal(await time.inputValue(), '00:25');
  await time.fill('00:05');
  assert(await confirm.isDisabled());
  await dialog.getByText(/earliest possible arrival/).waitFor();
  await time.fill('00:35');
  assert(await confirm.isEnabled());
  assert.equal(await slider.inputValue(), '25');
  await page.evaluate(() => window.delayTest.advance(5 * 60_000));
  await page.waitForFunction(() => document.querySelector('.ifg-delay-dialog input[type="range"]').value === '24');
  assert.equal(await time.inputValue(), '00:35');
  assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
  await confirm.click();
  assert.deepEqual(await page.evaluate(() => window.delayTest.submissions.map(({ orders, schedule }) =>
    [orders.map(order => order.armyId), schedule.kind, new Date(schedule.arrivalEpochMs).getDate()])),
  [[['a', 'b'], 'arrival', 6]]);
  await command.click();
  await page.evaluate(() => window.delayTest.disconnect());
  await dialog.getByText('Waiting for an update from the game server.').waitFor();
  assert(await dialog.getByRole('button', { name: 'Synchronize arrival' }).isDisabled());
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.evaluate(() => window.delayTest.submissions.length), 1);
  const gameErrors = errors.filter(error => !error.startsWith('console: [vite] failed to connect to websocket')
    && !/^console: WebSocket connection to 'ws:\/\/[^']+\/?\?token=/.test(error));
  assert.deepEqual(gameErrors, []);
  console.log('Delay command and live scheduling dialog passed browser checks.');
} finally {
  await browser.close();
}
