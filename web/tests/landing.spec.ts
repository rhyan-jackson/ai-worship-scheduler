import { expect, test } from "@playwright/test";

test("landing page presents a 'Começar' entry to the period editor", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Escala", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Começar" })).toBeVisible();
  await page.getByRole("button", { name: "Começar" }).click();
  await expect(page).toHaveURL(/\/periodo$/);
  await expect(page.getByRole("heading", { level: 1, name: "Período" })).toBeVisible();
});
