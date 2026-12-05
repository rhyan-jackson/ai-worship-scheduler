import { expect, test } from "@playwright/test";

test("mobile is read-only", async ({ page }, testInfo) => {
  await page.goto("/escala");
  await expect(page.getByText("Modo leitura no celular")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resolver" })).toHaveCount(0);
  await page.goto("/publicar");
  await expect(page.getByRole("button", { name: "Publicar", exact: true })).toHaveCount(0);
  await page.goto("/escala");

  const cell = page.locator("td button").first();
  if ((await cell.count()) > 0) {
    await expect(cell).toBeDisabled();
  }
  await page.screenshot({ path: testInfo.outputPath("mobile.png") });
});
