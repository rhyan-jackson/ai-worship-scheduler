import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("resolve, edit and pin a slot", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Escala" })).toBeVisible();

  await page.getByRole("button", { name: "Resolver" }).click();
  await expect(page.getByText(/Escala resolvida em/)).toBeVisible({ timeout: 60_000 });

  const filled = page.locator('button[title]:not([title="Vaga aberta"])').first();
  await expect(filled).toBeVisible();
  await filled.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Continuidade/)).toBeVisible();

  await dialog.getByRole("button", { name: /Remover/ }).click();
  await expect(dialog.getByText("Ninguém escalado")).toBeVisible();

  const candidates = dialog.locator("[data-member-option]:not([disabled])");
  await expect(candidates.first()).toBeVisible();
  const chosen = ((await candidates.first().innerText()).split("\n")[0] ?? "").trim();
  await candidates.first().click();
  expect(chosen.length).toBeGreaterThan(0);
  await expect(dialog.getByText(chosen, { exact: false }).first()).toBeVisible();

  await dialog.getByRole("button", { name: /Fixar escolha/ }).click();
  await expect(dialog.getByRole("button", { name: /Desafixar/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).first().click();
  await expect(page.getByText(/obrigatória aberta/)).toHaveCount(0, { timeout: 15_000 });
});

test("publish and export the period", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Publicar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Publicar período")).toBeVisible();
  await dialog.getByRole("button", { name: "Publicar", exact: true }).click();
  await expect(page.getByText("Período publicado")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Exportar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Gerar PDF e PNG/ }).click();
  await expect(page.getByRole("dialog").getByText("Abrir PDF")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog").getByText("Baixar PNG")).toBeVisible();
});

test("period recurrence, exception and extra date", async ({ page }) => {
  await page.goto("/periodo");
  await expect(page.getByRole("checkbox", { name: "Quarta" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("checkbox", { name: "Domingo" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("checkbox", { name: "Segunda" })).toHaveAttribute("aria-checked", "false");

  await page.getByRole("button", { name: /Exceções/ }).first().click();
  await expect(page.getByRole("dialog").getByText("Exceções de demanda")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();

  await page.getByLabel("Data", { exact: true }).fill("2026-12-24");
  await page.getByLabel("Modelo", { exact: true }).selectOption({ label: "Domingo" });
  await page.getByRole("button", { name: "Adicionar" }).click();
  await expect(page.getByText("24/12/2026")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Remover 24/12/2026" }).click();
  await expect(page.getByText("24/12/2026")).toHaveCount(0);
});

test("team member, unavailability and role lifecycle", async ({ page }) => {
  await page.goto("/equipe");
  await page.getByRole("button", { name: "Adicionar membro" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Nome do voluntário").fill("QA Voluntário");
  await dialog.getByRole("checkbox", { name: "Sonoplastia" }).click();
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("QA Voluntário").first()).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Editar QA Voluntário" }).click();
  await page.getByRole("dialog").getByLabel("Limite de escalas").fill("2");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("QA Voluntário").first()).toBeVisible();

  await page.getByRole("button", { name: /02\/12\/2026/ }).click();
  await expect(page.getByRole("button", { name: /02\/12\/2026/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /02\/12\/2026/ }).click();

  await page.getByRole("button", { name: "Excluir QA Voluntário" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("QA Voluntário")).toHaveCount(0);

  await page.getByRole("button", { name: "Papéis" }).click();
  const roles = page.getByRole("dialog");
  await roles.getByPlaceholder("Novo papel").fill("Apoio QA");
  await roles.getByRole("button", { name: "Adicionar" }).click();
  await expect(roles.getByText("Apoio QA")).toBeVisible();
  await roles.getByRole("button", { name: "Excluir Apoio QA" }).click();
  await expect(roles.getByText("Apoio QA")).toHaveCount(0);
});

test("template lifecycle", async ({ page }) => {
  await page.goto("/modelos");
  await page.getByRole("button", { name: "Novo modelo" }).click();
  await page.getByRole("dialog").getByPlaceholder("Culto de oração").fill("QA Culto");
  await page.getByRole("dialog").getByRole("button", { name: "Criar" }).click();
  await expect(page.getByLabel("Nome do modelo")).toHaveValue("QA Culto", { timeout: 10_000 });

  await page.getByRole("button", { name: "Adicionar papel" }).click();
  await page.getByRole("button", { name: "Salvar modelo" }).click();
  await expect(page.getByText("Modelo salvo")).toBeVisible();

  await page.getByRole("button", { name: "Duplicar" }).click();
  await expect(page.getByRole("button", { name: "QA Culto (cópia)" })).toBeVisible();

  await page.getByRole("button", { name: "Excluir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByRole("button", { name: "QA Culto (cópia)" })).toHaveCount(0);

  await page.getByRole("button", { name: /^QA Culto / }).click();
  await page.getByRole("button", { name: "Excluir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByRole("button", { name: "QA Culto" })).toHaveCount(0);
});

test("tools: settings, backup and CSV preview", async ({ page }) => {
  await page.goto("/ferramentas");
  await page.getByRole("button", { name: "Salvar configurações" }).click();
  await expect(page.getByText("Configurações salvas")).toBeVisible();

  await page.getByRole("button", { name: "Backup agora" }).click();
  await expect(page.getByText("Backup criado")).toBeVisible({ timeout: 10_000 });

  const csv = [
    "period_label,start_date,end_date,event_date,event_template,base_role,role,slot_index,member_id,member_name,source,pinned",
    "QA CSV,2027-03-01,2027-03-01,2027-03-01,Culto,Vocal,Vocal,1,,,import,false",
  ].join("\n");
  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles({ name: "publicacao.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Ver prévia" }).click();
  await expect(page.getByText("1 linhas")).toBeVisible();
});
