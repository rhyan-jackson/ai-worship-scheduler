import { expect, test } from "@playwright/test";

const OUT = "../out/review/latest";

test("review packet screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Resolver" }).click();
  await expect(page.getByText(/Escala resolvida em/)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/01-escala-1440.png` });

  const filled = page.locator('button[title]:not([title="Vaga aberta"])').first();
  await filled.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/02-inspetor-1440.png` });
  await page.getByRole("button", { name: "Fechar" }).first().click();

  for (const [route, file] of [
    ["/periodo", "03-periodo-1440.png"],
    ["/equipe", "04-equipe-1440.png"],
    ["/modelos", "05-modelos-1440.png"],
    ["/publicacoes", "06-publicacoes-1440.png"],
    ["/ferramentas", "07-ferramentas-1440.png"],
  ]) {
    await page.goto(route);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${file}` });
  }

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/08-escala-1024.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/09-mobile-390.png` });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Publicar" }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/10-publicar-1440.png` });
});
