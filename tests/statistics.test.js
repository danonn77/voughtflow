// Запуск из корня проекта: node --test tests/statistics.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(records = {}) {
    const localStorage = {
        get length() { return Object.keys(records).length; },
        key: i => Object.keys(records)[i],
        getItem: key => key in records ? JSON.stringify(records[key]) : null
    };
    const source = ['calendar-data.js', 'optimizer.js', 'statistics.js'].map(file => fs.readFileSync(file, 'utf8'));
    return vm.runInNewContext(source.join('\n') + '\nStudyStats', { localStorage });
}

const week = { start: '2024-12-30', end: '2025-01-05' };
test('Смена года, високосный февраль и сравнение периодов', () => {
    const s = fixture();
    assert.equal(s.period('week', '2025-01-01').start, week.start);
    assert.equal(s.period('month', '2024-03-01', -1).end, '2024-02-29');
    assert.equal(s.period('quarter', '2024-12-12', 1).end, '2025-03-31');
    assert.equal(s.previous('custom', week).start, '2024-12-23');
    assert.equal(s.days(s.period('year','2024-01-01'),s.snapshot()).length,366);
});

test('Отсутствие данных отличается от нулевого выполнения', () => {
    const records = {};
    const s = fixture(records);
    const read = () => s.summarize(s.days(week,s.snapshot()));
    assert.equal(read().rate,null);
    records['tasks-2025-01-01'] = [{text:'A',minutes:70}];
    assert.equal(read().rate,0);
    assert.equal(read().groups[0].name,'Другое');
    assert.equal(read().average,10);
    records['tasks-2025-01-01'][0].minutes = 140;
    assert.equal(read().average,20);
    delete records['tasks-2025-01-01'];
    assert.equal(read().count,0);
});

test('Прогресс считают по делам, категории по минутам', () => {
    const s = fixture({
        'tasks-2024-12-31': [{minutes:10,goalId:'g',categoryId:'math'},{minutes:90,goalId:'g',categoryId:'removed'}],
        'done-2024-12-31': [0,0,9]
    });
    const data = s.summarize(s.days(week,s.snapshot()),[{id:'math',name:'Математика'}]);
    assert.equal(data.spent,10);
    assert.equal(data.rate,50);
    assert.equal(data.goals.get('g').done,1);
    assert.equal(data.goals.get('g').total,2);
    assert.equal(data.groups[0].minutes,90);
    assert.equal(data.groups[0].name,'Другое');
});

test('Повторы наследуют категорию и цель, учитывают исключения и не дублируются', () => {
    const records = { 'tasks-2098-12-01': [{minutes:15,repeatWeekly:true,repeatId:'r',categoryId:'c',goalId:'g'}],
        'voughtflow-repeat-skips': {r:['2098-12-15']},
        'tasks-2098-12-22': [{minutes:20,repeatOccurrenceId:'r'}] };
    const s = fixture(records);
    const days = s.days({start:'2098-12-08',end:'2098-12-22'},s.snapshot());
    assert.equal(days[0].tasks[0].categoryId,'c');
    assert.equal(days[0].tasks[0].goalId,'g');
    assert.equal(s.summarize(days).plan,35);
});

test('Рекомендации сохраняют отдых, исключённые дни и ограничения срока', () => {
    const records = {
        'tasks-2024-12-30': [{text:'A',minutes:30,deadline:'2025-01-01'},{minutes:100,timeMode:'interval'}],
        'tasks-2024-12-31': [{minutes:5}],
        'tasks-2025-01-02': [{minutes:10}],
        'voughtflow-load-settings': {...week,weekends:true,excluded:['2024-12-31'],limit:120}
    };
    const s = fixture(records);
    const days = s.days(week,s.snapshot());
    const report = s.summarize(days);
    assert.equal(report.over.length,1);
    assert.equal(days[6].available,false);
    const tips = () => s.recommendations(days,report,week.start,String,String).join(' ');
    assert.doesNotMatch(tips(), /Можно перенести «A»/);
    assert.match(tips(), /с 2024-12-31 на 2025-01-02/);
    days[0].tasks[0].deadline = '2025-01-03';
    assert.match(tips(), /Можно перенести «A» с 2024-12-30 на 2025-01-02/);
});

test('Результат подбора расписания читается из существующей записи отмены', () => {
    const records = {};
    const s = fixture(records);
    assert.equal(s.lastOptimization(), null);
    records['voughtflow-optimization-undo-v1'] = [
        {key:'tasks-2025-01-01',old:'[{"minutes":120}]',next:'[{"minutes":60}]'},
        {key:'tasks-2025-01-02',old:null,next:'[{"minutes":60}]'},
        {key:'done-2025-01-01',old:null,next:null}
    ];
    assert.equal(s.lastOptimization().before,120);
    assert.equal(s.lastOptimization().after,60);
    assert.equal(s.lastOptimization().count,2);
});
