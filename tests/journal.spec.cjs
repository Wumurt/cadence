const { test, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const fixedDate = new Date(2026, 5, 10, 15, 30);
const navigation = (page) => page.getByRole('navigation', { name: 'Разделы' });
const editor = (page) => page.getByRole('dialog');
const submit = (page) => editor(page).getByRole('button', { name: 'Сохранить', exact: true });

async function createSkill(page, name) {
  await page.getByRole('button', { name: 'Новый навык' }).click();
  await editor(page).getByLabel('Название').fill(name);
  await editor(page).getByLabel('Описание').fill('Регулярная практика');
  await editor(page).getByRole('radio', { name: 'Мятный' }).check();
  await submit(page).click();
  await expect(editor(page)).toBeHidden();
}

async function addEntry(page, hours, minutes) {
  await page.locator('.top-action').click();
  await editor(page).getByLabel('Дата', { exact: true }).fill('2026-06-10');
  await editor(page).getByLabel('Время', { exact: true }).fill('09:00:07');
  await editor(page).getByLabel('Часы').fill(String(hours));
  await editor(page).getByLabel('Минуты').fill(String(minutes));
  await editor(page).getByLabel('Заметка').fill('Упражнения');
  await submit(page).click();
  await expect(editor(page)).toBeHidden();
}

test('creates and edits a skill, preserves it on reload and rejects duplicates', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Добавьте первый навык')).toBeVisible();
  await createSkill(page, 'Рисунок');
  await navigation(page).getByRole('link', { name: 'Навыки' }).click();
  const skills = page.locator('#page-skills');
  await skills.getByRole('button', { name: 'Редактировать навык «Рисунок»' }).click();
  await editor(page).getByLabel('Название').fill('Акварель');
  await submit(page).click();
  await expect(editor(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Акварель' })).toBeVisible();
  await expect(page.locator('.skill-card .skill-badge')).toHaveClass(/tone-mint/);
  await skills.getByRole('button', { name: 'Новый навык' }).click();
  await editor(page).getByLabel('Название').fill('акварель');
  await submit(page).click();
  await expect(editor(page).getByRole('alert')).toHaveText('Навык с таким названием уже есть.');
});

test('keeps elapsed time on reload, supports pause and resume, and records the result once', async ({ page }) => {
  await page.clock.install({ time: fixedDate });
  await page.clock.pauseAt(new Date(fixedDate.getTime() + 1000));
  await page.goto('./');
  await createSkill(page, 'Гитара');
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Пауза' })).toBeVisible();
  await page.clock.runFor(4500);
  await page.reload();
  await expect(page.getByRole('timer')).toHaveText('00:00:04');
  await page.getByRole('button', { name: 'Пауза' }).click();
  await expect(page.getByRole('button', { name: 'Продолжить' })).toBeVisible();
  await page.clock.runFor(3000);
  await expect(page.getByRole('timer')).toHaveText('00:00:04');
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByRole('button', { name: 'Пауза' })).toBeVisible();
  await page.clock.runFor(2500);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('00:00:00');
  await navigation(page).getByRole('link', { name: 'Журнал' }).click();
  await expect(page.locator('#history-list .row')).toHaveCount(1);
  await expect(page.locator('#history-list .row-duration')).toHaveText('7 с');
});

test('editing and deleting a manual record updates all calendar reports and filters', async ({ page }) => {
  await page.clock.setFixedTime(fixedDate);
  await page.goto('./');
  await createSkill(page, 'Чтение');
  await addEntry(page, 0, 45);
  await expect(page.locator('#overview-history time')).toHaveText('2026-06-10 09:00:07');
  await createSkill(page, 'Гитара');
  await addEntry(page, 1, 0);
  await navigation(page).getByRole('link', { name: 'Журнал' }).click();
  const history = page.locator('#page-history');
  await expect(history.getByRole('heading', { name: '2026-06-10' })).toBeVisible();
  await history.getByRole('button', { name: 'Редактировать занятие «Чтение»' }).click();
  await expect(editor(page).getByLabel('Время', { exact: true })).toHaveValue('09:00:07');
  await editor(page).getByLabel('Минуты').fill('30');
  await submit(page).click();
  await expect(page.locator('#history-list .row').filter({ hasText: 'Чтение' })).toContainText('30 мин');
  await navigation(page).getByRole('link', { name: 'Аналитика' }).click();
  const total = page.locator('#analysis-metrics .metric').first();
  for (const [label, caption] of [['День', '2026-06-10'], ['Неделя', '2026-06-08 – 2026-06-14'], ['Месяц', '2026-06'], ['Год', '2026']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(total).toContainText('1 ч 30 мин');
    await expect(page.locator('#chart-caption')).toHaveText(caption);
  }
  await page.getByLabel('Фильтр аналитики по навыку').selectOption({ label: 'Чтение' });
  await expect(total).toContainText('30 мин');
  await expect(page.locator('#analysis-breakdown')).not.toContainText('Гитара');
  await page.getByRole('button', { name: 'Предыдущий период' }).click();
  await expect(total).toContainText('0 мин');
  await page.getByRole('button', { name: 'Следующий период' }).click();
  await expect(total).toContainText('30 мин');
  await navigation(page).getByRole('link', { name: 'Журнал' }).click();
  await history.getByRole('button', { name: 'Редактировать занятие «Чтение»' }).click();
  await editor(page).getByRole('button', { name: 'Удалить занятие' }).click();
  await editor(page).getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.locator('#history-list .row')).toHaveCount(1);
  await navigation(page).getByRole('link', { name: 'Аналитика' }).click();
  await expect(total).toContainText('0 мин');
});

test('rejects invalid ISO dates and reflects system theme changes without reloading', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(18, 18, 33)');
  await createSkill(page, 'Гитара');
  await page.locator('.top-action').click();
  await expect(editor(page)).toHaveCSS('background-color', 'rgb(29, 28, 48)');
  await editor(page).getByLabel('Дата', { exact: true }).fill('2024-02-30');
  await editor(page).getByLabel('Время', { exact: true }).fill('12:00:30');
  await editor(page).getByLabel('Минуты').fill('20');
  await submit(page).click();
  await expect(editor(page).getByRole('alert')).toContainText('YYYY-MM-DD');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  await expect(editor(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await editor(page).getByLabel('Дата', { exact: true }).fill('2024-02-29');
  await submit(page).click();
  await expect(editor(page)).toBeHidden();
  await expect(page.locator('#overview-history time')).toHaveAttribute('datetime', '2024-02-29T12:00:30');
});

test('offline reload keeps the app and data available under the Pages subdirectory', async ({ page, context }) => {
  await page.goto('./');
  await createSkill(page, 'Йога');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#overview-skills').getByText('Йога', { exact: true })).toBeVisible();
  await page.clock.setFixedTime(fixedDate);
  await addEntry(page, 0, 20);
  await navigation(page).getByRole('link', { name: 'Журнал' }).click();
  await expect(page.locator('#history-list .row-duration')).toHaveText('20 мин');
});

test('shares the active timer across tabs and records it only once', async ({ page, context }) => {
  await page.goto('./');
  await createSkill(page, 'Японский');
  const second = await context.newPage();
  await second.goto('./');
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await expect(second.getByRole('button', { name: 'Пауза' })).toBeVisible();
  await expect(second.getByRole('timer')).toHaveText(/00:00:0[1-9]/);
  await second.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Начать', exact: true })).toBeVisible();
  await navigation(page).getByRole('link', { name: 'Журнал' }).click();
  await expect(page.locator('#history-list .row')).toHaveCount(1);
});

test('opens a file preview, switches to demo and leaves the personal journal isolated', async ({ page }) => {
  await page.goto(pathToFileURL(resolve('index.html')).href);
  await expect(page.getByText('Добавьте первый навык')).toBeVisible();
  await createSkill(page, 'Личный навык');
  await page.getByRole('link', { name: 'Посмотреть пример' }).click();
  await expect(page.getByText('Демо с примером данных')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Редактировать навык «Английский»' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Редактировать навык «Личный навык»' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Мой журнал' }).click();
  await expect(page.getByRole('button', { name: 'Редактировать навык «Личный навык»' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Редактировать навык «Английский»' })).toHaveCount(0);
});
