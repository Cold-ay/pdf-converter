let workbook = null;
const xmlWriter = new XMLSerializer();

function clearWorkbook() {
    workbook = null;
    byId('excel-fonts').value = '';
    updateFileCaption(byId('excel-fonts'));
    byId('excel-staging').classList.add('hidden');
    byId('excel-sheet').replaceChildren();
}

async function readXml(zip, path) {
    const entry = zip.file(path);
    if (!entry) throw messageError('This workbook is missing {path}.', { path });
    const xml = new DOMParser().parseFromString(await entry.async('string'), 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('Could not read the workbook XML.');
    return xml;
}
function partTarget(parent, target) {
    const url = new URL(target, 'https://workbook.local/' + parent);
    if (url.origin !== 'https://workbook.local') throw new Error('External worksheet parts are unsupported.');
    return decodeURIComponent(url.pathname.slice(1));
}
function partRelationships(path) {
    const slash = path.lastIndexOf('/') + 1;
    return path.slice(0, slash) + '_rels/' + path.slice(slash) + '.rels';
}

async function stageWorkbook(file) {
    if (!officeAvailable) throw new Error('Excel conversion needs the hosted office engine. Open the Vercel version of this tool.');
    const zip = await JSZip.loadAsync(file);
    const rootRels = await readXml(zip, '_rels/.rels');
    const office = [...rootRels.documentElement.children].find(rel => rel.getAttribute('Type')?.endsWith('/officeDocument'));
    if (!office) throw new Error('Choose an Excel workbook saved in XLSX format.');
    const path = partTarget('', office.getAttribute('Target'));
    const book = await readXml(zip, path);
    const rels = await readXml(zip, partRelationships(path));
    const targets = new Map([...rels.documentElement.children].map(rel => [rel.getAttribute('Id'), rel]));
    const sheets = [...book.getElementsByTagNameNS('*', 'sheet')].map((node, index) => {
        const id = [...node.attributes].find(attr => attr.localName === 'id')?.value;
        const rel = targets.get(id);
        const visible = !['hidden','veryHidden'].includes(node.getAttribute('state'));
        const worksheet = rel?.getAttribute('Type')?.endsWith('/worksheet') && rel.getAttribute('TargetMode') !== 'External';
        return { node, index, visible, name: node.getAttribute('name'), path: worksheet ? partTarget(path, rel.getAttribute('Target')) : null };
    });
    const printable = sheets.filter(sheet => sheet.visible && sheet.path);
    if (!printable.length) throw new Error('This workbook has no visible worksheets.');
    workbook = { file, zip, path, book, sheets, printable };
    const select = byId('excel-sheet');
    const all = new Option('', 'all');
    uiText(all, 'All visible worksheets');
    select.replaceChildren(all);
    for (const sheet of printable) select.add(new Option(sheet.name, sheet.index));
    uiText(byId('excel-source'), printable.length === 1 ? '{name} · {count} visible worksheet' : '{name} · {count} visible worksheets', { name: file.name, count: printable.length });
    els.processing.classList.add('hidden');
    byId('excel-staging').classList.remove('hidden');
}

function ensureElement(parent, tag, before = []) {
    const found = [...parent.children].find(child => child.localName === tag);
    if (found) return found;
    const node = parent.ownerDocument.createElementNS(parent.namespaceURI, tag);
    const next = [...parent.children].find(child => before.includes(child.localName));
    return parent.insertBefore(node, next || null);
}

function applyPrintSettings(sheet, orientation, fit) {
    const root = sheet.documentElement;
    const afterSetup = ['headerFooter','rowBreaks','colBreaks','customProperties','cellWatches','ignoredErrors','smartTags','drawing','legacyDrawing','legacyDrawingHF','drawingHF','picture','oleObjects','controls','webPublishItems','tableParts','extLst'];
    const settings = ensureElement(root, 'pageSetup', afterSetup);
    if (orientation) settings.setAttribute('orientation', orientation);
    if (fit) {
        const sheetPr = ensureElement(root, 'sheetPr', [...root.children].map(node => node.localName));
        ensureElement(sheetPr, 'pageSetUpPr').setAttribute('fitToPage', '1');
        settings.removeAttribute('scale');
        settings.setAttribute('fitToWidth', '1');
        settings.setAttribute('fitToHeight', '0');
    }
}

byId('excel-start').addEventListener('click', () => runConversion(async () => {
    const { file, zip, path, book, sheets, printable } = workbook;
    const choice = byId('excel-sheet').value;
    const selected = printable.filter(sheet => choice === 'all' || sheet.index === Number(choice));
    const orientation = byId('excel-orientation').value.toLowerCase();
    const fit = byId('excel-scale').value === 'width';
    byId('excel-staging').classList.add('hidden');
    showProgress('Preparing the selected worksheets…');
    for (const entry of sheets) {
        if (!selected.includes(entry)) {
            if (entry.visible) entry.node.setAttribute('state', 'hidden');
            continue;
        }
        if (!orientation && !fit) continue;
        const sheet = await readXml(zip, entry.path);
        applyPrintSettings(sheet, orientation, fit);
        zip.file(entry.path, xmlWriter.serializeToString(sheet));
    }
    for (const view of book.getElementsByTagNameNS('*', 'workbookView')) {
        view.setAttribute('activeTab', selected[0].index);
        view.setAttribute('firstSheet', selected[0].index);
    }
    zip.file(path, xmlWriter.serializeToString(book));
    const bytes = await zip.generateAsync({ type: 'blob' });
    workbook = null;
    uiText(els.status, 'Loading the spreadsheet engine…');
    const output = await exportOfficePdf(bytes, 'xlsx', byId('excel-fonts').files, message => { uiText(els.status, message); });
    showSingleDownload(output, fileStem(file) + '.pdf');
    uiText(byId('result-meta'), selected.length === 1 ? '{count} worksheet exported' : '{count} worksheets exported', { count: selected.length });
}));
