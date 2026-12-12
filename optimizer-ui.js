(() => {
    const el = name => document.getElementById('opt-' + name);
    const dialog = el('dialog'), result = el('result');
    const undoKey = 'voughtflow-optimization-undo-v1';
    const skipped = new Set();
    let selected = null, preview = null, refreshTimer;

    function currentPeriod() {
        const now = new Date(), start = localStudyDate(now);
        if (selected && selected.start >= start) return selected;
        now.setDate(now.getDate() + 6);
        return { start, end: localStudyDate(now), weekends: false, excluded: [] };
    }
    function readDays(settings, withCalendar = true) {
        const start = Date.parse(settings.start + 'T00:00:00Z');
        const end = Date.parse(settings.end + 'T00:00:00Z');
        const count = (end - start) / 86400000 + 1;
        if (!Number.isInteger(count) || count < 1 || count > 366)
            throw new Error('Выберите период от 1 до 366 дней.');
        return Array.from({ length: count }, (_, i) => {
            const d = new Date(start + i * 86400000);
            const date = d.toISOString().slice(0, 10);
            const args = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
            const available = !settings.excluded.includes(date) &&
                !(settings.weekends && [0, 6].includes(d.getUTCDay()));
            if (!withCalendar) return { date, available };
            return { date, available, tasks: getTasks(...args), done: getDoneIndexes(...args) };
        });
    }
    const shortDate = date => date.split('-').reverse().join('.');
    function refresh() {
        const settings = currentPeriod();
        const days = readDays(settings).filter(day => day.available);
        el('period').textContent = shortDate(settings.start) + ' – ' + shortDate(settings.end) + ' · дней: ' + days.length;
        const loads = days.map(d => getDayMinutes(d.tasks));
        const [rating, advice] = loadBalance(loads);
        el('current').textContent = rating;
        el('advice').textContent = advice;
        el('undo').hidden = !localStorage.getItem(undoKey);
    }
    window.scheduleVarianceRefresh = () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 150);
    };
    function invalidate() {
        preview = null;
        result.replaceChildren();
        el('apply').disabled = true;
    }
    function drawSkips() {
        el('skips').replaceChildren();
        for (const date of [...skipped].sort()) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = shortDate(date) + ' ×';
            button.setAttribute('aria-label', 'Вернуть в расписание ' + shortDate(date));
            button.onclick = () => { skipped.delete(date); drawSkips(); invalidate(); };
            el('skips').append(button);
        }
    }
    el('open').onclick = () => {
        const settings = currentPeriod();
        el('start').min = localStudyDate();
        el('end').min = settings.start;
        el('skip').value = '';
        el('start').value = settings.start;
        el('end').value = settings.end;
        el('weekends').checked = settings.weekends;
        skipped.clear();
        settings.excluded.forEach(date => skipped.add(date));
        drawSkips();
        invalidate();
        if (el('mode').value === 'calendar' && !hasMovableTasks(readDays(settings))) result.textContent = 'В этом периоде нет дел, которые можно перенести.';
        el('notice').textContent = '';
        dialog.showModal();
        dialog.querySelector('.opt-scroll').scrollTop = 0;
    };
    el('start').oninput = () => { el('end').min = el('start').value || localStudyDate(); };
    el('add-skip').onclick = () => {
        const date = el('skip').value;
        if (!date) { el('skip').focus(); return; }
        if (el('mode').value === 'calendar' && (date < el('start').value || date > el('end').value)) {
            el('skip').setCustomValidity('Выберите дату внутри периода.');
            el('skip').reportValidity();
            el('skip').setCustomValidity('');
            return;
        }
        skipped.add(date);
        el('skip').value = '';
        drawSkips();
        invalidate();
    };
    el('form').oninput = invalidate;
    el('cancel').onclick = () => dialog.close();
    el('mode').onchange = () => {
        invalidate();
        const goal = el('mode').value === 'goal';
        el('goal-fields').hidden = el('goal-fields').disabled = !goal;
        el('calendar-fields').hidden = el('calendar-fields').disabled = goal;
        if (goal && !el('goals').children.length) addGoal();
        el('split').parentElement.hidden = goal;
        el('hint').textContent = goal ? 'Календарь сначала подберёт даты для важных дел. Если на неделе мало свободных дней для занятий, он запланирует занятие на каждый из них.' :
            'У выполненных и повторяющихся дел даты останутся прежними.';
        el('calculate').textContent = goal ? 'Показать варианты' : 'Подобрать расписание';
        el('apply').textContent = goal ? 'Добавить в календарь' : 'Применить';
    };
    function updateGoalRows() {
        [...el('goals').children].forEach((row, i, rows) => {
            row.querySelector('legend').textContent = 'Дело ' + (i + 1);
            row.querySelector('.remove-goal').hidden = rows.length === 1;
        });
        invalidate();
    }
    function addGoal() {
        const row = el('goal-template').content.firstElementChild.cloneNode(true);
        const input = name => row.querySelector('[name="' + name + '"]');
        row.querySelector('.opt-goal-actions').before(taskLinks({}, invalidate));
        input('start').min = localStudyDate();
        input('start').value = el('start').value;
        input('end').min = input('start').value;
        input('end').value = el('end').value;
        input('start').oninput = () => { input('end').min = input('start').value; };
        row.querySelector('.remove-goal').onclick = () => { row.remove(); updateGoalRows(); };
        el('goals').append(row);
        updateGoalRows();
        return row;
    }
    el('add-goal').onclick = () => addGoal().querySelector('[name="title"]').focus();
    function planGoals(settings) {
        const goals = [...el('goals').children].map(row => {
            const field = name => row.querySelector('[name="' + name + '"]');
            const title = field('title').value.trim(), start = field('start').value, end = field('end').value;
            if (!title) throw new Error('Введите название каждого дела.');
            if (start < localStudyDate()) throw new Error('Выберите сегодняшнюю или более позднюю дату начала.');
            const weeks = new Map();
            for (const day of readDays({ ...settings, start, end }, false)) {
                if (!day.available) continue;
                // 5 января 1970 — понедельник. Номер недели одинаков для всех её дней.
                const week = Math.floor((Date.parse(day.date) / 86400000 - 4) / 7);
                if (!weeks.has(week)) weeks.set(week, []);
                weeks.get(week).push(day.date);
            }
            if (!weeks.size) throw new Error('Для дела «' + title + '» нет доступных дней.');
            const task = { text: title, minutes: Number(field('minutes').value), priority: field('priority').checked,
                deadline: end, categoryId: field('categoryId').value, goalId: field('goalId').value };
            return { task, start, end, weeks, frequency: Number(field('frequency').value) };
        });
        const options = goalSchedules(goals);
        if (!options.length) throw new Error('Занятия не помещаются в сутки. Измените длительность или период.');
        showGoalOptions({ ...settings, start: goals.map(g => g.start).sort()[0],
            end: goals.map(g => g.end).sort().at(-1) }, options, goals.map(g => g.task));
    }
    function hasMovableTasks(days) {
        return days.some(day => day.tasks.some((task, i) => movableStudyTask(task, day.done.includes(i))));
    }

    function group(parts) {
        const byDay = new Map();
        for (const { entry, date, minutes } of parts) {
            if (!byDay.has(date)) byDay.set(date, new Map());
            const items = byDay.get(date);
            items.set(entry, (items.get(entry) || 0) + minutes);
        }
        return byDay;
    }
    function element(tag, text) {
        const node = document.createElement(tag);
        node.textContent = text;
        return node;
    }
    const taskName = entry => entry.task.text || 'Дело без названия';
    function disclosure(label) {
        const details = document.createElement('details');
        details.append(element('summary', label));
        return details;
    }
    function loadChart(days, before, after) {
        const figure = document.createElement('figure');
        const series = days.map(day => [before, after].map(grouped =>
            [...(grouped.get(day.date)?.values() || [])].reduce((sum, minutes) => sum + minutes, 0)));
        const peak = Math.max(1, ...series.flat());
        figure.append(element('figcaption', 'Нагрузка по дням, мин'));
        const legend = element('div', '');
        legend.className = 'opt-legend';
        legend.append(element('span', 'До'), element('span', 'После'));
        figure.append(legend);
        const plot = element('div', '');
        plot.className = 'opt-plot';
        plot.tabIndex = 0;
        plot.setAttribute('aria-label', 'Сравнение по дням. Прокрутите вправо, чтобы увидеть остальные дни.');
        days.forEach((day, i) => {
            const column = element('div', '');
            column.className = 'opt-column';
            const bars = element('div', '');
            bars.className = 'opt-bars';
            series[i].forEach(minutes => {
                const bar = element('div', '');
                bar.style.height = (minutes / peak * 100) + '%';
                bar.append(element('span', String(minutes)));
                bars.append(bar);
            });
            column.title = shortDate(day.date) + ' · до: ' + series[i][0] + ' мин, после: ' + series[i][1] + ' мин';
            column.append(bars, element('small', shortDate(day.date).slice(0, 5)));
            plot.append(column);
        });
        figure.append(plot);
        return figure;
    }
    function show(days, plan) {
        const before = group(plan.original), after = group(plan.proposed);
        const moved = new Map();
        for (const [date, items] of after) for (const [entry, minutes] of items) {
            if (entry.origin === date && entry.task.minutes === minutes) continue;
            if (!moved.has(entry)) moved.set(entry, []);
            moved.get(entry).push(shortDate(date) + ' (' + minutes + ' мин)');
        }
        result.append(element('h3', 'Предпросмотр'));
        const metrics = element('div', '');
        metrics.className = 'opt-metrics';
        function busiest(grouped) {
            return Math.max(0, ...[...grouped.values()].map(items => [...items.values()].reduce((s, m) => s + m, 0)));
        }
        for (const [label, value] of [
            ['Самый занятый день до', busiest(before) + ' мин'],
            ['Самый занятый день после', busiest(after) + ' мин'],
            ['Переносы заданий', moved.size]
        ]) {
            const card = element('div', '');
            card.append(element('small', label), element('strong', value));
            metrics.append(card);
        }
        result.append(metrics, element('p', plan.better ? 'Занятия распределены ровнее. Общее время: ' +
            plan.original.reduce((sum, p) => sum + p.minutes, 0) + ' мин.' : 'Можно оставить текущее расписание.'));
        for (const warning of plan.warnings) result.append(element('p', warning));
        if (plan.warnings.length) result.append(element('p', 'Пока вы видите прежнее расписание. Измените настройки и попробуйте ещё раз.'));
        result.append(loadChart(days, before, after));
        const moves = disclosure('Перемещённые задания · ' + moved.size);
        const list = document.createElement('ul');
        for (const [entry, targets] of moved)
            list.append(element('li', taskName(entry) + ' · ' + shortDate(entry.origin) + ' → ' + targets.join(', ')));
        moves.append(moved.size ? list : element('p', 'Нет переносов.'));
        const schedule = disclosure('Подробное расписание');
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        for (const label of ['Дата', 'До', 'После']) header.append(element('th', label));
        const rows = table.createTBody();
        const sum = items => [...items.values()].reduce((s, n) => s + n, 0);
        for (const day of days) {
            const row = rows.insertRow();
            row.append(element('th', shortDate(day.date) + (day.available ? '' : ' (искл.)')));
            for (const grouped of [before, after]) {
                const cell = row.insertCell(), items = grouped.get(day.date) || new Map();
                const total = sum(items);
                cell.append(element('strong', total + ' мин'));
                for (const [entry, minutes] of items)
                    cell.append(element('div', (entry.done ? '✓ ' : '') + taskName(entry) + ' · ' + minutes + ' мин'));
            }
        }
        schedule.append(table);
        result.append(schedule, moves);
    }
    el('form').onsubmit = event => {
        event.preventDefault();
        invalidate();
        try {
            const settings = { start: el('start').value, end: el('end').value,
                weekends: el('weekends').checked, excluded: [...skipped] };
            if (el('mode').value === 'goal') {
                planGoals(settings);
                return;
            }
            if (settings.start < localStudyDate()) throw new Error('Период должен начинаться сегодня или позже.');
            const days = readDays(settings);
            localStorage.setItem('voughtflow-load-settings', JSON.stringify({
                ...settings, limit: Number(el('limit').value)
            }));
            selected = settings;
            refresh();
            if (!hasMovableTasks(days)) { result.textContent = 'В этом периоде нет дел, которые можно перенести.'; return; }
            if (!days.some(day => day.available)) throw new Error('Вы исключили все дни. Верните хотя бы один день в расписание.');
            const plan = optimizeStudyDays(days, Number(el('limit').value), el('split').checked);
            show(days, plan);
            preview = { days, plan, settings };
            el('apply').disabled = !plan.better;
        } catch (error) { result.textContent = error.message; }
    };

    function showGoalOptions(settings, options, tasksInForm) {
        result.append(element('h3', 'Выберите расписание'));
        const colors = new Map(), legend = element('ul', '');
        legend.className = 'goal-color-key';
        tasksInForm.forEach((task, i) => {
            const color = 'hsl(' + ((335 + i * 137.508) % 360) + ' 55% 48%)';
            colors.set(task, color);
            const item = element('li', task.text + ' · ' + task.minutes + ' мин');
            item.style.setProperty('--task-color', color);
            legend.append(item);
        });
        result.append(legend);
        const dayMs = 86400000;
        const start = Date.parse(settings.start + 'T00:00:00Z');
        const monday = start - ((new Date(start).getUTCDay() + 6) % 7) * dayMs;
        const end = Date.parse(settings.end + 'T00:00:00Z');
        const lastWeek = Math.floor((end - monday) / (7 * dayMs));
        const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
        const peak = Math.max(...options.map(option => Math.max(...option.loads.values())));
        const navigation = element('div', '');
        navigation.className = 'goal-week-nav';
        const back = element('button', '‹'), forward = element('button', '›');
        back.type = forward.type = 'button';
        back.setAttribute('aria-label', 'Предыдущая неделя');
        forward.setAttribute('aria-label', 'Следующая неделя');
        const range = element('strong', '');
        navigation.append(back, range, forward);
        result.append(navigation);
        let week = 0;
        const charts = [];
        for (const option of options) {
            const card = element('div', '');
            card.className = 'opt-choice';
            const label = element('label', '');
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'goal-schedule';
            radio.onchange = () => {
                preview = { settings, option };
                el('apply').disabled = false;
            };
            label.append(radio, element('strong', option.label));
            const chart = element('div', '');
            chart.className = 'goal-week-chart';
            const caption = element('small', '');
            const detail = disclosure('Занятия на этой неделе');
            const list = element('ul', '');
            detail.append(list);
            charts.push({ chart, caption, list, option });
            card.append(label, chart, caption, detail);
            result.append(card);
        }
        function drawWeek() {
            const dates = weekdays.map((_, i) => new Date(monday + (7 * week + i) * dayMs).toISOString().slice(0, 10));
            range.textContent = shortDate(dates[0]) + ' – ' + shortDate(dates[6]);
            back.disabled = week === 0;
            forward.disabled = week === lastWeek;
            for (const { chart, caption, list, option } of charts) {
                chart.replaceChildren();
                list.replaceChildren();
                let total = 0;
                dates.forEach((date, i) => {
                    const inside = date >= settings.start && date <= settings.end;
                    const value = option.loads.get(date) || 0;
                    const tasks = option.byDay.get(date) || [];
                    const names = tasks.map(t => (t.priority ? '★ ' : '') + t.text + ' · ' + t.minutes + ' мин').join(', ');
                    if (tasks.length) list.append(element('li', shortDate(date) + ' · ' + names));
                    total += value;
                    const column = element('div', '');
                    const excluded = settings.excluded.includes(date) || (settings.weekends && i >= 5);
                    const status = !inside ? 'Вне периода' : excluded ? 'Исключённый день' : value + ' мин';
                    column.title = shortDate(date) + ' · ' + (names || status);
                    column.setAttribute('aria-label', column.title);
                    column.setAttribute('role', 'img');
                    const track = element('div', '');
                    track.className = 'goal-bar-track';
                    const bar = element('div', '');
                    bar.style.height = (100 * value / peak) + '%';
                    for (const task of tasks) {
                        const segment = document.createElement('i');
                        segment.style.backgroundColor = colors.get(task);
                        segment.style.height = (100 * task.minutes / value) + '%';
                        segment.title = task.text + ' · ' + task.minutes + ' мин';
                        bar.append(segment);
                    }
                    bar.append(element('span', inside && !excluded ? value : '—'));
                    track.append(bar);
                    column.append(track, element('small', weekdays[i] + ' ' + date.slice(-2)));
                    chart.append(column);
                });
                if (!total) list.append(element('li', 'На этой неделе занятий нет.'));
                caption.textContent = 'За неделю ' + total + ' мин · за весь план ' + formatTime(option.total);
            }
        }
        back.onclick = () => { week--; drawWeek(); };
        forward.onclick = () => { week++; drawWeek(); };
        drawWeek();
    }
    function goalChanges(option, settings) {
        const key = 'voughtflow-goal-rest';
        const changes = [{ key, old: localStorage.getItem(key), next: JSON.stringify(settings) }];
        option.byDay.forEach((tasks, date) => {
            const key = 'tasks-' + date, old = localStorage.getItem(key);
            const stored = parseStoredTasks(old);
            const count = stored.length;
            stored.push(...tasks);
            changes.push({ key, old, next: JSON.stringify(stored) });
            // Сгенерированные недельные повторы идут после записанных заданий.
            const { year, month, day } = parseDateKey(key);
            const doneKey = 'done-' + date;
            const existingCount = getTasks(year, month, day).length;
            const done = getDoneIndexes(year, month, day).filter(n => n >= 0 && n < existingCount);
            const shifted = done.map(n => n < count ? n : n + tasks.length);
            changes.push({ key: doneKey, old: localStorage.getItem(doneKey), next: shifted.length ? JSON.stringify(shifted) : null });
        });
        return changes;
    }
    function changesFor(days, plan) {
        const after = group(plan.proposed), changes = [];
        for (const day of days) {
            const storedCount = parseStoredTasks(localStorage.getItem('tasks-' + day.date)).length;
            // Календарь добавляет виртуальные недельные повторы после сохранённых дел.
            const virtual = entry => entry.origin === day.date && entry.index >= storedCount;
            const items = [...(after.get(day.date) || [])].sort(([a], [b]) =>
                Number(virtual(a)) - Number(virtual(b)) ||
                Number(b.origin === day.date) - Number(a.origin === day.date) || a.index - b.index);
            if (items.length === day.tasks.length && items.every(([e, m], i) =>
                e.origin === day.date && e.index === i && e.task.minutes === m)) continue;
            const tasks = items.filter(([entry]) => !virtual(entry)).map(([entry, minutes]) => ({ ...entry.task, minutes }));
            const done = items.flatMap(([entry], index) => entry.done ? [index] : []);
            for (const [prefix, values] of [['tasks-', tasks], ['done-', done]]) {
                const key = prefix + day.date;
                changes.push({ key, old: localStorage.getItem(key), next: values.length ? JSON.stringify(values) : null });
            }
        }
        return changes;
    }
    function write(key, value) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
    }
    function commit(changes, reverse) {
        const from = reverse ? 'next' : 'old', to = reverse ? 'old' : 'next';
        if (changes.some(change => localStorage.getItem(change.key) !== change[from]))
            throw new Error('Дела изменились после расчёта. Текущие записи сохранены.');
        // Если запись не удалась (например, исчерпана квота), возвращаем исходные значения.
        const written = [];
        try {
            for (const change of changes) { write(change.key, change[to]); written.push(change); }
            write(undoKey, reverse ? null : JSON.stringify(changes));
        } catch (error) {
            for (const change of written.reverse()) write(change.key, change[from]);
            throw error;
        }
    }
    function updateView() {
        renderCalendar();
        renderRightMenu();
        if (taskSearchInput.value.trim()) searchSavedTasks(taskSearchInput.value);
        refresh();
    }
    const withLock = fn => navigator.locks ? navigator.locks.request(undoKey, fn) : fn();
    el('apply').onclick = async () => {
        try {
            await withLock(() => {
                if (!preview) return;
                const { days, plan, settings, option } = preview;
                if (settings.start < localStudyDate() || (!option && JSON.stringify(days) !== JSON.stringify(readDays(settings))))
                    throw new Error('Календарь изменился. Повторите расчёт.');
                commit(option ? goalChanges(option, settings) : changesFor(days, plan), false);
                invalidate();
                dialog.close();
                updateView();
                el('notice').textContent = option ? 'План добавлен. Дата первого занятия: ' + shortDate([...option.byDay.keys()].sort()[0]) + '.' : 'Дела перенесены в календаре.';
            });
        } catch (error) { invalidate(); result.textContent = error.message; }
    };
    el('undo').onclick = async () => {
        try {
            await withLock(() => {
                const changes = JSON.parse(localStorage.getItem(undoKey));
                if (!changes) return;
                commit(changes, true);
                updateView();
                el('notice').textContent = 'Вы вернулись к прежнему расписанию.';
            });
        } catch (error) { el('notice').textContent = error.message; }
    };
    window.addEventListener('storage', window.scheduleVarianceRefresh);
    refresh();
})();
