const CATEGORY_KEY = 'voughtflow-categories';

function getCategories() {
    try {
        const list = JSON.parse(localStorage.getItem(CATEGORY_KEY));
        return Array.isArray(list) ? list.filter(c => c && c.id && c.name && /^#[0-9a-f]{6}$/i.test(c.color)) : [];
    } catch { return []; }
}

function manageCategories(onChange) {
    const dialog = document.createElement('dialog');
    dialog.className = 'category-dialog';
    dialog.setAttribute('aria-label', 'Категории');
    dialog.innerHTML = `<header><h2>Категории</h2><button type="button" aria-label="Закрыть">×</button></header>
        <div class="category-items"></div>
        <form><label>Название<input type="text" required maxlength="45" placeholder="Например, математика"></label>
        <label>Цвет<input type="color" value="#89569b"></label>
        <button type="submit">Добавить категорию</button>
        <button type="reset" hidden>Отмена</button></form>
        <p>После удаления категории её дела останутся в разделе «Другое».</p>`;
    const form = dialog.querySelector('form');
    const [name, color, submit, cancel] = form.elements;
    const list = dialog.querySelector('.category-items');
    let editing = '';
    function redraw() {
        list.replaceChildren();
        for (const c of getCategories()) {
            const row = document.createElement('div');
            row.innerHTML = '<i></i><span></span><button>Изменить</button><button>Удалить</button>';
            const [dot, title, edit, remove] = row.children;
            title.textContent = c.name;
            dot.style.backgroundColor = c.color;
            edit.onclick = () => {
                editing = c.id;
                name.value = c.name;
                name.setCustomValidity('');
                color.value = c.color;
                submit.textContent = 'Сохранить';
                cancel.hidden = false;
                name.focus();
            };
            remove.onclick = () => {
                if (!confirm('Удалить категорию «' + c.name + '»?')) return;
                save(getCategories().filter(item => item.id !== c.id));
            };
            list.append(row);
        }
    }
    function save(items, createdId) {
        localStorage.setItem(CATEGORY_KEY, JSON.stringify(items));
        form.reset();
        redraw();
        onChange(createdId);
    }
    form.onreset = () => {
        editing = '';
        name.setCustomValidity('');
        submit.textContent = 'Добавить категорию';
        cancel.hidden = true;
    };
    name.oninput = () => name.setCustomValidity('');
    form.onsubmit = event => {
        event.preventDefault();
        const items = getCategories();
        const text = name.value.trim();
        const normalized = text.toLocaleLowerCase('ru');
        if (!text || normalized === 'другое' || items.some(c => c.id !== editing && c.name.toLocaleLowerCase('ru') === normalized)) {
            name.setCustomValidity('Введите другое, уникальное название.');
            return name.reportValidity();
        }
        const item = { id: editing || Date.now().toString(36) + Math.random().toString(36).slice(2), name: text, color: color.value };
        if (editing) save(items.map(c => c.id === editing ? item : c));
        else save([...items, item], item.id);
    };
    dialog.querySelector('header button').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.onkeydown = event => { if (event.key === 'Escape') event.stopPropagation(); };
    document.body.append(dialog);
    redraw();
    dialog.showModal();
    name.focus();
}

function taskLinks(task, save) {
    const row = document.createElement('div');
    row.className = 'task-links';
    row.innerHTML = `<label>Категория<select name="categoryId"></select></label>
        <button type="button" aria-label="Управление категориями" title="Управление категориями">＋</button>
        <label>Цель<select name="goalId"><option value="">Без цели</option></select></label>`;
    const [category, goal] = row.querySelectorAll('select');
    function update() {
        category.replaceChildren(new Option('Другое', ''));
        for (const c of getCategories()) category.add(new Option(c.name, c.id));
        category.value = task.categoryId || '';
        if (category.selectedIndex < 0) category.selectedIndex = 0;
    }
    update();
    category.addEventListener('refreshCategories', update);
    for (const g of getGoals()) goal.add(new Option(g.text, g.id));
    goal.value = task.goalId || '';
    if (goal.selectedIndex < 0) goal.selectedIndex = 0;
    category.onchange = () => { task.categoryId = category.value; save(); };
    goal.onchange = () => { task.goalId = goal.value; save(); };
    row.querySelector('button').onclick = () => manageCategories(id => {
        if (id) task.categoryId = id;
        document.querySelectorAll('.task-links [name="categoryId"]').forEach(el => el.dispatchEvent(new Event('refreshCategories')));
        if (id) save();
    });
    return row;
}
