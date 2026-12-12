// Даты в формате YYYY-MM-DD можно сравнивать в хронологическом порядке.
function loadVariance(loads) {
    if (!loads.length) return 0;
    const mean = loads.reduce((sum, x) => sum + x, 0) / loads.length;
    const meanSquare = loads.reduce((sum, x) => sum + x * x, 0) / loads.length;
    return Math.max(0, meanSquare - mean * mean);
}

function localStudyDate(date = new Date()) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')].join('-');
}

function loadBalance(loads) {
    const mean = loads.reduce((sum, minutes) => sum + minutes, 0) / loads.length;
    if (!(mean > 0)) return ['Недостаточно данных', 'Добавьте дело на один из доступных дней и укажите, сколько времени оно займёт.'];
    // Коэффициент вариации безразмерен: оценка сохраняется при смене масштаба.
    const relative = Math.sqrt(loadVariance(loads)) / mean;
    if (relative <= 0.25) return ['Равномерная', 'Дневная нагрузка примерно одинакова. Можно оставить расписание как есть.'];
    if (relative <= 0.5) return ['Умеренно неравномерная', 'Некоторые дни загружены сильнее. Попробуйте перенести одно дело на более свободный день.'];
    return ['Неравномерная', 'Одни дни заметно загруженнее других. Нажмите «Подобрать расписание», чтобы посмотреть, какие дела можно перенести.'];
}

function movableStudyTask(task, done) {
    return !done && task.timeMode !== 'interval' && !task.repeatWeekly && !task.repeatOccurrenceId;
}

// Для каждого дела выбираем разные дни внутри календарной недели.
// Приоритетные дела выбирают даты первыми. Следующие учитывают уже занятые минуты.
function goalSchedules(goals) {
    const ordered = [...goals].sort((a, b) => Number(b.task.priority) - Number(a.task.priority));
    const options = [], seen = new Set();
    for (const style of ['Равномерно по неделе', 'Ближе к началу недели', 'Ближе к концу недели']) {
        const byDay = new Map(), loads = new Map();
        for (const goal of ordered) {
            for (const dates of goal.weeks.values()) {
                const remaining = [...dates];
                const count = Math.min(dates.length, goal.frequency);
                for (let i = 0; i < count; i++) {
                    const target = style === 'Ближе к началу недели' ? 0 :
                        style === 'Ближе к концу недели' ? dates.length - 1 :
                        (count === 1 ? (dates.length - 1) / 2 : i * (dates.length - 1) / (count - 1));
                    const distance = date => Math.abs(dates.indexOf(date) - target);
                    remaining.sort((a, b) => (loads.get(a) || 0) - (loads.get(b) || 0) || distance(a) - distance(b));
                    const date = remaining.shift();
                    if (!byDay.has(date)) byDay.set(date, []);
                    byDay.get(date).push(goal.task);
                    loads.set(date, (loads.get(date) || 0) + goal.task.minutes);
                }
            }
        }
        if ([...loads.values()].some(minutes => minutes > 1440)) continue;
        const key = JSON.stringify([...byDay].sort(([a], [b]) => a.localeCompare(b)));
        if (seen.has(key)) continue;
        seen.add(key);
        options.push({ label: style, byDay, loads, total: [...loads.values()].reduce((sum, m) => sum + m, 0) });
    }
    return options;
}

function preservesStudyTime(entries, parts) {
    const minutes = new Map();
    for (const part of parts) {
        if (!Number.isSafeInteger(part.minutes) || part.minutes < 0) return false;
        minutes.set(part.entry, (minutes.get(part.entry) || 0) + part.minutes);
    }
    // Проверка по исходному заданию также обнаруживает потерянные дела на 0 минут.
    return minutes.size === entries.length && entries.every(e => minutes.get(e) === e.task.minutes);
}

function optimizeStudyDays(days, limit, split, today = localStudyDate()) {
    const available = days.filter(day => day.available).map(day => day.date);
    const loads = new Map(available.map(date => [date, 0]));
    const entries = days.flatMap(day => day.tasks.map((task, index) => ({
        task, index, origin: day.date, done: day.done.includes(index)
    })));
    const original = entries.map(entry => ({ entry, date: entry.origin, minutes: entry.task.minutes }));
    const movable = entry => movableStudyTask(entry.task, entry.done);
    const placed = original.filter(part => !movable(part.entry));
    const pending = entries.filter(movable).sort((a, b) =>
        (a.task.deadline || '9999').localeCompare(b.task.deadline || '9999') ||
        Number(Boolean(b.task.priority)) - Number(Boolean(a.task.priority)) ||
        b.task.minutes - a.task.minutes);
    const warnings = [];
    for (const part of placed) {
        if (loads.has(part.date)) loads.set(part.date, loads.get(part.date) + part.minutes);
    }
    for (const [date, minutes] of loads) {
        if (minutes > limit) warnings.push(date + ': закреплённые дела уже занимают больше времени, чем вы отвели на день.');
    }
    function allowed(entry, date) {
        return date >= today && (!entry.task.deadline || date <= entry.task.deadline);
    }
    for (const entry of pending) {
        const dates = available.filter(date => allowed(entry, date)).sort((a, b) =>
            loads.get(a) - loads.get(b) || Number(b === entry.origin) - Number(a === entry.origin));
        const minutes = entry.task.minutes;
        const pieces = [];
        if (split && minutes >= 60 && dates.length > 1) {
            // Поднимаем самые низкие столбцы нагрузки до общего уровня.
            // Двоичный поиск уровня заменяет перебор каждой отдельной минуты.
            const capacity = level => dates.reduce((sum, d) => sum + Math.max(0, level - loads.get(d)), 0);
            if (capacity(limit) >= minutes) {
                let low = 0, high = limit;
                while (low < high) {
                    const mid = Math.floor((low + high + 1) / 2);
                    if (capacity(mid) <= minutes) low = mid;
                    else high = mid - 1;
                }
                let remainder = minutes - capacity(low);
                for (const date of dates) {
                    let amount = Math.max(0, low - loads.get(date));
                    if (remainder && loads.get(date) <= low) { amount++; remainder--; }
                    if (amount) pieces.push({ entry, date, minutes: amount });
                }
            }
        } else {
            const date = dates.find(d => loads.get(d) + minutes <= limit);
            if (date) pieces.push({ entry, date, minutes });
        }
        if (!pieces.length) {
            warnings.push((entry.task.text || 'Дело') + ' (' + entry.origin + '): до срока не хватает времени при таком дневном лимите.');
        }
        for (const part of pieces) {
            placed.push(part);
            loads.set(part.date, loads.get(part.date) + part.minutes);
        }
    }
    const totals = parts => {
        const sums = new Map(available.map(date => [date, 0]));
        for (const p of parts) if (sums.has(p.date)) sums.set(p.date, sums.get(p.date) + p.minutes);
        return [...sums.values()];
    };
    const originalLoads = totals(original);
    const before = loadVariance(originalLoads);
    // При постоянной сумме минут дисперсия уменьшается вместе с суммой квадратов.
    // Перенос net минут из A в B выгоден при net * (A - B - net) > 0.
    const flexible = placed.filter(p => movable(p.entry));
    let checks = 0;
    function improve() {
        for (const p of flexible) {
            for (const date of available) {
                if (++checks > 50000) return false;
                if (!allowed(p.entry, date)) continue;
                const a = loads.get(p.date), b = loads.get(date);
                if (p.minutes > 0 && a - b > p.minutes && b + p.minutes <= limit) {
                    loads.set(p.date, a - p.minutes);
                    loads.set(date, b + p.minutes);
                    p.date = date;
                    return true;
                }
            }
        }
        for (let i = 0; i < flexible.length; i++) {
            const p = flexible[i];
            for (let j = i + 1; j < flexible.length; j++) {
                if (++checks > 50000) return false;
                const q = flexible[j], net = p.minutes - q.minutes;
                const a = loads.get(p.date), b = loads.get(q.date);
                if (p.date === q.date || net * (a - b - net) <= 0 ||
                    a - net > limit || b + net > limit ||
                    !allowed(p.entry, q.date) || !allowed(q.entry, p.date)) continue;
                loads.set(p.date, a - net);
                loads.set(q.date, b + net);
                [p.date, q.date] = [q.date, p.date];
                return true;
            }
        }
        return false;
    }
    if (!warnings.length) for (let pass = 0; pass < 100 && improve(); pass++) {}
    if (!warnings.length && !preservesStudyTime(entries, placed))
        warnings.push('Не удалось распределить дела так, чтобы каждое заняло столько же времени. Расписание осталось прежним.');
    let after = loadVariance([...loads.values()]);
    const better = !warnings.length && after < before - 1e-9;
    if (!better) {
        after = before;
        const invalidDate = original.some(p => movable(p.entry) &&
            (!loads.has(p.date) || !allowed(p.entry, p.date)));
        if (!warnings.length && (invalidDate || originalLoads.some(value => value > limit))) {
            warnings.push('В выбранные дни не удалось распределить дела ровнее. Попробуйте продлить период или изменить дневной лимит.');
        }
    }
    return { before, after, better, original, proposed: better ? placed : original, warnings };
}
