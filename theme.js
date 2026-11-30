(function () {
    const themes = {
        light: 'Светлая',
        dark: 'Тёмная',
        warm: 'Тёплая'
    };
    const storageKey = 'site-theme';
    const textSizeKey = 'site-text-size';
    const textSizes = { small: 'Маленький', normal: 'Обычный', large: 'Крупный' };

    function applyTheme(theme) {
        const selected = themes[theme] ? theme : 'light';
        document.documentElement.dataset.theme = selected;
        document.body.dataset.theme = selected;
        localStorage.setItem(storageKey, selected);
    }

    const savedTheme = localStorage.getItem(storageKey) || 'light';
    applyTheme(savedTheme);
    const savedTextSize = textSizes[localStorage.getItem(textSizeKey)] ? localStorage.getItem(textSizeKey) : 'normal';
    document.documentElement.dataset.textSize = savedTextSize;
    document.body.dataset.textSize = savedTextSize;

    const control = document.createElement('section');
    control.className = 'theme-control';
    control.innerHTML = '<button class="theme-settings-button" type="button" aria-expanded="false">⚙ Настройки</button>' +
        '<div class="settings-picker">' +
        '<label class="theme-picker"><span>Тема оформления</span><select aria-label="Выбрать тему оформления">' +
        Object.entries(themes).map(([value, label]) => `<option value="${value}">${label}</option>`).join('') +
        '</select></label>' +
        '<label class="theme-picker"><span>Размер текста</span><select class="text-size-select" aria-label="Выбрать размер текста">' +
        Object.entries(textSizes).map(([value, label]) => `<option value="${value}">${label}</option>`).join('') +
        '</select></label></div>';
    const button = control.querySelector('.theme-settings-button');
    const select = control.querySelector('select');
    select.value = themes[savedTheme] ? savedTheme : 'light';
    select.addEventListener('change', () => applyTheme(select.value));
    const textSizeSelect = control.querySelector('.text-size-select');
    textSizeSelect.value = savedTextSize;
    textSizeSelect.addEventListener('change', () => {
        document.documentElement.dataset.textSize = textSizeSelect.value;
        document.body.dataset.textSize = textSizeSelect.value;
        localStorage.setItem(textSizeKey, textSizeSelect.value);
    });
    button.addEventListener('click', () => {
        const isOpen = control.classList.toggle('is-open');
        button.setAttribute('aria-expanded', String(isOpen));
    });

    const sidebar = document.querySelector('.left-menu');
    if (sidebar) {
        control.classList.add('in-sidebar');
        sidebar.appendChild(control);
    } else {
        control.classList.add('in-page-settings');
        const container = document.querySelector('.container');
        const backLink = container?.querySelector('.back-btn');
        if (container) {
            let toolbar = container.querySelector('.mobile-page-toolbar');
            if (!toolbar) {
                toolbar = document.createElement('div');
                toolbar.className = 'mobile-page-toolbar';
                if (backLink) toolbar.appendChild(backLink);
                container.prepend(toolbar);
            }
            toolbar.appendChild(control);
        } else {
            document.body.appendChild(control);
        }
    }
})();
