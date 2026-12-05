import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("resolve and pin a slot", async ({ page }) => {
  await page.goto("/escala");
  await expect(page.getByRole("heading", { name: "Escala" })).toBeVisible();

  await page.getByRole("button", { name: "Resolver" }).click();
  await expect(page.getByText(/Escala resolvida/)).toBeVisible({ timeout: 60_000 });
  const flow = page.getByRole("navigation", { name: "Etapas" });
  await expect(flow.getByRole("button", { name: /Escala/ })).toContainText("concluída");

  const filled = page.locator('td button[title]:not([title^="Vaga aberta"])').first();
  await expect(filled).toBeVisible();
  await filled.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Escalas anteriores/)).toBeVisible();

  await dialog.getByRole("button", { name: /Fixar escolha/ }).click();
  await expect(dialog.getByRole("button", { name: /Desafixar/ })).toBeVisible();
  await dialog.getByRole("button", { name: /Desafixar/ }).click();
  await expect(dialog.getByRole("button", { name: /Fixar escolha/ })).toBeVisible();

  await page.getByRole("button", { name: "Fechar" }).first().click();
  await expect(page.getByText(/obrigatória aberta/)).toHaveCount(0, { timeout: 15_000 });
});

test("period draft: recurrence, avulsa date and save", async ({ page }) => {
  await page.goto("/periodo");
  await expect(page.getByText("Recorrência semanal")).toBeVisible();
  await expect(page.getByText("Quarta").first()).toBeVisible();
  await expect(page.getByText("Domingo").first()).toBeVisible();

  await page.getByRole("button", { name: "Data avulsa" }).click();
  const extraForm = page.locator("section", { hasText: "Datas do período" }).first();
  await extraForm.getByLabel("Data", { exact: true }).fill("24/12/2026");
  await extraForm.getByRole("checkbox", { name: "Sem modelo" }).check();
  await extraForm.getByLabel("Nome do culto").fill("Vigília");
  await extraForm.getByRole("button", { name: "Adicionar" }).click();

  await expect(page.getByText("avulsa").first()).toBeVisible();
  await expect(page.getByText("Vigília").first()).toBeVisible();

  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.waitForTimeout(150);
  const confirmSave = page.getByRole("button", { name: "Salvar mesmo assim" });
  if ((await confirmSave.count()) > 0) await confirmSave.click();
  await expect(page.getByText("Período salvo")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Não salvo")).toHaveCount(0);
});

test("a single date keeps its own model when the weekday is removed", async ({ page }) => {
  await page.goto("/periodo");
  await page.getByRole("button", { name: /09\/12/ }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Modelo desta data").selectOption({ label: "Domingo" });
  await page.getByRole("button", { name: "Fechar" }).first().click();

  await page.getByRole("button", { name: "quarta", exact: true }).click();
  await expect(page.getByText("ajustada").first()).toBeVisible();

  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.waitForTimeout(150);
  const confirmSave = page.getByRole("button", { name: "Salvar mesmo assim" });
  if ((await confirmSave.count()) > 0) await confirmSave.click();
  await expect(page.getByText("Período salvo")).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(page.getByRole("button", { name: /09\/12/ }).first()).toBeVisible();
  await expect(page.getByText("ajustada").first()).toBeVisible();
});

test("leaving the period with unsaved changes asks first", async ({ page }) => {
  await page.goto("/periodo");
  await page.getByRole("button", { name: "Mostrar intervalo" }).click();
  const label = page.getByLabel("Rótulo");
  await expect(label).toBeVisible();
  const original = await label.inputValue();
  await label.fill(`${original} QA`);

  await page.getByRole("navigation", { name: "Etapas" }).getByRole("button", { name: /Equipe/ }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText("Sair sem salvar o período?")).toBeVisible();
  await dialog.getByRole("button", { name: "Ficar" }).click();
  await expect(label).toHaveValue(`${original} QA`);

  await page.getByRole("navigation", { name: "Etapas" }).getByRole("button", { name: /Equipe/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sair sem salvar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Equipe" })).toBeVisible();

  await page.goto("/periodo");
  await page.getByRole("button", { name: "Mostrar intervalo" }).click();
  await expect(page.getByLabel("Rótulo")).toHaveValue(original);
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
  await page.getByRole("dialog").getByLabel("Limite a cada 30 dias").fill("2");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("QA Voluntário").first()).toBeVisible();

  const cell = page.getByRole("button", { name: "QA Voluntário em 09/12/2026" });
  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "true");
  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "false");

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

test("interval starts collapsed and toggles", async ({ page }) => {
  await page.goto("/periodo");
  await expect(page.getByLabel("Rótulo")).toHaveCount(0);
  await page.getByRole("button", { name: "Mostrar intervalo" }).click();
  await expect(page.getByLabel("Rótulo")).toBeVisible();
  await page.getByRole("button", { name: "Ocultar intervalo" }).click();
  await expect(page.getByLabel("Rótulo")).toHaveCount(0);
});

test("filters start hidden and clear an empty result", async ({ page }) => {
  await page.goto("/escala");
  await expect(page.getByRole("button", { name: /Filtros/ })).toBeVisible();
  await expect(page.getByText("Carga", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Filtros/ }).click();
  await expect(page.getByText("Carga", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Conflitos" }).click();
  await expect(page.getByText("Nenhuma data com esses filtros")).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(page.getByText("Nenhuma data com esses filtros")).toHaveCount(0);
});

test("solver settings save from the schedule", async ({ page }) => {
  await page.goto("/escala");
  await page.getByRole("button", { name: "Ajustes do solver" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Ajustes do solver")).toBeVisible();
  await dialog.getByLabel("Evitar repetição").selectOption("high");
  await dialog.getByRole("button", { name: "Salvar ajustes" }).click();
  await expect(page.getByText("Ajustes salvos")).toBeVisible({ timeout: 10_000 });
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Ajustes do solver" }).click();
  await expect(page.getByLabel("Evitar repetição")).toHaveValue("high");
});

test("publish shows the receipt and sends the period to history", async ({ page }) => {
  await page.goto("/escala");
  await page.getByRole("button", { name: "Resolver" }).click();
  await expect(page.getByText(/Escala resolvida/)).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: /Próximo: Publicar/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Publicar" })).toBeVisible();
  await page.getByRole("button", { name: "Publicar", exact: true }).click();

  await expect(page).toHaveURL(/\/publicado\/\d+/);
  await expect(page.getByText("Escala publicada")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Dezembro 2026" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PDF" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PNG" })).toBeVisible();
  await expect(page.getByRole("link", { name: "CSV" })).toBeVisible();

  await page.getByRole("link", { name: /Ver publicações/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Histórico" })).toBeVisible();

  const card = page.locator("article", { hasText: "Dezembro 2026" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: /Ver escala publicada/ }).click();
  const preview = page.getByRole("dialog");
  await expect(preview.getByRole("heading", { name: "Escala publicada" })).toBeVisible();
  await expect(preview.getByText(/Prévia gerada/)).toBeVisible();
  await expect(preview.getByRole("button", { name: /Editar escala/ })).toBeVisible();
  await preview.getByRole("button", { name: "Fechar" }).first().click();
});

test("an edit after publishing marks the history card as updated", async ({ page }) => {
  const bootstrap = await (await page.request.get("/api/bootstrap")).json();
  const period = bootstrap.periods.find(
    (item: { label: string }) => item.label === "Dezembro 2026",
  );
  expect(period).toBeTruthy();
  const schedule = await (
    await page.request.get(`/api/periods/${period.id}/schedule`)
  ).json();
  const slot = schedule.events
    .flatMap((event: { slots: { id: number; member_id: number | null; mandatory: boolean }[] }) => event.slots)
    .find((item: { member_id: number | null; mandatory: boolean }) => item.member_id && item.mandatory);
  expect(slot).toBeTruthy();

  const cleared = await page.request.patch(`/api/assignments/${slot.id}`, {
    data: { member_id: null },
  });
  expect(cleared.ok()).toBeTruthy();

  await page.goto("/historico");
  const card = page.locator("article", { hasText: "Dezembro 2026" });
  await expect(card.getByText(/Atualizada em/)).toBeVisible();

  const restored = await page.request.patch(`/api/assignments/${slot.id}`, {
    data: { member_id: slot.member_id },
  });
  expect(restored.ok()).toBeTruthy();
});

test("editing a publication closes when leaving the flow", async ({ page }) => {
  await page.goto("/historico");
  const card = page.locator("article", { hasText: "Dezembro 2026" });
  await card.getByRole("button", { name: /Ver escala publicada/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Editar escala/ }).click();

  await expect(page).toHaveURL(/\/escala$/);
  await expect(page.getByText("Em edição").first()).toBeVisible();

  await page.getByRole("navigation", { name: "Base" }).getByRole("button", { name: "Histórico" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Histórico" })).toBeVisible();

  await page.goto("/periodo");
  await expect(page.getByText("Nenhum período selecionado")).toBeVisible();
});

test("updating a publication shows the receipt and returns clean", async ({ page }) => {
  await page.goto("/historico");
  const card = page.locator("article", { hasText: "Dezembro 2026" });
  await card.getByRole("button", { name: /Ver escala publicada/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Editar escala/ }).click();
  await expect(page).toHaveURL(/\/escala$/);

  await page.getByRole("navigation", { name: "Etapas" }).getByRole("button", { name: /Publicar/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Atualizar publicação" })).toBeVisible();
  await page.getByRole("button", { name: "Atualizar publicação", exact: true }).click();

  await expect(page).toHaveURL(/\/publicado\/\d+\?atualizada=1/);
  await expect(page.getByText("Publicação atualizada")).toBeVisible();
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page).toHaveURL(/\/periodo$/);
  await expect(page.getByText("Nenhum período selecionado")).toBeVisible();
});

test("new period starts today and begins with empty recurrence", async ({ page }) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  const format = (date: Date) =>
    `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  const today = new Date();
  const end = new Date(today);
  end.setDate(end.getDate() + 30);

  await page.goto("/periodo");
  await page.getByRole("button", { name: "Criar período" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Início", { exact: true })).toHaveValue(format(today));
  await expect(dialog.getByText(`até ${format(end)}`)).toBeVisible();
  await dialog.getByLabel("Rótulo").fill("QA Período");
  await dialog.getByRole("button", { name: "Criar período" }).click();
  await expect(page.getByText("Período criado")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Nenhuma data ainda")).toBeVisible();
  await page.getByRole("button", { name: "Mostrar intervalo" }).click();
  await expect(page.getByLabel("Modo de intervalo")).toHaveValue("duration");
  await page.reload();
  await page.getByRole("button", { name: "Mostrar intervalo" }).click();
  await expect(page.getByLabel("Modo de intervalo")).toHaveValue("duration");

  await page.getByText("Zona de risco").click();
  await page.getByRole("button", { name: "Excluir período" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("Período excluído")).toBeVisible({ timeout: 10_000 });
});

test("saving dates does not complete the schedule step", async ({ page }) => {
  await page.goto("/periodo");
  await page.getByRole("button", { name: "Criar período" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Rótulo").fill("QA Sem Escala");
  await dialog.getByRole("button", { name: "Criar período" }).click();
  await expect(page.getByText("Período criado")).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Marcar quarta e domingo" }).click();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Período salvo")).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("navigation", { name: "Etapas" }).getByRole("button", { name: /Escala/ }),
  ).not.toContainText("concluída");
});


test("starting over or editing a publication asks before dropping the open period", async ({ page }) => {
  await page.goto("/periodo");
  await page.getByRole("button", { name: "Novo período" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(/ainda não foi publicado e será excluído/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("QA Sem Escala").first()).toBeVisible();

  await page.goto("/historico");
  const card = page.locator("article", { hasText: "Dezembro 2026" });
  await card.getByRole("button", { name: /Ver escala publicada/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Editar escala/ }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByText(/será excluído para abrir/)).toBeVisible();
  await confirm.getByRole("button", { name: "Cancelar" }).click();

  await page.goto("/periodo");
  await expect(page.getByText("QA Sem Escala").first()).toBeVisible();
});
