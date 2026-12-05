import { expect, test } from "@playwright/test";

const ROUTES = [
  "/escala",
  "/periodo",
  "/equipe",
  "/modelos",
  "/publicar",
  "/publicacoes",
  "/ferramentas",
];

test("every tab uses the same centered page frame", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let frame: { x: number; width: number } | null = null;

  for (const route of ROUTES) {
    await page.goto(route);
    const container = page.locator("[data-page-container]");
    await expect(container).toBeVisible();

    const box = await container.boundingBox();
    expect(box, route).not.toBeNull();

    const padding = await container.evaluate((el) => {
      const style = getComputedStyle(el);
      return { left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) };
    });
    expect(padding.left, route).toBeGreaterThanOrEqual(16);
    expect(padding.right, route).toBeGreaterThanOrEqual(16);

    const rightMargin = 1440 - (box!.x + box!.width);
    expect(Math.abs(box!.x - rightMargin), `${route} centered`).toBeLessThanOrEqual(1);

    if (frame) {
      expect(box!.x, `${route} left edge`).toBeCloseTo(frame.x, 0);
      expect(box!.width, `${route} width`).toBeCloseTo(frame.width, 0);
    } else {
      frame = { x: box!.x, width: box!.width };
    }
  }
});
