(() => {
  'use strict';

  const model = window.CadenceModel;
  const $ = (id) => document.getElementById(id);
  const pages = ['overview', 'skills', 'history', 'analytics', 'data'];
  const demo = new URLSearchParams(location.search).get('demo') === '1';
  const storageKey = 'cadence.journal.v1';
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);

  const paths = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    book: '<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M5 17h15M9 7h7m-7 4h5"/>',
    chart: '<path d="M4 3v17h17M8 16v-4m5 4V8m5 8V5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6m-3 0v3m6.5 2 1.5-1.5"/>',
    play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.8l9.1-6.5a1 1 0 0 0 0-1.6l-9.1-6.5a1 1 0 0 0-1.5.8Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    edit: '<path d="m13.5 6.5 4 4M4 20l4.8-1 10-10a2.8 2.8 0 0 0-4-4l-10 10L4 20Z"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    'up-right': '<path d="M7 17 17 7M7 7h10v10"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    sparkles: '<path d="M11 3a7 7 0 0 0 7 7 7 7 0 0 0-7 7 7 7 0 0 0-7-7 7 7 0 0 0 7-7Zm8 11v6m-3-3h6"/>',
    pie: '<path d="M21 13a9 9 0 1 1-10-10v10h10Z"/><path d="M14 3a8 8 0 0 1 7 7h-7V3Z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  };

  function icon(name, size = 20) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
  }

  document.querySelectorAll('[data-icon]').forEach((element) => { element.innerHTML = icon(element.dataset.icon); });

  let state = model.emptyState();
  let selectedSkill = '';
  let period = 'week';
  let anchor = Date.now();
  let activeDate = model.dayKey(new Date());
  let editor = null;
  let saving = false;
  let toastTimer;
  let importRequest = 0;
  let page = 'overview';

  function load() {
    const raw = (demo ? sessionStorage : localStorage).getItem(storageKey);
    if (!raw) return demo ? model.demoState(Date.now()) : model.emptyState();
    const snapshot = JSON.parse(raw);
    if (snapshot?.version !== 1 || !Array.isArray(snapshot.skills) || !Array.isArray(snapshot.entries)) {
      throw new Error('Unsupported journal format');
    }
    return snapshot;
  }

  function storageError() {
    $('save-error').textContent = 'Хранилище журнала недоступно. Проверьте настройки браузера и попробуйте снова.';
    $('save-error').hidden = false;
    $('storage-label').textContent = 'Хранилище недоступно';
  }

  function readState() {
    try {
      state = load();
    } catch (error) {
      storageError();
    }
  }

  function commit(change) {
    return storeSnapshot(() => {
      let snapshot;
      try {
        snapshot = load();
      } catch (error) {
        storageError();
        throw new Error('Не удалось прочитать журнал.');
      }
      change(snapshot);
      return snapshot;
    });
  }

  async function storeSnapshot(getSnapshot) {
    const save = () => {
      const snapshot = getSnapshot();
      try {
        (demo ? sessionStorage : localStorage).setItem(storageKey, JSON.stringify(snapshot));
      } catch (error) {
        storageError();
        throw new Error('Не удалось сохранить изменения.');
      }
      state = snapshot;
      $('save-error').hidden = true;
      $('storage-label').textContent = demo ? 'Данные примера' : 'Данные на этом устройстве';
      render();
    };
    if (!demo && navigator.locks) return navigator.locks.request(storageKey, save);
    save();
  }

  function notify(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4200);
  }

  function skillFor(id) {
    return state.skills.find((skill) => skill.id === id);
  }

  function colorFor(skill) {
    return model.colors.includes(skill?.color) ? skill.color : 'iris';
  }

  function skillBadge(skill) {
    const letter = skill.letter || Array.from(skill.name)[0].toLocaleUpperCase('ru');
    return `<span aria-hidden="true" class="skill-badge tone-${colorFor(skill)}">${escape(letter)}</span>`;
  }

  function skillOptions(firstOption = '') {
    return firstOption + state.skills.map((skill) => `<option value="${escape(skill.id)}">${escape(skill.name)}</option>`).join('');
  }

  function updateOptions(element, options, value) {
    if (element.optionMarkup !== options) {
      element.innerHTML = options;
      element.optionMarkup = options;
    }
    element.value = value;
  }

  function refreshFilters() {
    const options = skillOptions('<option value="">Все навыки</option>');
    for (const id of ['history-filter', 'analytics-filter']) {
      const field = $(id);
      updateOptions(field, options, skillFor(field.value)?.id || '');
    }
  }

  function actionButton(action, label, symbol, id = '', extraClass = '') {
    return `<button type="button" class="icon-button ${extraClass}" data-action="${action}" data-id="${escape(id)}" aria-label="${escape(label)}" title="${escape(label)}">${icon(symbol)}</button>`;
  }

  function button(action, label, symbol, style = 'secondary') {
    return `<button type="button" class="button ${style}" data-action="${action}">${icon(symbol, 18)}${escape(label)}</button>`;
  }

  function empty(iconName, title, description, action = '') {
    return `<div class="empty"><div class="empty-icon">${icon(iconName)}</div><strong>${title}</strong><p>${description}</p>${action}</div>`;
  }

  function refreshTimer() {
    const timer = state.timer;
    const field = $('timer-skill');
    const selected = timer?.skillId || skillFor(selectedSkill)?.id || state.skills[0]?.id || '';
    updateOptions(field, skillOptions(selected ? '' : '<option value="">Выберите навык</option>'), selected);
    field.disabled = Boolean(timer) || !selected;
    const running = Boolean(timer && timer.runningSince !== null);
    $('timer-actions').innerHTML = timer ? [
      button('toggle-timer', running ? 'Пауза' : 'Продолжить', running ? 'pause' : 'play', 'timer-primary'),
      button('finish-timer', 'Сохранить', 'check', 'timer-secondary'),
      actionButton('discard-timer', 'Сбросить секундомер', 'close', '', 'timer-reset'),
    ].join('') : button('start-timer', 'Начать', 'play', 'timer-primary');
    $('timer-value').classList.toggle('running', running);
    tick();
  }

  function tick() {
    const seconds = state.timer ? Math.floor(model.elapsedMs(state.timer, Date.now()) / 1000) : 0;
    const value = model.clock(seconds);
    if ($('timer-value').textContent !== value) $('timer-value').textContent = value;
    const date = new Date();
    if (activeDate !== model.dayKey(date)) {
      activeDate = model.dayKey(date);
      renderToday();
      if (page === 'overview') renderOverview();
    }
  }

  function renderToday() {
    const label = $('today-label');
    label.dateTime = activeDate;
    label.textContent = activeDate;
  }

  function bySkillTotals() {
    const totals = new Map();
    for (const entry of state.entries) totals.set(entry.skillId, (totals.get(entry.skillId) || 0) + entry.seconds);
    return totals;
  }

  function renderSkillRows() {
    const totals = bySkillTotals();
    const skills = state.skills.slice(0, 4);
    $('skill-count').textContent = state.skills.length;
    $('overview-skills').innerHTML = skills.length ? `<ul class="rows">${skills.map((skill) => `
      <li class="row">${skillBadge(skill)}<div class="row-name"><strong>${escape(skill.name)}</strong><span>${model.duration(totals.get(skill.id) || 0)} всего</span></div>
      ${actionButton('edit-skill', `Редактировать навык «${skill.name}»`, 'edit', skill.id)}
      ${actionButton('practice', `Начать практику «${skill.name}»`, 'play', skill.id, 'play-button')}</li>`).join('')}${state.skills.length > skills.length ? '<li class="rows-footer"><a class="text-link" href="#skills">Все навыки</a></li>' : ''}</ul>`
      : empty('layers', 'Добавьте первый навык', 'Например, язык, музыка или рисование.');
  }

  function renderSkills() {
    const totals = bySkillTotals();
    $('skill-grid').innerHTML = state.skills.length ? state.skills.map((skill) => `
      <article class="card skill-card"><div class="card-heading">${skillBadge(skill)}${actionButton('edit-skill', `Редактировать навык «${skill.name}»`, 'edit', skill.id)}</div>
      <h2>${escape(skill.name)}</h2>${skill.description ? `<p>${escape(skill.description)}</p>` : ''}
      <div class="skill-footer"><div><strong>${model.duration(totals.get(skill.id) || 0)}</strong><span>Всего практики</span></div>
      ${actionButton('practice', `Начать практику «${skill.name}»`, 'play', skill.id, 'play-button')}</div></article>`).join('')
      : `<div class="card">${empty('layers', 'У вас пока нет навыков', 'Добавьте навык, для которого хотите отслеживать время практики.', button('add-skill', 'Новый навык', 'plus'))}</div>`;
  }

  function recentEntries() {
    return [...state.entries].sort((a, b) => b.startedAt - a.startedAt || b.id.localeCompare(a.id));
  }

  function entryRow(entry, grouped) {
    const skill = skillFor(entry.skillId);
    if (!skill) return '';
    const date = new Date(entry.startedAt);
    const day = model.dayKey(date);
    const time = model.timeKey(date);
    const detail = `<time datetime="${day}T${time}">${grouped ? time : `${day} ${time}`}</time>${grouped && entry.note ? ` · ${escape(entry.note)}` : ''}`;
    return `<li class="row history-row">${skillBadge(skill)}<div class="row-name"><strong>${escape(skill.name)}</strong><span>${detail}</span></div><strong class="row-duration" title="${model.clock(entry.seconds)}">${model.duration(entry.seconds)}</strong>${actionButton('edit-entry', `Редактировать занятие «${skill.name}»`, 'edit', entry.id)}</li>`;
  }

  function renderHistory() {
    const filter = $('history-filter').value;
    const entries = recentEntries().filter((entry) => !filter || entry.skillId === filter);
    $('history-count').textContent = entries.length;
    if (!entries.length) {
      $('history-list').innerHTML = empty('book', 'Записей пока нет', 'Завершите занятие с секундомером или добавьте время вручную.', button('add-entry', 'Добавить время', 'plus'));
      return;
    }
    const groups = new Map();
    for (const entry of entries) {
      const key = model.dayKey(new Date(entry.startedAt));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    $('history-list').innerHTML = [...groups].map(([day, entries]) => `<section class="history-group"><h3><time datetime="${day}">${day}</time></h3><ul class="rows">${entries.map((entry) => entryRow(entry, true)).join('')}</ul></section>`).join('');
  }

  const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  function renderOverview() {
    const now = new Date();
    const week = model.summarize(state.entries, now, 'week');
    const previous = model.summarize(state.entries, model.shiftPeriod(now, 'week', -1), 'week');
    $('week-value').textContent = model.duration(week.seconds);
    if (previous.seconds && week.seconds !== previous.seconds) {
      const difference = week.seconds - previous.seconds;
      $('week-caption').innerHTML = `<span class="week-trend ${difference > 0 ? 'positive' : ''}">${difference > 0 ? '+' : '−'}${model.duration(Math.abs(difference))}</span> к прошлой неделе`;
    } else {
      $('week-caption').textContent = week.seconds ? 'Время практики за неделю' : 'Здесь появится время практики';
    }
    const max = Math.max(1, ...week.bins.map((bin) => bin.seconds));
    const todayIndex = (now.getDay() + 6) % 7;
    $('week-chart').innerHTML = week.bins.map((bin, index) => {
      const marked = index === todayIndex ? 'current' : '';
      return `<div class="mini-column ${marked}" title="${model.dayKey(model.moveDays(week.start, index))} · ${model.duration(bin.seconds)}"><div class="mini-track"><div class="mini-fill" style="--height:${bin.seconds / max * 100}%"></div></div><span>${weekdays[index]}</span></div>`;
    }).join('');
    refreshTimer();
    renderSkillRows();
    const entries = recentEntries().slice(0, 4);
    $('overview-history').innerHTML = entries.length ? `<ul class="rows">${entries.map((entry) => entryRow(entry, false)).join('')}</ul>`
      : empty('book', 'Здесь будут ваши занятия', 'Добавьте время или начните практику с секундомером.');
  }

  function periodLabel(report) {
    const { start, end } = report;
    const startLabel = model.dayKey(start);
    if (period === 'year') return startLabel.slice(0, 4);
    if (period === 'month') return startLabel.slice(0, 7);
    if (period === 'day') return startLabel;
    return `${startLabel} – ${model.dayKey(model.moveDays(end, -1))}`;
  }

  function chartLabel(index) {
    if (period === 'day') return `${model.pad(index * 3)}:00`;
    if (period === 'week') return weekdays[index];
    return model.pad(index + 1);
  }

  function binLabel(start, index) {
    if (period === 'day') return `${chartLabel(index)}–${model.pad((index + 1) * 3)}:00`;
    if (period === 'year') return `${model.dayKey(start).slice(0, 4)}-${chartLabel(index)}`;
    return model.dayKey(model.moveDays(start, index));
  }

  function metric(label, value, symbol, tone) {
    return `<div class="card metric"><span class="metric-icon tone-${tone}">${icon(symbol)}</span><div><span>${label}</span><strong>${value}</strong></div></div>`;
  }

  function renderAnalytics() {
    const report = model.summarize(state.entries, anchor, period, $('analytics-filter').value);
    const { start, bins, totals, seconds, count, activeDays } = report;
    $('analysis-metrics').innerHTML = metric('Время практики', model.duration(seconds), 'timer', 'iris')
      + metric('Занятия', count, 'book', 'mint') + metric('Дни с практикой', activeDays, 'calendar', 'peach');
    $('chart-caption').textContent = periodLabel(report);
    document.querySelector('[data-action="next-period"]').disabled = +start >= +model.periodStart(Date.now(), period);
    document.querySelectorAll('[data-period]').forEach((control) => control.setAttribute('aria-pressed', control.dataset.period === period));
    const maxSeconds = Math.max(1, ...bins.map((bin) => bin.seconds));
    const step = [15, 30, 60, 300, 900, 1800, 3600, 7200, 14400, 28800, 86400].find((item) => item >= maxSeconds / 4) || Math.ceil(maxSeconds / 14400) * 3600;
    const max = step * 4;
    const scale = [4, 3, 2, 1, 0].map((factor) => `<span>${model.duration(step * factor)}</span>`).join('');
    const columns = bins.map((bin, index) => {
      const segments = [...bin.skills].map(([id, value]) => `<span class="bar-segment tone-${colorFor(skillFor(id))}" style="--height:${value / bin.seconds * 100}%"></span>`).join('');
      const label = chartLabel(index);
      const summary = `${binLabel(start, index)} · ${model.duration(bin.seconds)}`;
      const content = bin.seconds ? `<button type="button" class="bar-button" data-chart-bin="${index}" data-summary="${escape(summary)}" aria-label="${escape(summary)}" title="${escape(summary)}"><span class="chart-bar" style="--height:${bin.seconds / max * 100}%">${segments}</span></button>` : '<span class="bar-button"></span>';
      const showLabel = period !== 'month' || index === 0 || (index + 1) % 5 === 0;
      return `<div class="chart-column">${content}<span class="axis-label" aria-hidden="true">${showLabel ? label : ''}</span></div>`;
    }).join('');
    $('analysis-chart').innerHTML = `<div class="chart"><div class="chart-scale" aria-hidden="true">${scale}</div><div class="chart-columns ${period === 'month' ? 'dense' : ''}">${columns}</div></div>`;
    $('chart-detail').textContent = !count ? 'В этом периоде занятий не было.' : period === 'day' ? 'Занятия сгруппированы по времени начала.' : '';
    $('analysis-breakdown').innerHTML = totals.size ? `<ul class="breakdown">${[...totals].sort((a, b) => b[1] - a[1]).map(([id, value]) => {
      const skill = skillFor(id);
      const percentage = Math.round(value / seconds * 100);
      return `<li><div class="breakdown-label"><span class="legend-dot tone-${colorFor(skill)}"></span><strong>${escape(skill?.name || 'Навык')}</strong><span>${model.duration(value)}</span></div><div class="breakdown-track" role="img" aria-label="Доля ${percentage}%"><span class="tone-${colorFor(skill)}" style="--width:${value / seconds * 100}%"></span></div></li>`;
    }).join('')}</ul>` : empty('pie', 'Пока нет данных', 'Записи за выбранный период появятся здесь.');
  }

  function render() {
    refreshFilters();
    if (page === 'overview') renderOverview();
    if (page === 'skills') renderSkills();
    if (page === 'history') renderHistory();
    if (page === 'analytics') renderAnalytics();
  }

  function navigate() {
    const target = location.hash.slice(1);
    page = pages.includes(target) ? target : 'overview';
    for (const name of pages) $(`page-${name}`).hidden = page !== name;
    for (const link of document.querySelectorAll('[data-page]')) {
      if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    render();
    window.scrollTo(0, 0);
  }

  function exportBackup() {
    const errorLabel = $('backup-error');
    errorLabel.hidden = true;
    try {
      const now = Date.now();
      const file = new Blob([model.encodeBackup(load(), now)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      try {
        link.href = url;
        link.download = `cadence-${model.dayKey(new Date(now))}.json`;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      errorLabel.textContent = 'Не удалось экспортировать журнал.';
      errorLabel.hidden = false;
    }
  }

  function confirmImport(backup) {
    editor = { type: 'import', backup };
    $('form-error').hidden = true;
    $('dialog-title').textContent = 'Восстановить журнал из копии?';
    $('editor-fields').innerHTML = `
      <p>Текущие навыки, занятия и секундомер будут заменены данными из файла.</p>
      <p class="backup-summary">Навыков в копии — ${backup.skills.length}. Занятий — ${backup.entries.length}.${backup.timer ? ' Секундомер восстановится на паузе.' : ''}</p>`;
    $('dialog-actions').innerHTML = '<button type="button" class="button secondary" data-action="close-dialog" autofocus>Отмена</button><button type="submit" class="button primary">Восстановить</button>';
    $('editor').showModal();
  }

  async function selectBackup(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    const request = ++importRequest;
    input.value = '';
    if (!file) return;
    const errorLabel = $('backup-error');
    errorLabel.hidden = true;
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error('Файл резервной копии слишком большой.');
      const text = await file.text().catch(() => { throw new Error('Не удалось прочитать файл.'); });
      if (request === importRequest && page === 'data' && !$('editor').open) confirmImport(model.decodeBackup(text));
    } catch (error) {
      if (request !== importRequest) return;
      errorLabel.textContent = error.message;
      errorLabel.hidden = false;
    }
  }

  function openEditor(type, id, after = '') {
    const skill = type === 'skill' ? skillFor(id) : undefined;
    const entry = type === 'entry' ? state.entries.find((item) => item.id === id) : undefined;
    if (id && !skill && !entry) return;
    editor = { type, id, after, entry };
    const dialog = $('editor');
    $('form-error').hidden = true;
    const submit = '<button type="submit" class="button primary">Сохранить</button>';
    const cancel = '<button type="button" class="button secondary" data-action="close-dialog">Отмена</button>';
    if (type === 'skill') {
      const colorLabel = ['Фиолетовый', 'Мятный', 'Персиковый', 'Голубой', 'Розовый', 'Серый'];
      $('dialog-title').textContent = skill ? 'Редактировать навык' : 'Новый навык';
      $('editor-fields').innerHTML = `
        <label>Название<input name="name" required maxlength="60" value="${escape(skill?.name || '')}" placeholder="Например, английский" autofocus></label>
        <label>Описание <span class="optional">необязательно</span><textarea name="description" maxlength="160" rows="2" placeholder="Что вы хотите практиковать?">${escape(skill?.description || '')}</textarea></label>
        <fieldset><legend>Цвет</legend><div class="colors">${model.colors.map((color, index) => `<label class="color-choice tone-${color}" title="${colorLabel[index]}"><input type="radio" name="color" value="${color}" aria-label="${colorLabel[index]}" ${color === colorFor(skill) ? 'checked' : ''}><span></span></label>`).join('')}</div></fieldset>`;
      $('dialog-actions').innerHTML = cancel + submit;
    } else {
      const seconds = entry?.seconds || 0;
      const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      const started = new Date(entry?.startedAt ?? Date.now());
      $('dialog-title').textContent = entry ? 'Редактировать занятие' : 'Добавить время';
      $('editor-fields').innerHTML = `
        <label>Навык<select name="skill" required autofocus>${skillOptions()}</select></label>
        <fieldset><legend>Начало занятия</legend><div class="timestamp-fields">
          <label>Дата<input name="day" required placeholder="YYYY-MM-DD" value="${model.dayKey(started)}"></label>
          <label>Время<input name="time" required placeholder="HH:mm:ss" value="${model.timeKey(started)}"></label>
        </div></fieldset>
        <fieldset><legend>Длительность</legend><div class="duration-fields">${['Часы', 'Минуты', 'Секунды'].map((label, index) => `<label><input type="number" inputmode="numeric" name="${['hours', 'minutes', 'seconds'][index]}" min="0" max="${index ? 59 : 100000}" step="1" value="${time[index]}"><span>${label}</span></label>`).join('')}</div></fieldset>
        <label>Заметка <span class="optional">необязательно</span><textarea name="note" maxlength="300" rows="2" placeholder="Что вы практиковали?">${escape(entry?.note || '')}</textarea></label>`;
      $('editor-form').elements.skill.value = entry?.skillId || skillFor(selectedSkill)?.id || state.skills[0]?.id || '';
      $('dialog-actions').innerHTML = (entry ? actionButton('confirm-delete', 'Удалить занятие', 'trash', '', 'danger') : '') + cancel + submit;
    }
    if (!dialog.open) dialog.showModal();
    else dialog.querySelector('[autofocus]')?.focus();
  }

  function confirmEditor(kind, id) {
    const entry = kind === 'delete' ? state.entries.find((item) => item.id === id) : null;
    editor = { type: kind, id };
    $('form-error').hidden = true;
    $('dialog-title').textContent = entry ? 'Удалить занятие?' : 'Сбросить секундомер?';
    $('editor-fields').textContent = entry ? 'Запись будет удалена из журнала и аналитики.' : 'Время текущего занятия будет сброшено.';
    $('dialog-actions').innerHTML = `<button type="button" class="button secondary" data-action="${entry ? 'cancel-delete' : 'close-dialog'}" autofocus>Отмена</button><button type="submit" class="button destructive">${entry ? 'Удалить' : 'Сбросить'}</button>`;
    if (!$('editor').open) $('editor').showModal();
    else $('editor').querySelector('[autofocus]').focus();
  }

  function showFormError(error) {
    $('form-error').textContent = error.message;
    $('form-error').hidden = false;
  }

  function skillUpdate(snapshot, fields, current) {
    const name = fields.get('name').trim();
    if (!name) throw new Error('Введите название навыка.');
    if (snapshot.skills.some((skill) => skill.id !== current.id && skill.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) {
      throw new Error('Навык с таким названием уже есть.');
    }
    const existing = snapshot.skills.find((skill) => skill.id === current.id);
    const values = { name, description: fields.get('description').trim(), color: fields.get('color') };
    if (existing) Object.assign(existing, values);
    else if (!current.id) snapshot.skills.push({ id: current.newId, ...values });
    else throw new Error('Этого навыка больше нет в журнале.');
  }

  function entryUpdate(snapshot, fields, current) {
    const day = fields.get('day').trim();
    const time = fields.get('time').trim();
    const saved = current.entry && new Date(current.entry.startedAt);
    const startedAt = saved && model.dayKey(saved) === day && model.timeKey(saved) === time
      ? +saved : model.parseLocalDateTime(day, time);
    const values = ['hours', 'minutes', 'seconds'].map((unit) => Number(fields.get(unit)));
    if (!Number.isFinite(startedAt)) throw new Error('Укажите действительную дату в формате YYYY-MM-DD и время в формате HH:mm:ss.');
    if (startedAt >= Date.now() + 1000) throw new Error('Выберите дату и время, которые уже наступили.');
    const seconds = values[0] * 3600 + values[1] * 60 + values[2];
    if (values.some((value, index) => !Number.isInteger(value) || value < 0 || value > (index ? 59 : 100000)) || seconds < 1) {
      throw new Error('Укажите длительность. Минуты и секунды должны быть от 0 до 59.');
    }
    const skillId = fields.get('skill');
    if (!snapshot.skills.some((skill) => skill.id === skillId)) throw new Error('Выберите навык.');
    const record = { skillId, startedAt, seconds, note: fields.get('note').trim() };
    const existing = snapshot.entries.find((entry) => entry.id === current.id);
    if (existing) Object.assign(existing, record);
    else if (!current.id) snapshot.entries.push({ id: current.newId, ...record });
    else throw new Error('Эта запись уже удалена.');
  }

  function newId() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  async function submitEditor(event) {
    event.preventDefault();
    if (!editor || saving) return;
    saving = true;
    const fields = new FormData(event.currentTarget);
    const current = { ...editor, newId: newId() };
    try {
      if (current.type === 'import') {
        await storeSnapshot(() => current.backup);
      } else {
        await commit((snapshot) => {
          if (current.type === 'skill') skillUpdate(snapshot, fields, current);
          if (current.type === 'entry') entryUpdate(snapshot, fields, current);
          if (current.type === 'delete') snapshot.entries = snapshot.entries.filter((entry) => entry.id !== current.id);
          if (current.type === 'discard') {
            if (snapshot.timer?.id !== current.id) throw new Error('Состояние секундомера изменилось в другой вкладке.');
            snapshot.timer = null;
          }
        });
      }
      $('editor').close();
      if (current.type === 'skill' && !current.id) {
        selectedSkill = current.newId;
        if (page === 'overview') refreshTimer();
        if (current.after === 'entry') openEditor('entry');
      }
      notify({ skill: 'Навык сохранён', entry: 'Занятие сохранено', delete: 'Запись удалена', discard: 'Секундомер сброшен', import: 'Журнал восстановлен' }[current.type]);
    } catch (error) {
      showFormError(error);
    } finally {
      saving = false;
    }
  }

  async function runTimer(action, skillId) {
    const current = state.timer;
    const start = action === 'start-timer' || action === 'practice';
    if (start && !skillId) {
      openEditor('skill');
      return;
    }
    if (!start && !current) return;
    if (start && current?.skillId === skillId) {
      location.hash = 'overview';
      return;
    }
    try {
      await commit((snapshot) => {
        const timer = snapshot.timer;
        const now = Date.now();
        if (start) {
          if (timer) throw new Error('Завершите текущее занятие перед запуском нового.');
          if (!snapshot.skills.some((skill) => skill.id === skillId)) throw new Error('Выберите навык.');
          snapshot.timer = model.startTimer(skillId, now, newId());
          return;
        }
        if (timer?.id !== current.id || timer.runningSince !== current.runningSince) {
          throw new Error('Состояние секундомера изменилось в другой вкладке.');
        }
        if (action === 'toggle-timer') snapshot.timer = model.toggleTimer(timer, now);
        if (action === 'finish-timer' && !model.finishTimer(snapshot, now)) {
          throw new Error('Для сохранения нужна хотя бы 1 секунда практики.');
        }
      });
      if (start) {
        selectedSkill = skillId;
        if (page !== 'overview') location.hash = 'overview';
      }
      if (action === 'finish-timer') notify('Занятие сохранено');
    } catch (error) {
      readState();
      render();
      notify(error.message);
    }
  }

  $('editor-form').addEventListener('submit', submitEditor);
  $('backup-file').addEventListener('change', selectBackup);
  $('editor').addEventListener('cancel', (event) => { if (saving) event.preventDefault(); });
  $('timer-skill').addEventListener('change', (event) => { selectedSkill = event.target.value; });
  $('history-filter').addEventListener('change', renderHistory);
  $('analytics-filter').addEventListener('change', renderAnalytics);
  $('period-control').addEventListener('click', (event) => {
    const selection = event.target.closest('[data-period]');
    if (!selection || !model.periods.includes(selection.dataset.period)) return;
    period = selection.dataset.period;
    renderAnalytics();
  });
  $('analysis-chart').addEventListener('click', (event) => {
    const bin = event.target.closest('[data-chart-bin]');
    if (bin) $('chart-detail').textContent = bin.dataset.summary;
  });

  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const { action, id } = target.dataset;
    if (action === 'add-skill') openEditor('skill');
    if (action === 'edit-skill') openEditor('skill', id);
    if (action === 'add-entry') state.skills.length ? openEditor('entry') : openEditor('skill', undefined, 'entry');
    if (action === 'edit-entry') openEditor('entry', id);
    if (action === 'export-backup') exportBackup();
    if (action === 'import-backup') $('backup-file').click();
    if (action === 'close-dialog' && !saving) $('editor').close();
    if (action === 'cancel-delete') openEditor('entry', editor.id);
    if (action === 'confirm-delete') confirmEditor('delete', editor.id);
    if (action === 'discard-timer' && state.timer) confirmEditor('discard', state.timer.id);
    if (action === 'start-timer') runTimer(action, $('timer-skill').value);
    if (['practice', 'toggle-timer', 'finish-timer'].includes(action)) runTimer(action, id);
    if (action === 'previous-period' || action === 'next-period') {
      const next = model.shiftPeriod(anchor, period, action === 'next-period' ? 1 : -1);
      if (+next <= Date.now()) anchor = +next === +model.periodStart(Date.now(), period) ? Date.now() : +next;
      renderAnalytics();
    }
  });

  window.addEventListener('hashchange', navigate);
  window.addEventListener('storage', (event) => {
    if (!demo && (event.key === storageKey || event.key === null)) {
      readState();
      render();
    }
  });
  document.addEventListener('visibilitychange', tick);
  setInterval(tick, 250);

  const demoLink = new URL(location.href);
  demoLink.search = demo ? '' : '?demo=1';
  demoLink.hash = '';
  $('demo-link').href = demoLink.href;
  $('exit-demo').href = demoLink.href;
  $('mobile-demo-link').href = demoLink.href;
  $('mobile-demo-link').textContent = demo ? 'Выйти из демо' : 'Посмотреть пример';
  $('demo-notice').hidden = !demo;
  $('demo-link-label').textContent = demo ? 'Выйти из демо' : 'Посмотреть пример';
  $('storage-label').textContent = demo ? 'Данные примера' : 'Данные на этом устройстве';
  renderToday();
  readState();
  navigate();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The journal remains usable when offline installation is unavailable.
    });
  }
})();
