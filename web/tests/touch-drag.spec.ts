import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("touch drag swaps adjacent members of the same role", async ({ page }) => {
  await page.goto("/escala");

  const slots = page.locator("[data-mobile-slot]");
  if ((await page.locator("[data-mobile-slot]").filter({ hasNotText: "Vaga aberta" }).count()) === 0) {
    await page.getByRole("button", { name: "Resolver" }).click();
    await expect(page.getByText(/Escala resolvida/)).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(500);
  }

  const count = await slots.count();
  const info: { index: number; role: string; member: string | null; y: number }[] = [];
  for (let index = 0; index < count; index += 1) {
    const [roleLine, memberLine] = (await slots.nth(index).innerText()).split("\n");
    const box = await slots.nth(index).boundingBox();
    info.push({
      index,
      role: roleLine.replace(/\s+\d+$/, ""),
      member: memberLine === "Vaga aberta" ? null : memberLine,
      y: box?.y ?? 0,
    });
  }

  const groups = new Map<string, number[]>();
  for (const item of info) {
    if (!item.member) continue;
    groups.set(item.role, [...(groups.get(item.role) ?? []), item.index]);
  }

  let pair: number[] | undefined;
  for (const indexes of groups.values()) {
    for (let index = 0; index < indexes.length - 1; index += 1) {
      if (Math.abs(info[indexes[index]].y - info[indexes[index + 1]].y) < 160) {
        pair = [indexes[index], indexes[index + 1]];
        break;
      }
    }
    if (pair) break;
  }
  expect(pair, "duas vagas preenchidas do mesmo papel").toBeTruthy();

  const source = slots.nth(pair![0]);
  const target = slots.nth(pair![1]);
  await source.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  const sourceBefore = await source.innerText();
  const targetBefore = await target.innerText();
  const sourceBox = (await source.boundingBox())!;
  const targetBox = (await target.boundingBox())!;
  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  await source.dispatchEvent("pointerdown", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: startX,
    clientY: startY,
    bubbles: true,
    cancelable: true,
  });
  await page.waitForTimeout(350);
  await source.dispatchEvent("pointermove", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: endX,
    clientY: endY,
    bubbles: true,
    cancelable: true,
  });
  await page.waitForTimeout(100);
  await source.dispatchEvent("pointerup", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: endX,
    clientY: endY,
    bubbles: true,
    cancelable: true,
  });
  await page.waitForTimeout(1000);

  await expect(source).toContainText(targetBefore.split("\n")[1]);
  await expect(target).toContainText(sourceBefore.split("\n")[1]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
