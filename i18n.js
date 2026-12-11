const languageStorageKey = 'filebench.language';

function preferredLanguage() {
    try {
        const saved = localStorage.getItem(languageStorageKey) ?? localStorage.getItem('universal-converter.language');
        if (saved === 'en' || saved === 'zh-Hant') return saved;
    } catch { /* Storage can be disabled. The switch still works in this tab. */ }
    for (const language of navigator.languages || [navigator.language]) {
        if (/^zh(?:-|$)/i.test(language)) return 'zh-Hant';
        if (/^en(?:-|$)/i.test(language)) return 'en';
    }
    return 'en';
}

let uiLanguage = preferredLanguage();
const textBindings = new WeakMap();
const attributeBindings = new WeakMap();

function phrase(key, values = {}) {
    return { key, values };
}

function translate(message, language = uiLanguage) {
    const { key, values } = typeof message === 'string' ? phrase(message) : message;
    const template = language === 'zh-Hant' && Object.hasOwn(traditionalChinese, key) ? traditionalChinese[key] : key;
    return template.replace(/\{(\w+)\}/g, (match, name) => {
        if (!Object.hasOwn(values, name)) return match;
        const value = values[name];
        return value && typeof value === 'object' ? translate(value, language) : String(value);
    });
}

function messageText(message) {
    const node = document.createTextNode(translate(message));
    textBindings.set(node, message);
    return node;
}

function uiText(element, message, values) {
    element.replaceChildren(messageText(values ? phrase(message, values) : message));
}

function uiAttribute(element, name, message) {
    let bindings = attributeBindings.get(element);
    if (!bindings) attributeBindings.set(element, bindings = new Map());
    bindings.set(name, message);
    element.setAttribute(name, translate(message));
}

function messageError(key, values) {
    const message = phrase(key, values);
    const error = new Error(translate(message, 'en'));
    error.uiMessage = message;
    return error;
}

// Capture only the original, authored HTML. File content and worksheet names
// added later are never looked up. Dynamic views explicitly bind their UI copy.
function bindStaticCopy() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const value = node.data.trim();
        if (!Object.hasOwn(traditionalChinese, value) || node.parentElement.closest('[data-language]')) continue;
        const message = phrase('{before}{text}{after}', {
            before: node.data.match(/^\s*/)[0], text: phrase(value), after: node.data.match(/\s*$/)[0]
        });
        textBindings.set(node, message);
    }
    for (const element of document.querySelectorAll('[aria-label],[placeholder],[title]')) {
        if (element.closest('[data-language]')) continue;
        for (const name of ['aria-label','placeholder','title']) {
            const value = element.getAttribute(name);
            if (value && Object.hasOwn(traditionalChinese, value)) uiAttribute(element, name, value);
        }
    }
}

function applyLanguage(language) {
    uiLanguage = language;
    document.documentElement.lang = language;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (textBindings.has(node)) node.data = translate(textBindings.get(node));
        const attrs = attributeBindings.get(node);
        if (attrs) for (const [name, message] of attrs) node.setAttribute(name, translate(message));
    }
    for (const button of document.querySelectorAll('[data-language]')) {
        button.setAttribute('aria-pressed', String(button.dataset.language === language));
    }
    document.dispatchEvent(new Event('ui-language-change'));
}

function updateFileCaption(input) {
    const caption = input.parentElement.querySelector('.file-caption');
    if (input.files.length === 1) caption.textContent = input.files[0].name;
    else uiText(caption, input.files.length ? '{count} files selected' : 'No file selected', { count: input.files.length });
}

for (const input of document.querySelectorAll('.local-file input')) {
    input.addEventListener('change', () => updateFileCaption(input));
}

bindStaticCopy();
applyLanguage(uiLanguage);
for (const button of document.querySelectorAll('[data-language]')) {
    button.addEventListener('click', () => {
        const language = button.dataset.language;
        try { localStorage.setItem(languageStorageKey, language); } catch { /* Session-only preference. */ }
        applyLanguage(language);
    });
}
