(() => {
    const S = StudyStats;
    const $ = id => document.getElementById(id);
    const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const date = value => dateFormat.format(new Date(value));
    const short = value => value.slice(5).split('-').reverse().join('.');
    const interval = ({ start, end }) => start === end ? date(start) : date(start) + ' — ' + date(end);
    const number = n => Number(n.toFixed(1)).toLocaleString('ru-RU');
    const duration = n => {
        const minutes = Math.round(n);
        return [minutes >= 60 && Math.floor(minutes / 60) + ' ч', (minutes % 60 || !minutes) && minutes % 60 + ' мин'].filter(Boolean).join(' ');
    };
    function el(tag, text, cls) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    function empty(id, message = 'За этот период нет запланированных дел.') {
        $(id).replaceChildren(el('p', message, 'empty'));
    }
    let type = 'week', mode = 'plan', range = S.period(type, localStudyDate());
    let days, summary;

    function metrics(old, before) {
        const compare = summary.count && old.count;
        $('comparison').textContent = 'Сравнение с периодом ' + interval(before) + (compare ? '' : ' · недостаточно данных');
        $('metrics').replaceChildren();
        const percent = n => number(n) + ' %';
        for (const [label, key, format] of [
            ['Запланировано', 'plan', duration], ['Выполнено дел', 'done', String],
            ['В среднем за день', 'average', duration], ['Выполнение плана', 'rate', percent]
        ]) {
            const item = el('div', null, 'metric');
            const diff = key === 'average' ? Math.round(summary[key]) - Math.round(old[key]) : summary[key] - old[key];
            const amount = key === 'rate' ? number(Math.abs(diff)) + ' п. п.' : format(Math.abs(diff));
            const delta = Math.abs(diff) < 0.05 ? 'Без изменений' : (diff > 0 ? '+ ' : '− ') + amount;
            item.append(el('span', label), el('strong', summary.count ? format(summary[key]) : '—'),
                el('small', compare ? delta : 'Нет сравнения'));
            $('metrics').append(item);
        }
    }

    const tip = $('tooltip');
    function hideTip() { tip.hidden = true; }
    function hotspot(text) {
        const button = el('button');
        button.setAttribute('aria-label', text);
        function show() {
            const box = button.getBoundingClientRect();
            tip.textContent = text;
            tip.hidden = false;
            const x = box.left + (box.width - tip.offsetWidth) / 2;
            tip.style.left = Math.max(6, Math.min(x, innerWidth - tip.offsetWidth - 6)) + 'px';
            tip.style.top = (box.top > tip.offsetHeight + 10 ? box.top - tip.offsetHeight - 8 : box.bottom + 8) + 'px';
        }
        button.onpointerenter = button.onfocus = button.onclick = show;
        button.onpointerleave = button.onblur = hideTip;
        return button;
    }

    // В длинном диапазоне сразу показываем участок с занятиями.
    function revealPeak(id, index) {
        const scroll = $(id).querySelector('.scroll');
        const cell = scroll.querySelectorAll('button')[index];
        if (cell && scroll.scrollWidth > scroll.clientWidth) {
            const x = cell.getBoundingClientRect().left - scroll.getBoundingClientRect().left;
            scroll.scrollLeft = x - (scroll.clientWidth - cell.offsetWidth) / 2;
        }
    }
    window.addEventListener('scroll', hideTip, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
    document.addEventListener('pointerdown', hideTip);

    function plot(points, line = false) {
        const root = el('div', null, 'plot');
        const axis = el('div', null, 'axis');
        const scroll = el('div', null, 'scroll');
        const graph = el('div', null, 'graph');
        if (points.length <= 7 && days.length <= 100) graph.classList.add('compact');
        const peak = Math.max(...points.map(p => p.value));
        const step = peak > 180 ? 30 : peak > 40 ? 5 : 1;
        const max = Math.max(4, Math.ceil(peak / (4 * step)) * 4 * step);
        for (let i = 4; i >= 0; i--) axis.append(el('span', duration(max * i / 4)));
        const width = line ? 62 : points.length <= 8 ? 39 : 17;
        graph.style.minWidth = width * points.length + 'px';
        if (line) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 100 100');
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.setAttribute('aria-hidden', 'true');
            const path = document.createElementNS(svg.namespaceURI, 'polyline');
            path.setAttribute('points', points.map((p,i) => `${100*(i+.5)/points.length},${100-100*p.value/max}`).join(' '));
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke', 'currentColor');
            path.setAttribute('stroke-width', '2.5');
            path.setAttribute('vector-effect', 'non-scaling-stroke');
            svg.append(path);
            graph.append(svg);
        }
        points.forEach((point, i) => {
            const button = hotspot(point.tip);
            const mark = el('i', null, line ? 'point' : 'column');
            mark.style[line ? 'bottom' : 'height'] = 100 * point.value / max + '%';
            button.append(mark);
            if (width > 20 || i % 4 === 1) button.append(el('span', point.label, 'bar-label'));
            graph.append(button);
        });
        scroll.append(graph);
        root.append(axis, scroll);
        return root;
    }

    function bars() {
        $('bars').dataset.mode = mode;
        if (!summary.count) return empty('bars');
        if (mode === 'spent' && !summary.done) return empty('bars', 'Пока нет выполненных дел.');
        $('bars').replaceChildren(plot(days.map(d => ({
            value: d[mode], label: short(d.date),
            tip: `${date(d.date)}\nДел — ${d.count}, выполнено — ${d.done}\nПлан — ${duration(d.plan)}\nВыполнено — ${duration(d.spent)}`
        }))));
        const peak = days.reduce((a,b) => a[mode] >= b[mode] ? a : b);
        revealPeak('bars', days.indexOf(peak));
        if (!summary[mode]) $('bars').append(el('p','Продолжительность дел не указана.'));
    }

    function subjects() {
        if (!summary.plan) return empty('subjects', 'Для диаграммы укажите длительность дел в календаре.');
        const ring = el('div', null, 'donut');
        ring.append(el('strong', duration(summary.plan)));
        const legend = el('div', null, 'legend');
        let offset = 0;
        const slices = summary.groups.map(g => {
            const row = el('div', null, 'subject');
            const dot = el('i');
            dot.style.backgroundColor = g.color;
            const share = 100 * g.minutes / summary.plan;
            row.append(dot, el('span',g.name), el('time',duration(g.minutes)), el('b', number(share) + '%'));
            legend.append(row);
            const start = offset;
            offset += share;
            return `${g.color} ${start}% ${offset}%`;
        });
        ring.style.background = 'conic-gradient(' + slices.join(',') + ')';
        $('subjects').replaceChildren(ring, legend);
    }

    function trend() {
        if (!summary.plan) return empty('trend','Нет данных о длительности занятий.');
        const { scale, points } = S.trend(days);
        const title = { day: 'по дням', week: 'по неделям', month: 'по месяцам' }[scale];
        const high = points.reduce((a,b) => a.plan >= b.plan ? a : b);
        $('trend').replaceChildren(el('p', 'План ' + title + ' · пик ' + interval(high) + ' · ' + duration(high.plan)),
            plot(points.map(p => ({
                label: scale === 'month' ? p.start.slice(5,7) + '.' + p.start.slice(2,4) : short(p.start),
                value: p.plan, tip: interval(p) + '\nПлан — ' + duration(p.plan)
            })), true),
            el('p', `За день  ·  минимум ${duration(summary.min.plan)}  ·  в среднем ${duration(summary.average)}  ·  максимум ${duration(summary.max.plan)}`));
    }

    function goals(today) {
        const goals = getGoals();
        if (!goals.length) return empty('goals','Добавьте цель в календаре и выберите её при создании дела.');
        $('goals').replaceChildren(el('p', 'Прогресс по занятиям выбранного периода'));
        for (const goal of goals) {
            const item = el('div', null, 'goal');
            item.append(el('strong', goal.text));
            if (goal.done) item.append(el('p', 'Цель отмечена выполненной'));
            const record = summary.goals.get(goal.id);
            if (record) {
                const bar = el('progress');
                bar.max = record.total;
                bar.value = record.done;
                bar.setAttribute('aria-label', goal.text);
                item.append(bar, el('p', `${number(100*record.done/record.total)}% · выполнено ${record.done} · осталось ${record.total-record.done}`));
            } else item.append(el('p', 'Нет связанных занятий за период.'));
            if (goal.deadline) {
                const n = S.distance(today, goal.deadline);
                item.append(el('p', date(goal.deadline) + ' · ' + (n === 0 ? 'срок сегодня' : n < 0 ? `${-n} дн. назад` : `до срока ${n} дн.`)));
            }
            $('goals').append(item);
        }
    }

    function heat() {
        $('heatTotal').textContent = summary.done ? 'Выполнено за период · ' + duration(summary.spent) : '';
        if (!summary.count) return empty('heat');
        const peak = Math.max(...days.map(d => d.spent));
        const color = level => level ? `color-mix(in srgb, var(--accent) ${level*25}%, var(--card))` : 'var(--tint)';
        const scroll = el('div', null, 'scroll');
        const grid = el('div', null, 'heat-grid');
        const shortRange = days.length <= 7;
        if (shortRange) grid.classList.add('short');
        else {
            const months = el('div', null, 'months');
            const month = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' });
            const offset = S.weekday(days[0].date);
            days.forEach((day, i) => {
                if (day.date.endsWith('-01') || (i === 0 && +day.date.slice(-2) < 19)) {
                    const label = el('span', month.format(new Date(day.date)));
                    label.style.left = (20 + Math.floor((i + offset) / 7) * 20) + 'px';
                    months.append(label);
                }
            });
            scroll.append(months);
            for (const name of ['Пн','','Ср','','Пт','','Вс']) grid.append(el('span', name));
            for (let i = 0; i < S.weekday(days[0].date); i++) grid.append(el('span'));
        }
        for (const d of days) {
            const cell = hotspot(`${date(d.date)}\nВыполнено дел — ${d.done}\nДлительность — ${duration(d.spent)}`);
            if (shortRange) cell.append(el('span', short(d.date), 'bar-label'));
            cell.style.background = color(peak ? Math.ceil(4*d.spent/peak) : 0);
            grid.append(cell);
        }
        scroll.append(grid);
        const scale = el('div', null, 'scale');
        scale.append(el('span', '0 мин'));
        for (let i = 0; i <= 4; i++) {
            const tile = el('i');
            tile.style.background = color(i);
            scale.append(tile);
        }
        scale.append(el('span', duration(peak)));
        $('heat').replaceChildren(scroll, peak ? scale : el('p', summary.done ? 'Продолжительность выполненных дел не указана.' : 'Пока нет выполненных дел.'));
        if (peak) revealPeak('heat', days.findIndex(d => d.spent === peak));
    }

    function balance(data, today) {
        const root = $('balance');
        root.replaceChildren();
        if (summary.count) {
            for (const [name, value] of [
                ['Распределение', summary.rating],
                ['Самый загруженный день', date(summary.max.date) + ' · ' + duration(summary.max.plan)],
                ['Самый свободный день', date(summary.min.date) + ' · ' + duration(summary.min.plan)],
                ['Дней сверх лимита', summary.over.length]
            ]) {
                const row = el('div', null, 'detail');
                row.append(el('span',name), el('strong',value));
                root.append(row);
            }
            const settings = data.settings;
            const custom = settings && settings.start <= range.end && settings.end >= range.start;
            root.append(el('p', `Лимит календаря — ${duration(MAX_DAY_MINUTES)} в день.` +
                (custom ? ` Для ${interval(settings)} — ${duration(settings.limit)}.` : '') +
                (days.some(d => !d.available) ? ' Исключённые дни не участвуют в оценке равномерности.' : '')));
        } else empty('balance');
        const last = S.lastOptimization();
        $('optimization').textContent = last ? `Последний подбор расписания · изменено дней — ${last.count}. Пиковая нагрузка по сохранённым делам этих дней — ${duration(last.before)} → ${duration(last.after)}.` : '';
        const notes = S.recommendations(days, summary, today, date, duration);
        if (!notes.length) empty('tips', summary.count ? 'Для этого периода нет рекомендаций по переносу дел.' : 'Добавьте дела, чтобы получить рекомендации.');
        else $('tips').replaceChildren(...notes.map(text => el('p',text)));
    }

    function render() {
        hideTip();
        const valid = range.start && range.end && range.start <= range.end &&
            range.start >= '1000-01-01' && range.end <= '9999-12-31' && range.end.length === 10;
        $('report').hidden = !valid;
        $('dates').textContent = valid ? interval(range) : '';
        $('prev').disabled = $('next').disabled = !valid;
        if (!valid) {
            $('status').textContent = 'Выберите обе даты. Конец периода должен быть не раньше начала.';
            return;
        }
        const data = S.snapshot();
        const today = localStudyDate();
        const before = S.previous(type, range);
        days = S.days(range, data);
        summary = S.summarize(days, getCategories());
        $('status').textContent = summary.count ? '' : 'В этом периоде пока нет дел. Выберите другие даты или добавьте дела в календаре.';
        metrics(S.summarize(S.days(before, data)), before);
        bars();
        subjects();
        trend();
        goals(today);
        heat();
        balance(data, today);
    }

    function select(id, fn) {
        const buttons = $(id).querySelectorAll('button');
        buttons.forEach(button => button.onclick = () => {
            buttons.forEach(b => b.setAttribute('aria-pressed',String(b === button)));
            fn(button.dataset.type);
        });
    }
    function update(rangeValue) {
        range = rangeValue;
        $('start').value = range.start;
        $('end').value = range.end;
        render();
    }
    select('period', value => {
        type = value;
        $('custom').hidden = type !== 'custom';
        update(type === 'custom' ? range : S.period(type, localStudyDate()));
    });
    select('mode', value => { mode = value; bars(); });
    $('start').onchange = $('end').onchange = () => update({ start: $('start').value, end: $('end').value });
    function move(step) {
        if (type !== 'custom') return update(S.period(type, range.start, step));
        const n = step * (S.distance(range.start,range.end) + 1);
        update({ start: S.shift(range.start,n), end: S.shift(range.end,n) });
    }
    $('prev').onclick = () => move(-1);
    $('next').onclick = () => move(1);
    $('today').onclick = () => update(S.period(type === 'custom' ? 'week' : type,localStudyDate()));
    $('categories').onclick = () => manageCategories(render);
    let timer;
    window.addEventListener('storage', () => {
        clearTimeout(timer);
        timer = setTimeout(render, 80);
    });
    window.addEventListener('pageshow', event => { if (event.persisted) render(); });
    update(range);
})();
