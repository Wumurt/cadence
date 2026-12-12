const { test } = require('node:test');
const assert = require('node:assert/strict');
const model = require('../assets/model.js');

process.env.TZ = 'Europe/Helsinki';

const date = (year, month, day, hour = 0) => +model.localDate(year, month - 1, day, hour);
const entry = (startedAt, seconds, skillId = 'draw') => ({ startedAt, seconds, skillId });

test('ISO dates and 24-hour times round-trip in local time and reject invalid calendar values', () => {
  const timestamp = model.parseLocalDateTime('2024-02-29', '23:04:05');
  const parsed = new Date(timestamp);
  assert.equal(model.dayKey(parsed), '2024-02-29');
  assert.equal(model.timeKey(parsed), '23:04:05');
  assert.equal(parsed.toISOString(), '2024-02-29T21:04:05.000Z');
  assert.equal(model.parseLocalDateTime('2024-02-29', '23:04'), timestamp - 5000);
  assert.ok(Number.isNaN(model.parseLocalDateTime('2024-02-30', '12:00:00')));
  assert.ok(Number.isNaN(model.parseLocalDateTime('29.02.2024', '12:00:00')));
  assert.ok(Number.isNaN(model.parseLocalDateTime('2024-02-29', '24:00:00')));
  assert.ok(Number.isNaN(model.parseLocalDateTime('2026-03-29', '03:30:00')));
});

test('timer restores from a snapshot, excludes pauses and saves one record', () => {
  const state = model.emptyState();
  state.timer = model.startTimer('draw', 1000, 'session-1');
  assert.equal(model.finishTimer(state, 1500), false);
  assert.equal(state.entries.length, 0);
  state.timer = JSON.parse(JSON.stringify(state.timer));
  state.timer = model.toggleTimer(state.timer, 3750);
  assert.equal(model.elapsedMs(state.timer, 99000), 2750);
  state.timer = model.toggleTimer(state.timer, 100000);
  assert.equal(model.elapsedMs(state.timer, 99999), 2750);
  assert.equal(model.finishTimer(state, 101900), true);
  assert.deepEqual(state.entries, [{ id: 'session-1', skillId: 'draw', startedAt: 1000, seconds: 4, note: '' }]);
  assert.equal(state.timer, null);
});

test('day report uses local time and puts entries at exact boundaries in one period', () => {
  const entries = [
    entry(date(2026, 3, 28, 23), 180), entry(date(2026, 3, 29), 420),
    entry(date(2026, 3, 29, 10), 470), entry(date(2026, 3, 29, 10), 200, 'read'),
    entry(date(2026, 3, 30), 600),
  ];
  const report = model.summarize(entries, date(2026, 3, 29, 8), 'day');
  assert.equal(report.end - report.start, 23 * 3600 * 1000);
  assert.equal(report.seconds, 1090);
  assert.equal(report.count, 3);
  assert.equal(report.activeDays, 1);
  assert.equal(report.bins[0].seconds, 420);
  assert.equal(report.bins[3].seconds, 670);
  assert.deepEqual([...report.bins[3].skills], [['draw', 470], ['read', 200]]);
});

test('week runs from Monday to Sunday and supports a skill filter', () => {
  const monday = date(2026, 1, 5);
  const sunday = date(2026, 1, 11, 23);
  const report = model.summarize([
    entry(monday - 1000, 100), entry(monday, 200), entry(sunday, 300),
    entry(sunday, 400, 'read'), entry(date(2026, 1, 12), 500),
  ], sunday, 'week', 'draw');
  assert.equal(+report.start, monday);
  assert.equal(+report.end, date(2026, 1, 12));
  assert.deepEqual(report.bins.map((bin) => bin.seconds), [200, 0, 0, 0, 0, 0, 300]);
  assert.equal(report.activeDays, 2);
  assert.deepEqual([...report.totals], [['draw', 500]]);
});

test('month handles leap day and navigation across December', () => {
  const report = model.summarize([entry(date(2024, 2, 29), 3600), entry(date(2024, 3, 1), 500)], date(2024, 2, 8), 'month');
  assert.equal(report.bins.length, 29);
  assert.equal(report.bins[28].seconds, 3600);
  assert.equal(report.seconds, 3600);
  assert.equal(+model.shiftPeriod(date(2026, 12, 31), 'month', 1), date(2027, 1, 1));
});

test('year rolls up calendar months and excludes adjacent years', () => {
  const report = model.summarize([
    entry(date(2025, 12, 31), 10), entry(date(2026, 1, 1), 60),
    entry(date(2026, 12, 31), 80), entry(date(2027, 1, 1), 20),
  ], date(2026, 8, 1), 'year');
  assert.equal(report.bins.length, 12);
  assert.equal(report.bins[0].seconds, 60);
  assert.equal(report.bins[11].seconds, 80);
  assert.equal(report.seconds, 140);
});

test('backup preserves recorded practice and freezes the active timer without editing the journal', () => {
  const now = date(2026, 6, 10, 12);
  const state = model.demoState(now);
  state.timer = model.startTimer('guitar', now - 8400, 'active');
  const file = model.encodeBackup(state, now);
  const restored = model.decodeBackup(file);
  assert.equal(JSON.parse(file).exportedAt, new Date(now).toISOString());
  assert.deepEqual(restored.skills, state.skills);
  assert.deepEqual(restored.entries, state.entries);
  assert.deepEqual(restored.timer, { id: 'active', skillId: 'guitar', startedAt: now - 8400, runningSince: null, elapsedMs: 8400 });
  assert.equal(state.timer.runningSince, now - 8400);
  assert.equal(state.timer.elapsedMs, 0);
  assert.deepEqual(model.decodeBackup(model.encodeBackup(model.emptyState(), now)), model.emptyState());
});

test('backup reader rejects mismatched versions, orphan entries and conflicting identifiers', () => {
  const now = date(2026, 6, 10, 12);
  const source = model.encodeBackup(model.demoState(now), now);
  const badBackup = (change) => {
    const file = JSON.parse(source);
    change(file);
    return JSON.stringify(file);
  };
  assert.throws(() => model.decodeBackup('{'), /формат JSON/);
  assert.throws(() => model.decodeBackup('{}'), /резервной копии Cadence/);
  assert.throws(() => model.decodeBackup(badBackup((file) => { file.version = 2; })), /Версия/);
  assert.throws(() => model.decodeBackup(badBackup((file) => { file.state.skills.push(file.state.skills[0]); })), /навыки/);
  assert.throws(() => model.decodeBackup(badBackup((file) => { file.state.entries.push(file.state.entries[0]); })), /занятия/);
  assert.throws(() => model.decodeBackup(badBackup((file) => { file.state.entries[0].skillId = 'missing'; })), /занятия/);
  assert.throws(() => model.decodeBackup(badBackup((file) => { file.state.entries[0].seconds = -30; })), /занятия/);
  assert.throws(() => model.decodeBackup(badBackup((file) => {
    file.state.timer = { ...model.startTimer('guitar', now, file.state.entries[0].id), runningSince: null };
  })), /секундомера/);
});
