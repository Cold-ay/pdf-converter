let comparison = null;
let previewRevision = 0;
let previewLayers = null;

function clearComparison() {
    previewRevision++;
    if (comparison) {
        comparison.tasks.forEach(task => task.destroy().catch(() => {}));
        comparison.tasks.clear();
    }
    comparison = null;
    previewLayers = null;
    byId('compare-staging').classList.add('hidden');
    byId('comparison-result').classList.add('hidden');
    byId('reference-file').value = '';
    updateFileCaption(byId('reference-file'));
    byId('compare-start').disabled = true;
    byId('compare-page').replaceChildren();
    byId('compare-canvas').width = byId('compare-canvas').height = 0;
}

function stageComparison(file, fromWord = false) {
    comparison = { file, fromWord, tasks: new Set(), pages: [] };
    els.dropZone.classList.add('hidden');
    uiText(byId('compare-source'), 'Converted PDF · {name}', { name: file.name });
    byId('compare-staging').classList.remove('hidden');
}
byId('reference-file').addEventListener('change', () => {
    byId('compare-start').disabled = !byId('reference-file').files.length;
});

async function pageInfo(doc, number) {
    if (number > doc.numPages) return null;
    const page = await doc.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    return { page, width: viewport.width, height: viewport.height };
}

// A pair always shares a physical scale and a common white background.
async function renderPair(reference, converted) {
    const width = Math.max(reference?.width || 0, converted?.width || 0);
    const height = Math.max(reference?.height || 0, converted?.height || 0);
    const scale = Math.min(1.5, 1400 / Math.max(width, height));
    return Promise.all([reference, converted].map(async info => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(width * scale));
        canvas.height = Math.max(1, Math.ceil(height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (info) await info.page.render({ canvasContext: ctx, viewport: info.page.getViewport({ scale }), background: 'white' }).promise;
        return canvas;
    }));
}

function differingPixels(layers, highlight = false) {
    const [a, b] = layers;
    const first = a.getContext('2d').getImageData(0, 0, a.width, a.height);
    const second = b.getContext('2d').getImageData(0, 0, b.width, b.height);
    let count = 0;
    for (let j = 0; j < first.data.length; j += 4) {
        const changed = first.data[j] !== second.data[j] || first.data[j+1] !== second.data[j+1] || first.data[j+2] !== second.data[j+2];
        if (changed) count++;
        if (highlight) {
            const faded = Math.round(185 + second.data[j] * .27);
            first.data[j] = changed ? 185 : faded;
            first.data[j+1] = changed ? 54 : faded;
            first.data[j+2] = changed ? 32 : faded;
        }
    }
    return highlight ? first : count;
}

function textDifference(a, b) {
    if (a === b) return '';
    let index = 0;
    while (index < a.length && index < b.length && a[index] === b[index]) index++;
    const snippet = value => (index > 22 ? '…' : '') + value.slice(Math.max(0, index-22), index+65) + (value.length > index+65 ? '…' : '');
    return phrase('Reference text: {reference}\nConverted text: {converted}', { reference: snippet(a) || phrase('(empty)'), converted: snippet(b) || phrase('(empty)') });
}

function previewMode() {
    if (!previewLayers || !comparison) return;
    const [a, b] = previewLayers;
    const mode = byId('compare-view').value;
    const canvas = byId('compare-canvas');
    canvas.width = a.width;
    canvas.height = a.height;
    const ctx = canvas.getContext('2d');
    byId('overlay-control').classList.toggle('hidden', mode !== 'overlay');
    if (mode === 'difference') {
        ctx.putImageData(differingPixels(previewLayers, true), 0, 0);
    } else if (mode === 'overlay') {
        ctx.drawImage(a, 0, 0);
        ctx.globalAlpha = Number(byId('compare-opacity').value) / 100;
        ctx.drawImage(b, 0, 0);
        ctx.globalAlpha = 1;
    } else {
        ctx.drawImage(mode === 'reference' ? a : b, 0, 0);
    }
}

async function selectComparisonPage() {
    const revision = ++previewRevision;
    const state = comparison;
    const index = Number(byId('compare-page').value);
    const result = state.pages[index];
    previewLayers = null;
    uiText(byId('compare-text'), result.excerpt);
    uiText(byId('compare-details'), result.details);
    try {
        const pair = await Promise.all([state.referenceDoc, state.convertedDoc].map(doc => pageInfo(doc, index + 1)));
        if (revision !== previewRevision) return;
        const layers = await renderPair(...pair);
        if (revision !== previewRevision) return;
        previewLayers = layers;
        previewMode();
        pair.forEach(info => info?.page.cleanup());
    } catch (error) {
        if (revision === previewRevision) showError(phrase('Could not display this page. {error}', { error: error.message }));
    }
}
byId('compare-page').addEventListener('change', selectComparisonPage);
byId('compare-view').addEventListener('change', previewMode);
byId('compare-opacity').addEventListener('input', previewMode);

byId('compare-start').addEventListener('click', () => runConversion(async () => {
    const reference = byId('reference-file').files[0];
    if (!reference) return;
    const state = comparison;
    byId('compare-staging').classList.add('hidden');
    showProgress('Opening the reference PDF…');
    state.referenceDoc = await readDisplayPdf(reference, state.tasks);
    state.convertedDoc = await readDisplayPdf(state.file, state.tasks);
    const count = Math.max(state.referenceDoc.numPages, state.convertedDoc.numPages);
    for (let number = 1; number <= count; number++) {
        uiText(els.status, 'Comparing page {page} of {total}…', { page: number, total: count });
        const [a, b] = await Promise.all([state.referenceDoc, state.convertedDoc].map(doc => pageInfo(doc, number)));
        const flags = [];
        let excerpt = '';
        if (!a || !b) {
            flags.push(a ? 'Reference only' : 'Converted only');
        } else {
            if (Math.abs(a.width-b.width) > .01 || Math.abs(a.height-b.height) > .01) flags.push('Size');
            const [ta, tb] = await Promise.all([a,b].map(async info => (await pageText(info.page)).replace(/\s+/gu, ' ').trim()));
            if (ta !== tb) { flags.push('Text'); excerpt = textDifference(ta, tb); }
            const layers = await renderPair(a, b);
            if (differingPixels(layers)) flags.push('Appearance');
            layers.forEach(canvas => { canvas.width = canvas.height = 0; });
        }
        const size = info => info ? info.width.toFixed(1) + ' × ' + info.height.toFixed(1) + ' pt' : phrase('no page');
        const details = phrase('Reference: {reference} · Converted: {converted}', { reference: size(a), converted: size(b) });
        state.pages.push({ changed: !!flags.length, details, excerpt });
        const option = new Option('', number - 1);
        option.append(messageText(phrase('Page {page}', { page: number })), ' · ');
        for (const [i, flag] of (flags.length ? flags : ['Match']).entries()) {
            if (i) option.append(' / ');
            option.append(messageText(flag));
        }
        byId('compare-page').add(option);
        a?.page.cleanup(); b?.page.cleanup();
    }
    const changed = state.pages.filter(page => page.changed).length;
    if (state.fromWord) showSingleDownload(state.file, state.file.name);
    els.processing.classList.add('hidden');
    els.output.classList.remove('hidden');
    uiText(byId('result-title'), 'Comparison complete');
    byId('result-meta').textContent = reference.name + ' ↔ ' + state.file.name;
    uiText(byId('comparison-summary'), '{changed} of {total} pages differ at preview resolution. Reference: {ref} pages · Converted: {out} pages.',
        { changed, total: count, ref: state.referenceDoc.numPages, out: state.convertedDoc.numPages });
    byId('comparison-result').classList.remove('hidden');
    byId('compare-view').value = 'overlay';
    byId('compare-opacity').value = 50;
    byId('compare-page').selectedIndex = Math.max(0, state.pages.findIndex(page => page.changed));
    await selectComparisonPage();
}, () => {
    const { file, fromWord } = comparison;
    resetUI();
    stageComparison(file, fromWord);
}));
