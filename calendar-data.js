// Общие правила чтения календаря и учебных целей.
const MAX_DAY_MINUTES = 720;

const GOALS_KEY = 'voughtflow-goals';

const REPEAT_SKIPS_KEY = 'voughtflow-repeat-skips';

function getStorageKey(year, month, day) {
    const m = String(month + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `tasks-${year}-${m}-${d}`;
}

function getDoneIndexes(year, month, day) {
    const monthPart = String(month + 1).padStart(2, '0');
    const dayPart = String(day).padStart(2, '0');
    try {
        const indexes = JSON.parse(localStorage.getItem(`done-${year}-${monthPart}-${dayPart}`) || '[]');
        return Array.isArray(indexes) ? indexes : [];
    } catch {
        return [];
    }
}

function getGoals() {
    try {
        const goals = JSON.parse(localStorage.getItem(GOALS_KEY) || '[]');
        return Array.isArray(goals) ? goals : [];
    } catch {
        return [];
    }
}

function getRepeatSkips() {
    try {
        const skips = JSON.parse(localStorage.getItem(REPEAT_SKIPS_KEY) || '{}');
        return skips && typeof skips === 'object' && !Array.isArray(skips) ? skips : {};
    } catch {
        return {};
    }
}

function parseDateKey(key) {
    const match = key.match(/^tasks-(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function validClock(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function parseStoredTasks(raw) {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.map(task => ({
            text: String(task.text || ''),
            minutes: Number(task.minutes) || 0,
            timeMode: task.timeMode === 'interval' ? 'interval' : 'duration',
            startTime: validClock(task.startTime) ? task.startTime : '',
            endTime: validClock(task.endTime) ? task.endTime : '',
            deadline: typeof task.deadline === 'string' ? task.deadline : '',
            categoryId: String(task.categoryId || ''),
            goalId: String(task.goalId || ''),
            priority: Boolean(task.priority),
            repeatWeekly: Boolean(task.repeatWeekly),
            repeatId: task.repeatId ? String(task.repeatId) : '',
            repeatOccurrenceId: task.repeatOccurrenceId ? String(task.repeatOccurrenceId) : '',
            repeatOccurrence: Boolean(task.repeatOccurrence)
        }));
    } catch {
        return [{ text: String(raw), minutes: 0, priority: false, repeatWeekly: false, repeatId: '', repeatOccurrenceId: '', repeatOccurrence: false }];
    }
}

function getTasks(year, month, day, snapshot) {
    const targetKey = getStorageKey(year, month, day);
    const targetDate = new Date(year, month, day);
    targetDate.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const targetTasks = snapshot ? [...(snapshot.tasks.get(targetKey) || [])] : parseStoredTasks(localStorage.getItem(targetKey));
    if (targetDate < today) return targetTasks;

    const existingOccurrences = new Set(targetTasks.map(task => task.repeatOccurrenceId).filter(Boolean));
    const skips = snapshot ? snapshot.skips : getRepeatSkips();
    const targetDateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    for (let index = 0; index < (snapshot ? snapshot.sources.length : localStorage.length); index++) {
        const sourceKey = snapshot ? snapshot.sources[index] : localStorage.key(index);
        if (!sourceKey || sourceKey === targetKey) continue;
        const sourceDateParts = parseDateKey(sourceKey);
        if (!sourceDateParts) continue;
        const sourceDate = new Date(sourceDateParts.year, sourceDateParts.month, sourceDateParts.day);
        sourceDate.setHours(0, 0, 0, 0);
        if (sourceDate >= targetDate || sourceDate.getDay() !== targetDate.getDay()) continue;

        (snapshot ? snapshot.tasks.get(sourceKey) : parseStoredTasks(localStorage.getItem(sourceKey))).forEach(sourceTask => {
            const repeatId = sourceTask.repeatId;
            if (!sourceTask.repeatWeekly || !repeatId || existingOccurrences.has(repeatId)) return;
            if ((Array.isArray(skips[repeatId]) && skips[repeatId].includes(targetDateKey))) return;
            targetTasks.push({
                text: sourceTask.text,
                minutes: sourceTask.minutes,
                timeMode: sourceTask.timeMode,
                startTime: sourceTask.startTime,
                endTime: sourceTask.endTime,
                categoryId: sourceTask.categoryId,
                goalId: sourceTask.goalId,
                priority: sourceTask.priority,
                repeatWeekly: false,
                repeatId: '',
                repeatOccurrenceId: repeatId,
                repeatOccurrence: true
            });
            existingOccurrences.add(repeatId);
        });
    }

    return targetTasks;
}

function getDayMinutes(tasks) {
    return tasks.reduce((sum, t) => sum + (Number(t.minutes) || 0), 0);
}
