import { expect, test } from "@playwright/test";

test("mobile can edit and follow the flow", async ({ page }, testInfo) => {
  await page.goto("/periodo");
  await expect(page.getByText("Modo leitura no celular")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Salvar" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Próximo: Equipe/ })).toBeVisible();

  await page.goto("/equipe");
  await expect(page.getByRole("button", { name: "Adicionar membro" })).toBeVisible();
  const edit = page.getByRole("button", { name: /Editar/ }).first();
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/escala");
  await expect(page.getByRole("button", { name: "Resolver" })).toBeVisible();
  const slot = page.locator("[data-mobile-slot]").first();
  await expect(slot).toBeVisible();
  await slot.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).first().click();

  await page.goto("/publicar");
  await expect(page.getByText("Publique no desktop")).toHaveCount(0);

  const base = page.getByRole("navigation", { name: "Base" });
  await expect(base.getByRole("button", { name: "Publicações" })).toBeVisible();
  await expect(base.getByRole("button", { name: "Modelos" })).toBeVisible();
  await expect(base.getByRole("button", { name: "Ajustes" })).toBeVisible();

  await page.screenshot({ path: testInfo.outputPath("mobile.png") });
});
