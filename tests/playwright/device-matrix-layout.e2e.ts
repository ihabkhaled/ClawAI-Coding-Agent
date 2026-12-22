import { expect, test } from '@playwright/test';

import {
  controlSelector,
  measureContrast,
  prepare,
  viewports,
  type Direction,
  type Theme,
} from './matrix-helpers';

const directions: Direction[] = ['ltr', 'rtl'];
const themes: Theme[] = ['dark', 'light'];

for (const viewport of viewports) {
  for (const direction of directions) {
    for (const theme of themes) {
      test(`layout ${viewport.label} ${direction} ${theme}: no overflow, reachable, sized, contrast`, async ({
        page,
      }) => {
        await prepare(page, viewport, direction, theme);

        const overflow = await page.evaluate(() => ({
          client: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
        }));
        expect(overflow.scroll, 'document scrollWidth').toBeLessThanOrEqual(overflow.client);
        expect(overflow.body, 'body scrollWidth').toBeLessThanOrEqual(overflow.client);

        const controls = await page.evaluate((selector) => {
          const found: { name: string; x: number; right: number; w: number; h: number }[] = [];
          document.querySelectorAll(selector).forEach((element) => {
            const box = element.getBoundingClientRect();
            if (box.width === 0 && box.height === 0) {
              return;
            }
            found.push({
              name: element.id || element.className,
              x: box.left,
              right: box.right,
              w: box.width,
              h: box.height,
            });
          });
          return found;
        }, controlSelector);
        expect(controls.length).toBeGreaterThanOrEqual(8);
        for (const control of controls) {
          expect(control.x, `${control.name} left edge`).toBeGreaterThanOrEqual(-0.5);
          expect(control.right, `${control.name} right edge`).toBeLessThanOrEqual(
            viewport.width + 0.5,
          );
          expect(control.w, `${control.name} width`).toBeGreaterThanOrEqual(24);
          expect(control.h, `${control.name} height`).toBeGreaterThanOrEqual(24);
        }

        for (const row of await measureContrast(page)) {
          expect(row.ratio, `contrast ${row.name}`).toBeGreaterThanOrEqual(4.5);
        }

        // The licence keeps the copyright notice on screen at every size (docs/adr/0013).
        const notice = page.locator('main > .copyright-line .copyright-notice');
        await expect(notice).toBeInViewport({ ratio: 1 });
        // On a short panel the composer outgrows its row and would paint over a line below it.
        const uncovered = await notice.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return top !== null && element.contains(top);
        });
        expect(uncovered, 'nothing covers the notice').toBe(true);
        expect((await notice.boundingBox())?.height, 'notice height').toBeGreaterThanOrEqual(24);
        for (const row of await measureContrast(page, '.copyright-notice')) {
          expect(row.ratio, `contrast ${row.name}`).toBeGreaterThanOrEqual(4.5);
        }

        await page.screenshot({
          path: `test-results/device-matrix/${viewport.label}-${direction}-${theme}.png`,
        });
      });
    }
  }
}
