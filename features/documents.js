const byId = id => document.getElementById(id);
const fileStem = file => file.name.replace(/\.[^.]+$/, '') || 'document';
const isPdfFile = file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

function acceptsFile(accept, file) {
    return accept.split(',').some(ext => ext === '.pdf' ? isPdfFile(file) : file.name.toLowerCase().endsWith(ext));
}
let splitDocument = null;
let textSource = null;
const scriptsLoading = new Map();

function loadToolScript(url) {
    if (!scriptsLoading.has(url)) {
        scriptsLoading.set(url, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.crossOrigin = 'anonymous';
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                scriptsLoading.delete(url);
                reject(new Error('The conversion engine could not load. Check your connection and retry.'));
            };
            document.head.append(script);
        }));
    }
    return scriptsLoading.get(url);
}

function resetDocumentTools() {
    splitDocument = null;
    textSource = null;
    for (const id of ['split-staging', 'text-result', 'workspace-error', 'compare-word-action']) byId(id).classList.add('hidden');
    byId('compare-word').onclick = null;
    byId('text-preview').value = '';
    byId('copy-text').textContent = 'Copy text';
}

async function readEditablePdf(file) {
    try {
        return await PDFLib.PDFDocument.load(await file.arrayBuffer());
    } catch (error) {
        if (error.message.toLowerCase().includes('encrypted')) throw new Error('This tool needs an unencrypted PDF. Open the original, unlocked PDF and try again.');
        throw error;
    }
}

async function readDisplayPdf(file, tasks = pdfTasks) {
    const bytes = await file.arrayBuffer();
    try {
        return await openPdf({ data: bytes.slice(0) }, tasks);
    } catch (error) {
        if (error.name !== 'PasswordException') throw error;
        const doc = await loadPdfWithPassword(bytes, tasks);
        if (!doc) throw new DOMException('Cancelled', 'AbortError');
        els.processing.classList.remove('hidden');
        return doc;
    }
}

async function pageText(page) {
    const { items } = await page.getTextContent();
    let text = '';
    let previous = null;
    for (const item of items) {
        if (typeof item.str !== 'string') continue;
        // PDF.js may split a word across adjacent font runs.
        if (previous && item.str && !/\s$/.test(text) && !/^\s/.test(item.str)) {
            const gap = item.transform[4] - (previous.transform[4] + previous.width);
            if (gap > Math.max(0.5, item.height * .12)) text += ' ';
        }
        text += item.str;
        if (item.hasEOL) text += '\n';
        previous = item;
    }
    return text.trim();
}

function parsePageRange(value, pageCount) {
    const pages = new Set();
    for (const part of value.split(',')) {
        const range = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(part.trim());
        if (!range) throw new Error('Enter page numbers or ranges, for example 1, 3–5.');
        const first = Number(range[1]), last = Number(range[2] || range[1]);
        if (first < 1 || last > pageCount || last < first || first > pageCount) {
            throw new Error('Use ascending ranges between 1 and ' + pageCount + '.');
        }
        for (let number = first; number <= last; number++) pages.add(number - 1);
    }
    return [...pages];
}

function updateSplitRange() {
    if (!splitDocument) return;
    try {
        const pages = parsePageRange(byId('split-range').value, splitDocument.pdf.getPageCount());
        byId('split-count').textContent = pages.length + (pages.length === 1 ? ' page selected' : ' pages selected');
        byId('split-start').disabled = false;
        byId('split-range').setAttribute('aria-invalid', 'false');
    } catch (error) {
        byId('split-count').textContent = error.message;
        byId('split-start').disabled = true;
        byId('split-range').setAttribute('aria-invalid', 'true');
    }
}

async function stageSplit(file) {
    const pdf = await readEditablePdf(file);
    const count = pdf.getPageCount();
    if (!count) throw new Error('This PDF has no pages.');
    splitDocument = { file, pdf };
    byId('split-source').textContent = file.name + ' · ' + count + (count === 1 ? ' page' : ' pages');
    byId('split-range').value = count === 1 ? '1' : '1–' + count;
    updateSplitRange();
    els.processing.classList.add('hidden');
    byId('split-staging').classList.remove('hidden');
}

byId('split-range').addEventListener('input', updateSplitRange);
byId('split-start').addEventListener('click', () => runConversion(async () => {
    const { pdf, file } = splitDocument;
    const numbers = parsePageRange(byId('split-range').value, pdf.getPageCount());
    byId('split-staging').classList.add('hidden');
    showProgress('Copying selected pages…');
    const out = await PDFLib.PDFDocument.create();
    for (const page of await out.copyPages(pdf, numbers)) out.addPage(page);
    showSingleDownload(new Blob([await out.save()], { type: 'application/pdf' }), fileStem(file) + '-pages.pdf');
    byId('result-meta').textContent = numbers.length + ' of ' + pdf.getPageCount() + ' pages extracted';
    splitDocument = null;
}));

async function extractText(file) {
    const pdf = await readDisplayPdf(file);
    const pages = [], empty = [];
    for (let i = 1; i <= pdf.numPages; i++) {
        els.status.textContent = 'Reading page ' + i + ' of ' + pdf.numPages + '…';
        const page = await pdf.getPage(i);
        const text = await pageText(page);
        pages.push(text);
        if (!text) empty.push(i);
        page.cleanup();
    }
    const text = pages.join('\n\f\n');
    const hasText = empty.length !== pages.length;
    if (hasText) {
        showSingleDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), fileStem(file) + '.txt');
    } else {
        els.processing.classList.add('hidden');
        els.output.classList.remove('hidden');
        byId('result-title').textContent = 'No selectable text found';
    }
    byId('result-meta').textContent = pages.length + (pages.length === 1 ? ' page checked' : ' pages checked');
    byId('text-summary').textContent = empty.length ? 'No selectable text on pages ' + empty.join(', ') + '. Use OCR for scanned content.' : 'Text found on every page.';
    byId('text-preview').classList.toggle('hidden', !hasText);
    byId('text-preview').value = text;
    byId('copy-text').classList.toggle('hidden', !hasText);
    byId('text-ocr').classList.toggle('hidden', !empty.length);
    byId('text-result').classList.remove('hidden');
    textSource = file;
}

byId('copy-text').addEventListener('click', async () => {
    const preview = byId('text-preview');
    try {
        await navigator.clipboard.writeText(preview.value);
        byId('copy-text').textContent = 'Copied';
    } catch {
        preview.focus();
        preview.select();
        byId('copy-text').textContent = 'Text selected — copy to clipboard';
    }
});
byId('text-ocr').addEventListener('click', () => {
    const file = textSource;
    if (!file || busy) return;
    switchMode('ocr');
    processFiles([file]);
});
