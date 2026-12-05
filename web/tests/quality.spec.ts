import { expect, test } from "@playwright/test";

const ROUTES = ["/escala", "/periodo", "/equipe", "/modelos", "/publicar", "/ferramentas"];

test("no console errors and no 5xx responses", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`);
  });

  for (const route of ROUTES) {
    await page.goto(route);
    await page.waitForTimeout(250);
  }

  expect(problems).toEqual([]);
});
