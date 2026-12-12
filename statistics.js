const StudyStats = (() => {
    // ISO-даты обозначают местные календарные дни. Арифметика UTC не зависит от смены часового пояса.
    const DAY = 86400000;
    const iso = ms => new Date(ms).toISOString().slice(0, 10);
    const shift = (date, n) => iso(Date.parse(date) + n * DAY);
    const distance = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
    const weekday = date => (new Date(date).getUTCDay() + 6) % 7;

    function period(type, anchor, offset = 0) {
        if (type === 'week') {
            const start = shift(anchor, offset * 7 - weekday(anchor));
            return { start, end: shift(start, 6) };
        }
        const size = { month: 1, quarter: 3, year: 12 }[type];
        const d = new Date(anchor);
        const month = (Math.floor(d.getUTCMonth() / size) + offset) * size;
        return { start: iso(Date.UTC(d.getUTCFullYear(), month, 1)),
            end: iso(Date.UTC(d.getUTCFullYear(), month + size, 0)) };
    }

    function previous(type, range) {
        return type === 'custom'
            ? { start: shift(range.start, -distance(range.start, range.end) - 1), end: shift(range.start, -1) }
            : period(type, range.start, -1);
    }

    function readJSON(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
    }

    function snapshot() {
        const tasks = new Map(), sources = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!parseDateKey(key)) continue;
            const items = parseStoredTasks(localStorage.getItem(key));
            tasks.set(key, items);
            if (items.some(t => t.repeatWeekly)) sources.push(key);
        }
        return { tasks, sources, skips: getRepeatSkips(), settings: readJSON('voughtflow-load-settings'),
            goalRest: readJSON('voughtflow-goal-rest') };
    }

    function days({ start, end }, data) {
        const result = [];
        const settings = data.settings;
        for (let ms = Date.parse(start); ms <= Date.parse(end); ms += DAY) {
            const date = iso(ms);
            const { year, month, day } = parseDateKey('tasks-' + date);
            const tasks = getTasks(year, month, day, data);
            const marks = new Set(getDoneIndexes(year, month, day));
            const completed = tasks.filter((_, i) => marks.has(i));
            const custom = settings && date >= settings.start && date <= settings.end;
            const rest = [settings, data.goalRest].some(rule => rule && date >= rule.start && date <= rule.end &&
                (rule.excluded.includes(date) || (rule.weekends && weekday(date) >= 5)));
            result.push({ date, tasks, marks, count: tasks.length, done: completed.length,
                plan: getDayMinutes(tasks), spent: getDayMinutes(completed),
                available: !rest, limit: custom ? settings.limit : MAX_DAY_MINUTES });
        }
        return result;
    }

    function summarize(days, categories = []) {
        const groups = new Map(categories.map(c => [c.id, { ...c, minutes: 0 }]));
        groups.set('', { name: 'Другое', color: '#968fa8', minutes: 0 });
        const goals = new Map();
        let count = 0, done = 0, plan = 0, spent = 0;
        for (const day of days) {
            count += day.count;
            done += day.done;
            plan += day.plan;
            spent += day.spent;
            day.tasks.forEach((task, i) => {
                (groups.get(task.categoryId) || groups.get('')).minutes += task.minutes;
                if (!task.goalId) return;
                const g = goals.get(task.goalId) || { total: 0, done: 0 };
                g.total++;
                if (day.marks.has(i)) g.done++;
                goals.set(task.goalId, g);
            });
        }
        const ranked = [...days].sort((a,b) => a.plan - b.plan);
        const available = days.filter(d => d.available);
        const rating = available.length < 2 ? 'Недостаточно данных' : loadBalance(available.map(d => d.plan))[0];
        return { count, done, plan, spent, average: plan / days.length, rate: count ? 100 * done / count : null,
            groups: [...groups.values()].filter(g => g.minutes).sort((a,b) => b.minutes - a.minutes),
            goals, rating, min: ranked[0], max: ranked.at(-1), over: days.filter(d => d.plan > d.limit) };
    }

    function trend(days) {
        const scale = days.length <= 7 ? 'day' : days.length <= 100 ? 'week' : 'month';
        const buckets = new Map();
        for (const d of days) {
            const key = scale === 'month' ? d.date.slice(0, 7) :
                scale === 'week' ? shift(d.date, -weekday(d.date)) : d.date;
            const group = buckets.get(key) || { start: d.date, plan: 0 };
            group.end = d.date;
            group.plan += d.plan;
            buckets.set(key, group);
        }
        return { scale, points: [...buckets.values()] };
    }

    function lastOptimization() {
        const changes = readJSON('voughtflow-optimization-undo-v1');
        if (!Array.isArray(changes)) return null;
        const rows = changes.filter(c => c.key.startsWith('tasks-'));
        if (!rows.length) return null;
        const peak = field => Math.max(...rows.map(c => getDayMinutes(parseStoredTasks(c[field]))));
        return { count: rows.length, before: peak('old'), after: peak('next') };
    }

    function recommendations(days, summary, today, fmt, duration) {
        const notes = [];
        const upcoming = days.filter(d => d.date >= today);
        const over = summary.over.find(d => d.date >= today) || summary.over[0];
        if (over) notes.push(`${fmt(over.date)} план превышает лимит ${duration(over.limit)} на ${duration(over.plan - over.limit)}.`);
        const rest = upcoming.find(d => !d.available && d.count > d.done);
        if (rest) notes.push(`На ${fmt(rest.date)} назначены дела, хотя день исключён из расписания. Проверьте, можно ли сохранить его для отдыха.`);
        const due = days.flatMap(d => d.tasks.filter((t, i) => !d.marks.has(i) && t.deadline &&
            t.deadline >= today && t.deadline <= shift(today, 3)));
        if (due.length) notes.push(`До срока осталось не больше трёх дней. Проверьте «${due[0].text}» (${fmt(due[0].deadline)}). Всего таких дел — ${due.length}.`);
        const active = upcoming.filter(d => d.available && d.plan > 0).sort((a,b) => a.plan - b.plan);
        const uneven = summary.rating === 'Неравномерная' || summary.rating === 'Умеренно неравномерная';
        for (const from of [...upcoming].sort((a,b) => b.plan - a.plan)) {
            if (from.available && from.plan <= from.limit && (!uneven || from.plan <= summary.average)) continue;
            for (const [i,t] of from.tasks.entries()) {
                if (!movableStudyTask(t, from.marks.has(i)) || !t.minutes || t.priority) continue;
                const to = active.find(d => d !== from && (!t.deadline || d.date <= t.deadline) &&
                    d.plan + t.minutes <= d.limit && (!from.available || d.plan + t.minutes < from.plan));
                if (!to) continue;
                notes.push(`Можно перенести «${t.text || 'Без названия'}» с ${fmt(from.date)} на ${fmt(to.date)}. Тогда в этот день будет ${duration(to.plan + t.minutes)} занятий.`);
                return notes;
            }
        }
        if (over && over.date >= today) notes.push('Проверьте объём заданий. Среди уже занятых дней нет подходящего варианта переноса с учётом ограничений.');
        else if (uneven && active.length === 1 && upcoming.length > 1)
            notes.push('Занятия сосредоточены в одном дне. При планировании оставьте свободные дни для отдыха.');
        return notes;
    }

    return { shift, distance, weekday, period, previous, snapshot, days, summarize, trend, lastOptimization, recommendations };
})();
