const toolCatalog = {
    'scan-pdf': { name: 'Document scanner', group: 'Scan & edit', icon: 'scan-line', from: 'Photos', to: 'PDF', accept: '.jpg,.jpeg,.png,.webp,.heic,.heif', multiple: true, pick: 'Choose photos', description: 'Photograph your pages, crop the edges and save them as one PDF.', related: ['ocr', 'page-numbers'] },
    'page-numbers': { name: 'Page numbers', group: 'Scan & edit', icon: 'list-ordered', from: 'PDF', to: 'PDF', accept: '.pdf', pick: 'Select PDF', sample: true, description: 'Number selected pages with a starting number, position and margin of your choice.', related: ['watermark', 'merge-pdf'] },
    watermark: { name: 'Watermark', group: 'Scan & edit', icon: 'stamp', from: 'PDF', to: 'PDF', accept: '.pdf', pick: 'Select PDF', sample: true, description: 'Place text or a logo on selected pages and adjust its size, angle and opacity.', related: ['page-numbers', 'compare-pdf'] },
    'pdf-to-img': { name: 'PDF to Image', group: 'Convert files', icon: 'file-image', from: 'PDF', to: 'PNG', accept: '.pdf', pick: 'Select PDF', description: 'Export each page as a PNG, JPEG or TIFF image.', sample: true, related: ['split-pdf', 'img-to-pdf'] },
    'img-to-pdf': { name: 'Image to PDF', group: 'Convert files', icon: 'images', from: 'Image', to: 'PDF', accept: '.png,.jpg,.jpeg,.webp', pick: 'Select images', multiple: true, description: 'Collect your photos and graphics in a single PDF.', related: ['heic', 'merge-pdf'] },
    'word-to-pdf': { name: 'Word to PDF', group: 'Convert files', icon: 'file-type-2', from: 'DOCX', to: 'PDF', accept: '.docx', pick: 'Select Word Document', description: 'Convert a Word document and check its layout against a reference.', related: ['compare-pdf', 'split-pdf'] },
    'excel-to-pdf': { name: 'Excel to PDF', group: 'Convert files', icon: 'sheet', from: 'XLSX', to: 'PDF', accept: '.xlsx', pick: 'Select workbook', description: 'Choose a worksheet and fit wide tables to the printed page.', related: ['word-to-pdf', 'merge-pdf'] },
    heic: { name: 'HEIC converter', group: 'Convert files', icon: 'camera', from: 'HEIC', to: 'JPG', accept: '.heic,.heif', pick: 'Select photos', multiple: true, description: 'Convert photos to JPEG, or arrange them in a single PDF.', related: ['img-to-pdf', 'split-pdf'] },
    'split-pdf': { name: 'Split PDF', group: 'Organize & inspect', icon: 'scissors', from: 'PDF', to: 'Pages', accept: '.pdf', pick: 'Select PDF', description: 'Extract the pages you need, in the order you choose.', sample: true, related: ['merge-pdf', 'pdf-to-img'] },
    'merge-pdf': { name: 'Merge PDFs', group: 'Organize & inspect', icon: 'layers', from: 'PDFs', to: 'PDF', accept: '.pdf', pick: 'Select PDFs', multiple: true, description: 'Arrange two or more PDFs and combine their original pages.', related: ['split-pdf', 'compare-pdf'] },
    'compare-pdf': { name: 'Compare layouts', group: 'Organize & inspect', icon: 'columns-2', from: 'PDFs', to: 'Diff', accept: '.pdf', pick: 'Select converted PDF', description: 'Compare a converted PDF with a reference, page by page.', related: ['word-to-pdf', 'pdf-to-text'] },
    'pdf-to-text': { name: 'PDF to Text', group: 'Extract text', icon: 'text-select', from: 'PDF', to: 'TXT', accept: '.pdf', pick: 'Select PDF', description: 'Extract selectable text and find pages that may need OCR.', sample: true, related: ['ocr', 'split-pdf'] },
    ocr: { name: 'Searchable PDF', group: 'Extract text', icon: 'scan-text', from: 'Scan', to: 'PDF', accept: '.pdf,.png,.jpg,.jpeg,.webp', pick: 'Select scan', description: 'Add searchable text to scanned pages with local OCR.', related: ['pdf-to-text', 'img-to-pdf'] },
    'unlock-pdf': { name: 'Unlock PDF', group: 'PDF protection', icon: 'lock-open', from: 'Locked', to: 'PDF', accept: '.pdf', pick: 'Select PDF', description: 'Save an unlocked, image-based copy of a protected PDF. Text and forms are flattened.', related: ['ocr', 'encrypt-pdf'] },
    'encrypt-pdf': { name: 'Encrypt PDF', group: 'PDF protection', icon: 'shield-check', from: 'PDF', to: 'Locked', accept: '.pdf', pick: 'Select PDF', description: 'Set a password on an image-based copy using legacy PDF encryption.', related: ['unlock-pdf', 'merge-pdf'] }
};

function toolButton(id, related = false) {
    const tool = toolCatalog[id];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = related ? 'related-link' : 'nav-tool';
    if (!related) button.id = 'tab-' + id;
    button.dataset.mode = id;
    const icon = document.createElement('i');
    icon.dataset.lucide = tool.icon;
    button.append(icon, messageText(tool.name));
    if (related) {
        const arrow = document.createElement('i');
        arrow.dataset.lucide = 'arrow-up-right';
        button.append(arrow);
    }
    return button;
}

function toggleToolDrawer(open) {
    document.querySelector('.sidebar').classList.toggle('is-open', open);
    document.getElementById('mobile-tools').setAttribute('aria-expanded', String(open));
}

function filterTools() {
    const query = document.getElementById('tool-query').value.trim().toLowerCase();
    let count = 0;
    for (const group of document.querySelectorAll('.nav-group')) {
        let visible = 0;
        for (const button of group.querySelectorAll('.nav-tool')) {
            const tool = toolCatalog[button.dataset.mode];
            const terms = [tool.name, tool.from, tool.to, tool.description];
            button.hidden = !terms.concat(terms.map(term => translate(term, 'zh-Hant'))).join(' ').toLowerCase().includes(query);
            if (!button.hidden) visible++;
        }
        group.hidden = !visible;
        count += visible;
    }
    document.getElementById('no-tools').classList.toggle('hidden', count > 0);
}

function mountWorkspace() {
    const groups = new Map();
    const nav = document.getElementById('tool-nav');
    for (const [id, tool] of Object.entries(toolCatalog)) {
        if (!groups.has(tool.group)) {
            const group = document.createElement('div');
            group.className = 'nav-group';
            const heading = document.createElement('h2');
            uiText(heading, tool.group);
            group.append(heading);
            nav.append(group);
            groups.set(tool.group, group);
        }
        groups.get(tool.group).append(toolButton(id));
    }
    document.addEventListener('ui-language-change', () => {
        document.title = translate(toolCatalog[currentMode].name) + ' · Universal Converter';
    });
    document.getElementById('tool-query').addEventListener('input', filterTools);
    document.getElementById('mobile-tools').addEventListener('click', e => {
        toggleToolDrawer(e.currentTarget.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            if (document.querySelector('.sidebar.is-open')) {
                toggleToolDrawer(false);
                document.getElementById('mobile-tools').focus();
            }
            document.querySelector('.privacy').open = false;
        }
        if (e.key === '/' && !busy && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest('input, textarea, select, [contenteditable]')) {
            e.preventDefault();
            if (matchMedia('(max-width: 740px)').matches) toggleToolDrawer(true);
            document.getElementById('tool-query').focus();
        }
    });
    const selectTool = e => {
        const button = e.target.closest('button[data-mode]');
        if (button && !busy) {
            switchMode(button.dataset.mode);
            if (matchMedia('(max-width: 740px)').matches) document.getElementById('workspace-main').focus();
        }
    };
    document.getElementById('mobile-scan').onclick = () => {
        if (busy) return;
        switchMode('scan-pdf');
        document.getElementById('workspace-main').focus();
    };
    nav.addEventListener('click', selectTool);
    document.getElementById('related-links').addEventListener('click', selectTool);
    document.getElementById('pick-files').addEventListener('click', () => els.fileInput.click());
    document.querySelectorAll('[data-reset]').forEach(button => button.addEventListener('click', () => { if (!busy) resetUI(); }));
    document.getElementById('sample-button').addEventListener('click', async () => {
        const button = document.getElementById('sample-button');
        const mode = currentMode;
        button.disabled = true;
        try {
            const response = await fetch('./assets/coastal-atlas.pdf');
            if (!response.ok) throw new Error('Could not load the sample PDF. Choose a local PDF or try again.');
            const sample = new File([await response.blob()], 'Coastal Atlas.pdf', { type: 'application/pdf' });
            if (mode === currentMode && !busy && !els.dropZone.classList.contains('hidden')) {
                await handleFiles({ target: { files: [sample] } });
            }
        } catch (error) { if (mode === currentMode) showError(error.message); }
        finally { button.disabled = false; }
    });
    window.addEventListener('hashchange', () => {
        if (busy) { history.replaceState(null, '', '#' + currentMode); return; }
        const id = location.hash.slice(1);
        if (Object.hasOwn(toolCatalog, id) && id !== currentMode) switchMode(id);
    });
}

function updateOutputDiagram() {
    const to = currentMode === 'pdf-to-img' ? document.getElementById('fmt-select').selectedOptions[0].textContent :
        currentMode === 'heic' ? document.getElementById('heic-format').value : toolCatalog[currentMode].to;
    uiText(document.getElementById('diagram-to'), to.toUpperCase());
}

function drawWorkspace(mode) {
    const tool = toolCatalog[mode];
    for (const button of document.querySelectorAll('.nav-tool')) {
        if (button.dataset.mode === mode) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    }
    toggleToolDrawer(false);
    document.getElementById('mobile-scan').hidden = mode === 'scan-pdf';
    document.getElementById('tool-query').value = '';
    filterTools();
    uiText(document.getElementById('mode-group'), tool.group);
    els.modeTitle.replaceChildren();
    const [from, to] = tool.name.split(' to ');
    els.modeTitle.append(messageText(from));
    if (to) {
        const joining = document.createElement('em');
        uiText(joining, 'to');
        els.modeTitle.append(' ', joining, ' ', messageText(to));
    }
    document.title = translate(tool.name) + ' · Universal Converter';
    uiText(els.modeDesc, tool.description);
    uiText(document.getElementById('diagram-from'), tool.from.toUpperCase());
    updateOutputDiagram();
    els.fileInput.accept = tool.accept;
    els.fileInput.multiple = Boolean(tool.multiple);
    const excelUnavailable = mode === 'excel-to-pdf' && !officeAvailable;
    document.getElementById('excel-host').classList.toggle('hidden', !excelUnavailable);
    document.getElementById('pick-files').disabled = excelUnavailable;
    document.getElementById('scan-capture').classList.toggle('hidden', mode !== 'scan-pdf');
    uiText(els.uploadBtnText, tool.pick);
    uiText(document.getElementById('source-heading'), tool.multiple ? 'Source files' : 'Source file');
    uiText(document.getElementById('drop-title'), mode === 'compare-pdf' ? 'Drop your converted PDF here' :
        tool.multiple ? 'Drop your files here' : tool.accept === '.pdf' ? 'Drop your PDF here' : 'Drop your file here');
    document.getElementById('accepted-label').textContent = tool.accept.replaceAll('.', '').split(',').join(' / ');
    uiText(els.uploadHint, mode === 'compare-pdf' ? 'Choose the output first, then the reference.' :
        tool.multiple ? 'Select several files from your device.' : 'Or choose one from your device.');
    document.getElementById('sample-button').classList.toggle('hidden', !tool.sample || location.protocol === 'file:');
    const controls = [...document.querySelectorAll('[data-settings]')];
    controls.forEach(el => el.classList.toggle('hidden', el.dataset.settings !== mode));
    els.toolbar.classList.toggle('hidden', !controls.some(el => el.dataset.settings === mode));
    document.getElementById('related-links').replaceChildren(...tool.related.map(id => toolButton(id, true)));
    if (mode === 'word-to-pdf') updateWordOptions();
    lucide.createIcons();
}
