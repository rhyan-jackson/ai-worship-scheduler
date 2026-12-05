import { expect, test } from "@playwright/test";

test("a new install locks schedule and publish until a period exists", async ({ page }) => {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, periods: [] } });
  });

  await page.goto("/escala");
  await expect(page).toHaveURL(/\/periodo$/);
  await expect(page.getByRole("heading", { level: 1, name: "Período" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Criar período" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo período" })).toHaveCount(0);

  const steps = page.getByRole("navigation", { name: "Etapas" });
  await expect(steps.getByRole("button", { name: /Escala/ })).toBeDisabled();
  await expect(steps.getByRole("button", { name: /Publicar/ })).toBeDisabled();

  await page.goto("/publicar");
  await expect(page).toHaveURL(/\/periodo$/);
});
