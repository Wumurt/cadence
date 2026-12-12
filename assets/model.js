(function (root) {
  'use strict';

  const colors = ['iris', 'mint', 'peach', 'sky', 'rose', 'slate'];
  const periods = ['day', 'week', 'month', 'year'];
  const emptyState = () => ({ version: 1, skills: [], entries: [], timer: null });

  function localDate(year, month, day, hour = 0) {
    const date = new Date(0);
    date.setFullYear(year, month, day);
    date.setHours(hour, 0, 0, 0);
    return date;
  }

  function moveDays(date, days) {
    return localDate(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }

  function dayKey(date) {
    return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function pad(number) {
    return String(number).padStart(2, '0');
  }

  function timeKey(date) {
    return [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':');
  }

  function parseLocalDateTime(day, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}(:\d{2})?$/.test(time)) return NaN;
    const fullTime = time.length === 5 ? `${time}:00` : time;
    const date = new Date(`${day}T${fullTime}`);
    if (dayKey(date) !== day || timeKey(date) !== fullTime) return NaN;
    return +date;
  }

  function periodStart(timestamp, period) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = date.getMonth();
    if (period === 'year') return localDate(year, 0, 1);
    if (period === 'month') return localDate(year, month, 1);
    if (period === 'week') return moveDays(date, -((date.getDay() + 6) % 7));
    return moveDays(date, 0);
  }

  function shiftPeriod(timestamp, period, steps) {
    const start = periodStart(timestamp, period);
    if (period === 'year') return localDate(start.getFullYear() + steps, 0, 1);
    if (period === 'month') return localDate(start.getFullYear(), start.getMonth() + steps, 1);
    return moveDays(start, steps * (period === 'week' ? 7 : 1));
  }

  function summarize(entries, timestamp, period, skillId = '') {
    const start = periodStart(timestamp, period);
    const end = shiftPeriod(start, period, 1);
    const daysInMonth = localDate(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const binCount = { day: 8, week: 7, month: daysInMonth, year: 12 }[period];
    const bins = Array.from({ length: binCount }, () => ({ seconds: 0, skills: new Map() }));
    const totals = new Map();
    const days = new Set();
    let seconds = 0;
    let count = 0;

    for (const entry of entries) {
      if (entry.startedAt < start || entry.startedAt >= end || (skillId && entry.skillId !== skillId)) continue;
      const date = new Date(entry.startedAt);
      const index = {
        day: Math.floor(date.getHours() / 3), week: (date.getDay() + 6) % 7,
        month: date.getDate() - 1, year: date.getMonth(),
      }[period];
      const bin = bins[index];
      bin.seconds += entry.seconds;
      bin.skills.set(entry.skillId, (bin.skills.get(entry.skillId) || 0) + entry.seconds);
      totals.set(entry.skillId, (totals.get(entry.skillId) || 0) + entry.seconds);
      days.add(dayKey(date));
      seconds += entry.seconds;
      count++;
    }

    return { start, end, bins, totals, seconds, count, activeDays: days.size };
  }

  function startTimer(skillId, now, id) {
    return { id, skillId, startedAt: now, runningSince: now, elapsedMs: 0 };
  }

  function elapsedMs(timer, now) {
    return timer.elapsedMs + (timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince));
  }

  function toggleTimer(timer, now) {
    return timer.runningSince === null
      ? { ...timer, runningSince: now }
      : { ...timer, runningSince: null, elapsedMs: elapsedMs(timer, now) };
  }

  function finishTimer(state, now) {
    const timer = state.timer;
    const seconds = Math.floor(elapsedMs(timer, now) / 1000);
    if (seconds < 1) return false;
    state.entries.push({ id: timer.id, skillId: timer.skillId, startedAt: timer.startedAt, seconds, note: '' });
    state.timer = null;
    return true;
  }

  function clock(seconds) {
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
  }

  function duration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    return [hours && `${hours} ч`, minutes && `${minutes} мин`, seconds % 60 && `${seconds % 60} с`].filter(Boolean).join(' ') || '0 мин';
  }

  function encodeBackup(state, now) {
    const timer = state.timer ? { ...state.timer, elapsedMs: elapsedMs(state.timer, now), runningSince: null } : null;
    return JSON.stringify({
      format: 'cadence-backup', version: 1, exportedAt: new Date(now).toISOString(), state: { ...state, timer },
    }, null, 2);
  }

  function validTimestamp(value) {
    return Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());
  }

  function validId(value) {
    return typeof value === 'string' && /^[a-z0-9_-]+$/i.test(value);
  }

  function decodeBackup(text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch (error) {
      throw new Error('В файле неверный формат JSON.');
    }
    if (file?.format !== 'cadence-backup') throw new Error('Выберите файл резервной копии Cadence.');
    if (file.version !== 1 || file.state?.version !== 1) throw new Error('Версия резервной копии не поддерживается.');

    const { skills, entries, timer } = file.state;
    if (!Array.isArray(skills) || !Array.isArray(entries)) throw new Error('В копии отсутствуют навыки или занятия.');
    const skillIds = new Set();
    const cleanSkills = skills.map((skill) => {
      if (!validId(skill?.id) || skillIds.has(skill.id) || typeof skill.name !== 'string' || !skill.name.trim()
        || typeof skill.description !== 'string' || !colors.includes(skill.color)
        || (skill.letter !== undefined && typeof skill.letter !== 'string')) {
        throw new Error('В копии есть повреждённые или повторяющиеся навыки.');
      }
      const { id, name, description, color, letter } = skill;
      skillIds.add(id);
      return letter === undefined ? { id, name, description, color } : { id, name, description, color, letter };
    });
    const entryIds = new Set();
    const cleanEntries = entries.map((entry) => {
      if (!validId(entry?.id) || entryIds.has(entry.id) || !skillIds.has(entry.skillId) || !validTimestamp(entry.startedAt)
        || !Number.isSafeInteger(entry.seconds) || entry.seconds <= 0 || typeof entry.note !== 'string') {
        throw new Error('В копии есть повреждённые или повторяющиеся занятия.');
      }
      const { id, skillId, startedAt, seconds, note } = entry;
      entryIds.add(id);
      return { id, skillId, startedAt, seconds, note };
    });
    let cleanTimer = null;
    if (timer !== null) {
      if (!validId(timer?.id) || entryIds.has(timer.id) || !skillIds.has(timer.skillId) || !validTimestamp(timer.startedAt)
        || !Number.isSafeInteger(timer.elapsedMs) || timer.elapsedMs < 0 || timer.runningSince !== null) {
        throw new Error('В копии повреждены данные секундомера.');
      }
      const { id, skillId, startedAt, elapsedMs } = timer;
      cleanTimer = { id, skillId, startedAt, elapsedMs, runningSince: null };
    }
    return { version: 1, skills: cleanSkills, entries: cleanEntries, timer: cleanTimer };
  }

  function demoState(now) {
    const state = emptyState();
    state.skills = [
      { id: 'english', name: 'Английский', description: 'Аудирование и разговорная практика', color: 'iris', letter: 'A' },
      { id: 'guitar', name: 'Гитара', description: 'Техника и любимые песни', color: 'mint', letter: '♫' },
      { id: 'drawing', name: 'Рисование', description: 'Наброски и работа с цветом', color: 'peach', letter: '✎' },
    ];
    const dates = [
      [0, 55, 'english', 'Разговорный английский'], [0, 35, 'guitar', 'Переборы и ритм'],
      [1, 40, 'drawing', 'Наброски карандашом'], [2, 65, 'english', 'Аудирование'],
      [3, 35, 'guitar', 'Упражнения на аккорды'], [4, 70, 'english', 'Словарь и произношение'],
      [5, 50, 'drawing', 'Цветовые этюды'], [6, 25, 'guitar', 'Песня целиком'],
      [8, 80, 'english', 'Разговорная практика'], [9, 50, 'guitar', 'Упражнения на ритм'],
      [12, 95, 'drawing', 'Цвет и композиция'], [15, 65, 'english', 'Аудирование'],
      [21, 60, 'guitar', 'Вечерняя практика'], [27, 105, 'english', 'Чтение и словарь'],
      [32, 75, 'drawing', 'Рисунок с натуры'], [46, 60, 'english', 'Разговорная практика'],
    ];
    state.entries = dates.map(([offset, minutes, skillId, note], index) => {
      const date = moveDays(new Date(now), -offset);
      date.setHours(offset ? 9 + index % 10 : 9 - index, 30, 0, 0);
      return { id: `example-${index}`, skillId, startedAt: Math.min(+date, now - index * 1000), seconds: minutes * 60, note };
    });
    return state;
  }

  const model = {
    colors, periods, emptyState, localDate, moveDays, dayKey, timeKey, parseLocalDateTime, pad, periodStart, shiftPeriod,
    summarize, startTimer, elapsedMs, toggleTimer, finishTimer, clock, duration, encodeBackup, decodeBackup, demoState,
  };
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.CadenceModel = model;
})(globalThis);
