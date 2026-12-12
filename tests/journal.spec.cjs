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
  await editor(page).getByLabel('Начало занятия').fill('2026-06-10T09:00');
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
  await createSkill(page, 'Гитара');
  await addEntry(page, 1, 0);
  await navigation(page).getByRole('link', { name: 'Журнал' }).click();
  const history = page.locator('#page-history');
  await history.getByRole('button', { name: 'Редактировать занятие «Чтение»' }).click();
  await editor(page).getByLabel('Минуты').fill('30');
  await submit(page).click();
  await expect(page.locator('#history-list .row').filter({ hasText: 'Чтение' })).toContainText('30 мин');
  await navigation(page).getByRole('link', { name: 'Аналитика' }).click();
  const total = page.locator('#analysis-metrics .metric').first();
  for (const label of ['День', 'Неделя', 'Месяц', 'Год']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(total).toContainText('1 ч 30 мин');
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
