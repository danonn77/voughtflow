const MONTHS = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const MONTHS_GENITIVE = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

const WEEKDAYS_FULL = [
    'Понедельник', 'Вторник', 'Среда', 'Четверг',
    'Пятница', 'Суббота', 'Воскресенье'
];

const MAX_DAY_MINUTES = 720;
const MAX_WEEK_MINUTES = 12 * 60 * 7;

let currentDate = new Date();
currentDate.setDate(1);

const calendarWeeksEl = document.getElementById('calendarWeeks');
const monthTitleEl = document.getElementById('monthTitle');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const todayBtn = document.getElementById('todayBtn');

const dayModal = document.getElementById('dayModal');
const dayModalClose = document.getElementById('dayModalClose');
const dayModalDate = document.getElementById('dayModalDate');
const dayModalTitle = document.getElementById('dayModalTitle');
const dayModalWeekday = document.getElementById('dayModalWeekday');
const dayModalSave = document.getElementById('dayModalSave');
const dayModalClear = document.getElementById('dayModalClear');
const dayLoadValue = document.getElementById('dayLoadValue');
const dayLoadFill = document.getElementById('dayLoadFill');
const dayTotalTime = document.getElementById('dayTotalTime');
const dayLoadStatus = document.getElementById('dayLoadStatus');
const tasksList = document.getElementById('tasksList');
const addTaskBtn = document.getElementById('addTaskBtn');

let openDay = { year: null, month: null, day: null, dayEl: null, weekRow: null, weekDays: null };
let currentTasks = [];

const menuDate = document.getElementById('menuDate');
const rightTodayDate = document.getElementById('rightTodayDate');
const rightTaskCount = document.getElementById('rightTaskCount');
const rightTaskDone = document.getElementById('rightTaskDone');
const rightTotalTime = document.getElementById('rightTotalTime');
const rightLoadPercent = document.getElementById('rightLoadPercent');
const rightLoadFill = document.getElementById('rightLoadFill');
const rightTasksList = document.getElementById('rightTasksList');

function getStorageKey(year, month, day) {
    const m = String(month + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `tasks-${year}-${m}-${d}`;
}

function getTasks(year, month, day) {
    const raw = localStorage.getItem(getStorageKey(year, month, day));
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed.map(t => ({
                text: String(t.text || ''),
                minutes: Number(t.minutes) || 0
            }));
        }
        return [];
    } catch (e) {
        return [{ text: raw, minutes: 0 }];
    }
}

function saveTasks(year, month, day, tasks) {
    const key = getStorageKey(year, month, day);
    const filtered = tasks.filter(t => t.text.trim() || t.minutes > 0);
    if (filtered.length === 0) {
        localStorage.removeItem(key);
    } else {
        localStorage.setItem(key, JSON.stringify(filtered));
    }
}

function isToday(year, month, day) {
    const now = new Date();
    return now.getFullYear() === year &&
           now.getMonth() === month &&
           now.getDate() === day;
}

function getDayMinutes(tasks) {
    return tasks.reduce((sum, t) => sum + (Number(t.minutes) || 0), 0);
}

function calcPercent(minutes, max) {
    let p = Math.round((minutes / max) * 100);
    if (p > 100) p = 100;
    return p;
}

function getLevel(percent) {
    if (percent <= 33) return 'level-low';
    if (percent <= 66) return 'level-mid';
    return 'level-high';
}

function formatTime(minutes) {
    if (minutes < 60) return minutes + ' мин';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (m === 0) return h + ' ч';
    return h + ' ч ' + m + ' мин';
}

function getDoneStorageKey(year, month, day) {
    const m = String(month + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `done-${year}-${m}-${d}`;
}

function getDoneIndexes(year, month, day) {
    const raw = localStorage.getItem(getDoneStorageKey(year, month, day));
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function saveDoneIndexes(year, month, day, indexes) {
    localStorage.setItem(getDoneStorageKey(year, month, day), JSON.stringify(indexes));
}

function toggleTaskDone(year, month, day, taskIndex) {
    const done = getDoneIndexes(year, month, day);
    const pos = done.indexOf(taskIndex);
    if (pos === -1) {
        done.push(taskIndex);
    } else {
        done.splice(pos, 1);
    }
    saveDoneIndexes(year, month, day, done);
}

function updateDayMiniBar(dayEl, percent) {
    const fill = dayEl.querySelector('.day-mini-fill');
    if (!fill) return;
    fill.classList.remove('level-low', 'level-mid', 'level-high');
    fill.classList.add(getLevel(percent));
    fill.style.width = percent + '%';
}

function updateWeekLoad(weekRow, weekDays) {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    let totalMinutes = 0;
    weekDays.forEach(day => {
        if (day !== null) {
            totalMinutes += getDayMinutes(getTasks(year, month, day));
        }
    });

    const percent = calcPercent(totalMinutes, MAX_WEEK_MINUTES);

    const fill = weekRow.querySelector('.load-fill');
    const percentEl = weekRow.querySelector('.load-percent');

    if (!fill || !percentEl) return;

    fill.classList.remove('level-low', 'level-mid', 'level-high');
    percentEl.classList.remove('level-low', 'level-mid', 'level-high');

    const level = getLevel(percent);
    fill.classList.add(level);
    percentEl.classList.add(level);

    fill.style.height = percent + '%';
    percentEl.textContent = percent + '%';
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function refreshDay(dayEl, weekRow, weekDays, year, month, day) {
    const tasks = getTasks(year, month, day);
    const preview = dayEl.querySelector('.day-preview');

    if (tasks.length === 0) {
        preview.innerHTML = 'План...';
        preview.classList.add('empty-text');
    } else {
        preview.classList.remove('empty-text');
        let html = '';
        const shown = tasks.slice(0, 3);
        shown.forEach((task, i) => {
            const text = (task.text || 'Без названия').trim();
            const shortText = text.length > 18 ? text.slice(0, 18) + '…' : text;
            const timeStr = task.minutes > 0 ? formatTime(task.minutes) : '';
            html += `<span class="day-task-preview">${i + 1}. ${escapeHtml(shortText)}`;
            if (timeStr) html += ` <span class="day-task-time">${timeStr}</span>`;
            html += `</span>`;
        });
        if (tasks.length > 3) {
            html += `<span class="day-task-preview" style="color: var(--text-faint);">+ ещё ${tasks.length - 3}</span>`;
        }
        const total = getDayMinutes(tasks);
        html += `<span class="day-total-hours">Итого: ${formatTime(total)}</span>`;
        preview.innerHTML = html;
    }

    const totalMin = getDayMinutes(tasks);
    const dayPercent = calcPercent(totalMin, MAX_DAY_MINUTES);
    updateDayMiniBar(dayEl, dayPercent);

    updateWeekLoad(weekRow, weekDays);
}

function updateMenuDate() {
    if (!menuDate) return;
    const now = new Date();
    const days = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
                    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    menuDate.textContent = `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]}`;
}

function renderRightMenu() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();

    const days = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
                    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

    if (rightTodayDate) {
        rightTodayDate.textContent = `${days[now.getDay()]}, ${day} ${months[month]}`;
    }

    const tasks = getTasks(year, month, day);
    const doneIndexes = getDoneIndexes(year, month, day);

    if (rightTaskCount) rightTaskCount.textContent = tasks.length;
    if (rightTaskDone) rightTaskDone.textContent = doneIndexes.length;

    const totalMinutes = getDayMinutes(tasks);
    if (rightTotalTime) rightTotalTime.textContent = formatTime(totalMinutes);

    const percent = calcPercent(totalMinutes, MAX_DAY_MINUTES);
    if (rightLoadPercent) rightLoadPercent.textContent = percent + '%';
    if (rightLoadFill) {
        rightLoadFill.style.width = percent + '%';
        rightLoadFill.classList.remove('level-low', 'level-mid', 'level-high');
        rightLoadFill.classList.add(getLevel(percent));
    }

    if (!rightTasksList) return;
    rightTasksList.innerHTML = '';

    if (tasks.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'right-empty';
        empty.textContent = 'Пока нет дел на сегодня';
        rightTasksList.appendChild(empty);
        return;
    }

    tasks.forEach((task, index) => {
        const done = doneIndexes.includes(index);
        const item = document.createElement('div');
        item.className = 'right-task' + (done ? ' done' : '');

        const checkbox = document.createElement('div');
        checkbox.className = 'right-task-checkbox';
        checkbox.addEventListener('click', () => {
            toggleTaskDone(year, month, day, index);
            renderRightMenu();
        });
        item.appendChild(checkbox);

        const body = document.createElement('div');
        body.className = 'right-task-body';

        const title = document.createElement('div');
        title.className = 'right-task-title';
        title.textContent = task.text || 'Без названия';
        body.appendChild(title);

        if (task.minutes > 0) {
            const time = document.createElement('div');
            time.className = 'right-task-time';
            time.textContent = formatTime(task.minutes);
            body.appendChild(time);
        }

        item.appendChild(body);
        rightTasksList.appendChild(item);
    });
}

function openDayModal(year, month, day, dayEl, weekRow, weekDays) {
    openDay = { year, month, day, dayEl, weekRow, weekDays };

    const dateObj = new Date(year, month, day);
    const weekdayIndex = (dateObj.getDay() + 6) % 7;

    dayModalDate.textContent = `День ${day}`;
    dayModalTitle.textContent = `${day} ${MONTHS_GENITIVE[month]}`;
    dayModalWeekday.textContent = WEEKDAYS_FULL[weekdayIndex];

    currentTasks = getTasks(year, month, day).map(t => ({ ...t }));

    renderTasks();
    updateModalLoad();

    dayModal.classList.add('active');
}

function renderTasks() {
    tasksList.innerHTML = '';

    if (currentTasks.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-tasks';
        empty.textContent = 'Пока нет дел. Нажмите «Добавить дело», чтобы начать.';
        tasksList.appendChild(empty);
        return;
    }

    currentTasks.forEach((task, index) => {
        const item = document.createElement('div');
        item.className = 'task-item';

        const num = document.createElement('div');
        num.className = 'task-number';
        num.textContent = index + 1;
        item.appendChild(num);

        const fields = document.createElement('div');
        fields.className = 'task-fields';

        const textInput = document.createElement('input');
        textInput.type = 'text';
        textInput.className = 'task-input';
        textInput.placeholder = 'Что нужно сделать?';
        textInput.value = task.text || '';
        textInput.addEventListener('input', () => {
            currentTasks[index].text = textInput.value;
            saveAndRefresh();
        });
        fields.appendChild(textInput);

        const timeRow = document.createElement('div');
        timeRow.className = 'task-time-row';

        const timeLabel = document.createElement('span');
        timeLabel.className = 'task-time-label';
        timeLabel.textContent = 'Время:';
        timeRow.appendChild(timeLabel);

        const hoursInput = document.createElement('input');
        hoursInput.type = 'number';
        hoursInput.min = 0;
        hoursInput.max = 24;
        hoursInput.className = 'task-time-input';
        hoursInput.placeholder = '0';
        hoursInput.value = task.minutes ? Math.floor(task.minutes / 60) : '';
        timeRow.appendChild(hoursInput);

        const hLabel = document.createElement('span');
        hLabel.className = 'task-time-unit';
        hLabel.textContent = 'ч';
        timeRow.appendChild(hLabel);

        const minutesInput = document.createElement('input');
        minutesInput.type = 'number';
        minutesInput.min = 0;
        minutesInput.max = 59;
        minutesInput.step = 5;
        minutesInput.className = 'task-time-input';
        minutesInput.placeholder = '0';
        minutesInput.value = task.minutes ? (task.minutes % 60) : '';
        timeRow.appendChild(minutesInput);

        const mLabel = document.createElement('span');
        mLabel.className = 'task-time-unit';
        mLabel.textContent = 'мин';
        timeRow.appendChild(mLabel);

        const hoursBadge = document.createElement('span');
        hoursBadge.className = 'task-time-hours';
        hoursBadge.textContent = task.minutes > 0 ? formatTime(task.minutes) : '-';
        timeRow.appendChild(hoursBadge);

        function updateMinutes() {
            const h = Math.max(0, Math.min(24, parseInt(hoursInput.value) || 0));
            const m = Math.max(0, Math.min(59, parseInt(minutesInput.value) || 0));
            const total = h * 60 + m;
            currentTasks[index].minutes = total;
            hoursBadge.textContent = total > 0 ? formatTime(total) : '-';
            saveAndRefresh();
        }

        hoursInput.addEventListener('input', updateMinutes);
        minutesInput.addEventListener('input', updateMinutes);

        fields.appendChild(timeRow);
        item.appendChild(fields);

        const del = document.createElement('button');
        del.className = 'task-delete';
        del.title = 'Удалить';
        del.textContent = '×';
        del.addEventListener('click', () => {
            currentTasks.splice(index, 1);
            renderTasks();
            saveAndRefresh();
        });
        item.appendChild(del);

        tasksList.appendChild(item);
    });
}

function updateModalLoad() {
    const totalMinutes = getDayMinutes(currentTasks);
    const percent = calcPercent(totalMinutes, MAX_DAY_MINUTES);
    const level = getLevel(percent);

    dayLoadFill.classList.remove('level-low', 'level-mid', 'level-high');
    dayLoadValue.classList.remove('level-low', 'level-mid', 'level-high');

    dayLoadFill.classList.add(level);
    dayLoadValue.classList.add(level);

    dayLoadFill.style.width = percent + '%';
    dayLoadValue.textContent = percent + '%';
    dayTotalTime.textContent = formatTime(totalMinutes);

    let status;
    if (percent === 0) status = 'Свободный день';
    else if (percent <= 33) status = 'Легкий день';
    else if (percent <= 66) status = 'Умеренная нагрузка';
    else if (percent <= 90) status = 'Загруженный день';
    else status = 'Очень загруженный день';

    dayLoadStatus.textContent = status;
}

function saveAndRefresh() {
    if (openDay.year === null) return;
    saveTasks(openDay.year, openDay.month, openDay.day, currentTasks);
    refreshDay(openDay.dayEl, openDay.weekRow, openDay.weekDays,
               openDay.year, openDay.month, openDay.day);
    updateModalLoad();
    renderRightMenu();
}

function closeDayModal() {
    if (openDay.year !== null) {
        saveAndRefresh();
    }
    dayModal.classList.remove('active');
    openDay = { year: null, month: null, day: null, dayEl: null, weekRow: null, weekDays: null };
    currentTasks = [];
}

function renderCalendar() {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    monthTitleEl.textContent = `${MONTHS[month]} ${year}`;
    calendarWeeksEl.innerHTML = '';

    const firstDay = new Date(year, month, 1);
    let startOffset = firstDay.getDay() - 1;
    if (startOffset < 0) startOffset = 6;

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) {
        weeks.push(cells.slice(i, i + 7));
    }

    weeks.forEach(weekDays => {
        const weekRow = document.createElement('div');
        weekRow.className = 'week-row';

        weekDays.forEach(day => {
            if (day === null) {
                const empty = document.createElement('div');
                empty.className = 'day empty';
                weekRow.appendChild(empty);
                return;
            }

            const dayEl = document.createElement('div');
            dayEl.className = 'day';

            const dateObj = new Date(year, month, day);
            const weekday = dateObj.getDay();

            if (weekday === 0 || weekday === 6) {
                dayEl.classList.add('weekend');
            }
            if (isToday(year, month, day)) {
                dayEl.classList.add('today');
            }

            const numberEl = document.createElement('div');
            numberEl.className = 'day-number';

            const numberText = document.createElement('span');
            numberText.textContent = day;
            numberEl.appendChild(numberText);

            const miniBar = document.createElement('div');
            miniBar.className = 'day-mini-bar';
            miniBar.innerHTML = '<div class="day-mini-fill"></div>';
            numberEl.appendChild(miniBar);

            dayEl.appendChild(numberEl);

            const preview = document.createElement('div');
            preview.className = 'day-preview empty-text';
            preview.textContent = 'План...';
            dayEl.appendChild(preview);

            dayEl.addEventListener('click', () => {
                openDayModal(year, month, day, dayEl, weekRow, weekDays);
            });

            weekRow.appendChild(dayEl);
        });

        const loadBar = document.createElement('div');
        loadBar.className = 'load-bar';
        loadBar.innerHTML = `
            <div class="load-track">
                <div class="load-fill"></div>
            </div>
            <div class="load-percent">0%</div>
        `;
        weekRow.appendChild(loadBar);

        calendarWeeksEl.appendChild(weekRow);

        weekDays.forEach((day, idx) => {
            if (day === null) return;
            const dayEl = weekRow.children[idx];
            refreshDay(dayEl, weekRow, weekDays, year, month, day);
        });
    });
}

addTaskBtn.addEventListener('click', () => {
    currentTasks.push({ text: '', minutes: 0 });
    renderTasks();
    setTimeout(() => {
        const inputs = tasksList.querySelectorAll('.task-input');
        if (inputs.length) {
            inputs[inputs.length - 1].focus();
            tasksList.scrollTop = tasksList.scrollHeight;
        }
    }, 50);
});

dayModalSave.addEventListener('click', closeDayModal);
dayModalClose.addEventListener('click', closeDayModal);

dayModalClear.addEventListener('click', () => {
    if (currentTasks.length === 0) {
        closeDayModal();
        return;
    }
    if (confirm('Удалить все дела этого дня?')) {
        currentTasks = [];
        renderTasks();
        saveAndRefresh();
    }
});

dayModal.addEventListener('click', (e) => {
    if (e.target === dayModal) closeDayModal();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dayModal.classList.contains('active')) {
        closeDayModal();
    }
});

prevBtn.addEventListener('click', () => {
    currentDate.setMonth(currentDate.getMonth() - 1);
    renderCalendar();
});

nextBtn.addEventListener('click', () => {
    currentDate.setMonth(currentDate.getMonth() + 1);
    renderCalendar();
});

todayBtn.addEventListener('click', () => {
    const now = new Date();
    currentDate = new Date(now.getFullYear(), now.getMonth(), 1);
    renderCalendar();
});

function startBreathing() {
    const circle = document.getElementById('breathCircle');
    const text = document.getElementById('breathText');
    
    if (!circle || !text) return;

    let isInhale = false;

    setInterval(() => {
        if (isInhale) {
            circle.classList.remove('inhale');
            circle.classList.add('exhale');
            text.textContent = 'Выдох';
            isInhale = false;
        } else {
            circle.classList.remove('exhale');
            circle.classList.add('inhale');
            text.textContent = 'Вдох';
            isInhale = true;
        }
    }, 4000);
}

startBreathing();
updateMenuDate();
renderCalendar();
renderRightMenu();
