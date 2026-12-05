import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ROUTES = [
  ["/escala", "Escala"],
  ["/periodo", "Período"],
  ["/equipe", "Equipe"],
  ["/modelos", "Modelos"],
  ["/publicar", "Publicar"],
  ["/publicacoes", "Publicações"],
  ["/ferramentas", "Ajustes"],
];

for (const [route, title] of ROUTES) {
  test(`accessibility: ${title}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.addStyleTag({
      content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
    });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .disableRules(["region"])
      .analyze();
    const serious = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(
      serious,
      serious
        .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length})`)
        .join("\n"),
    ).toEqual([]);
  });
}
