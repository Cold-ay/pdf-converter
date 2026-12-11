// --- Init ---
const pdfDistribution = new URL('../', document.getElementById('pdfjs-script').src);
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('build/pdf.worker.min.mjs', pdfDistribution).href;
lucide.createIcons();
const { jsPDF } = window.jspdf;

// --- State Management ---
let currentMode = 'pdf-to-img';
let mergeFiles = [];
let encryptFile = null;
let busy = false;
const pdfTasks = new Set();
const outputUrls = new Set();

// --- DOM Elements ---
const els = {
    dropZone: document.getElementById('drop-zone'),
    fileInput: document.getElementById('file-input'),
    processing: document.getElementById('processing-state'),
    status: document.getElementById('status-text'),
    output: document.getElementById('output-area'),
    gallery: document.getElementById('gallery-grid'),
    singleDown: document.getElementById('single-download-container'),
    singleDownBtn: document.getElementById('single-download-btn'),
    downFilename: document.getElementById('download-filename'),
    toolbar: document.getElementById('toolbar'),
    modeTitle: document.getElementById('mode-title'),
    modeDesc: document.getElementById('mode-desc'),
    uploadHint: document.getElementById('upload-hint'),
    uploadBtnText: document.getElementById('upload-btn-text'),
    renderStage: document.getElementById('word-render-stage'),
    passwordModal: document.getElementById('password-modal'),
    passwordInput: document.getElementById('pdf-password-input'),
    passwordError: document.getElementById('password-error'),
    passwordSubmit: document.getElementById('password-submit-btn'),
    passwordCancel: document.getElementById('password-cancel-btn'),
    togglePasswordVis: document.getElementById('toggle-password-vis'),
    mergeStaging: document.getElementById('merge-staging'),
    mergeFileList: document.getElementById('merge-file-list'),
    mergeFileCount: document.getElementById('merge-file-count'),
    mergePageSummary: document.getElementById('merge-page-summary'),
    mergeAddMoreBtn: document.getElementById('merge-add-more-btn'),
    mergeClearBtn: document.getElementById('merge-clear-btn'),
    mergeStartBtn: document.getElementById('merge-start-btn'),
    encryptStaging: document.getElementById('encrypt-staging'),
    encryptFileName: document.getElementById('encrypt-file-name'),
    encryptFileSize: document.getElementById('encrypt-file-size'),
    encryptPw: document.getElementById('encrypt-pw'),
    encryptPwConfirm: document.getElementById('encrypt-pw-confirm'),
    encryptPwError: document.getElementById('encrypt-pw-error'),
    encryptCancelBtn: document.getElementById('encrypt-cancel-btn'),
    encryptStartBtn: document.getElementById('encrypt-start-btn')
};

// --- Password Modal Logic ---
els.togglePasswordVis.addEventListener('click', () => {
    const isPassword = els.passwordInput.type === 'password';
    els.passwordInput.type = isPassword ? 'text' : 'password';
    els.togglePasswordVis.innerHTML = `<i data-lucide="${isPassword ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
    lucide.createIcons();
});

function promptForPassword(showError = false) {
    return new Promise((resolve) => {
        els.processing.classList.add('hidden');
        els.passwordInput.value = '';
        els.passwordInput.type = 'password';
        els.passwordError.classList.toggle('hidden', !showError);
        els.passwordModal.classList.remove('hidden');
        els.passwordInput.focus();
        lucide.createIcons();

        function cleanup() {
            els.passwordInput.value = '';
            els.passwordModal.classList.add('hidden');
            els.passwordInput.classList.remove('ring-2', 'ring-red-400', 'border-red-400');
            els.passwordSubmit.removeEventListener('click', onSubmit);
            els.passwordCancel.removeEventListener('click', onCancel);
            els.passwordInput.removeEventListener('keydown', onKeydown);
            els.passwordInput.removeEventListener('input', onInput);
        }

        function onSubmit() {
            const pw = els.passwordInput.value;
            if (!pw) {
                els.passwordInput.classList.add('ring-2', 'ring-red-400', 'border-red-400');
                els.passwordInput.focus();
                return;
            }
            cleanup();
            resolve(pw);
        }

        function onCancel() {
            cleanup();
            resolve(null);
        }

        function onInput() {
            els.passwordInput.classList.remove('ring-2', 'ring-red-400', 'border-red-400');
        }

        function onKeydown(e) {
            if (e.key === 'Enter') onSubmit();
            if (e.key === 'Escape') onCancel();
        }

        els.passwordSubmit.addEventListener('click', onSubmit);
        els.passwordCancel.addEventListener('click', onCancel);
        els.passwordInput.addEventListener('keydown', onKeydown);
        els.passwordInput.addEventListener('input', onInput);
    });
}

// --- Merge Staging Logic ---
function addQueueFiles(files) {
    if (busy) return;
    const heic = currentMode === 'heic';
    const allowed = toolCatalog[currentMode].accept;
    if (files.some(file => !acceptsFile(allowed, file))) {
        return showError(phrase('Choose only {formats} files.', { formats: allowed.split(',').join(', ') }));
    }
    if (files.length === 0) return;
    mergeFiles.push(...files);
    uiText(document.getElementById('queue-title'), heic ? 'Photos in output order' : 'Files to merge');
    uiText(els.mergeStartBtn, heic ? 'Convert photos' : 'Merge PDFs');
    els.dropZone.classList.add('hidden');
    els.mergeStaging.classList.remove('hidden');
    renderMergeList();
}

function removeMergeFile(index) {
    mergeFiles.splice(index, 1);
    if (mergeFiles.length === 0) {
        els.mergeStaging.classList.add('hidden');
        els.dropZone.classList.remove('hidden');
    }
    renderMergeList();
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function renderMergeList() {
    els.mergeFileList.innerHTML = '';
    els.mergeFileCount.textContent = mergeFiles.length;
    els.mergeStartBtn.disabled = mergeFiles.length < (currentMode === 'heic' ? 1 : 2);

    mergeFiles.forEach((file, idx) => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-3 px-6 py-3 hover:bg-slate-50 transition-colors group';
        row.innerHTML = `
            <div class="w-8 h-8 bg-red-50 text-red-500 rounded-lg flex items-center justify-center flex-shrink-0">
                <i data-lucide="file-text" class="w-4 h-4"></i>
            </div>
            <div class="flex-1 min-w-0">
                <p class="text-sm font-medium text-slate-800 truncate"></p>
                <p class="text-xs text-slate-400">${formatFileSize(file.size)}</p>
            </div>
            <span class="text-xs text-slate-400 font-mono w-6 text-center flex-shrink-0">${idx + 1}</span>
            <button type="button" aria-label="Remove file" data-merge-remove="${idx}"
                class="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        `;
        row.querySelector('p').textContent = file.name;
        const remove = row.querySelector('[data-merge-remove]');
        uiAttribute(remove, 'aria-label', 'Remove file');
        for (const [direction, step] of [['up', -1], ['down', 1]]) {
            const move = document.createElement('button');
            move.type = 'button';
            move.className = 'p-1.5 rounded-lg';
            uiAttribute(move, 'aria-label', phrase(step < 0 ? 'Move {file} up' : 'Move {file} down', { file: file.name }));
            move.innerHTML = '<i data-lucide="chevron-' + direction + '" class="w-4 h-4"></i>';
            const next = idx + step;
            move.disabled = next < 0 || next >= mergeFiles.length;
            move.onclick = () => {
                [mergeFiles[idx], mergeFiles[next]] = [mergeFiles[next], mergeFiles[idx]];
                renderMergeList();
            };
            row.insertBefore(move, remove);
        }
        els.mergeFileList.appendChild(row);
    });

    const totalSize = mergeFiles.reduce((sum, f) => sum + f.size, 0);
    const count = mergeFiles.length;
    uiText(els.mergePageSummary, !count ? '' : count === 1 ? '{count} file — {size} total' : '{count} files — {size} total',
        { count, size: formatFileSize(totalSize) });

    lucide.createIcons();

    els.mergeFileList.querySelectorAll('[data-merge-remove]').forEach(btn => {
        btn.addEventListener('click', () => removeMergeFile(parseInt(btn.dataset.mergeRemove)));
    });
}

['dragenter', 'dragover', 'dragleave', 'drop'].forEach(e => {
    els.mergeStaging.addEventListener(e, (ev) => { ev.preventDefault(); ev.stopPropagation(); });
});
els.mergeStaging.addEventListener('dragenter', () => els.mergeStaging.classList.add('ring-2', 'ring-indigo-400'));
els.mergeStaging.addEventListener('dragleave', () => els.mergeStaging.classList.remove('ring-2', 'ring-indigo-400'));
els.mergeStaging.addEventListener('drop', (e) => {
    els.mergeStaging.classList.remove('ring-2', 'ring-indigo-400');
    addQueueFiles(Array.from(e.dataTransfer.files));
});

els.mergeAddMoreBtn.addEventListener('click', () => els.fileInput.click());
els.mergeClearBtn.addEventListener('click', () => {
    mergeFiles = [];
    els.mergeStaging.classList.add('hidden');
    els.dropZone.classList.remove('hidden');
    renderMergeList();
});
els.mergeStartBtn.addEventListener('click', () => {
    const heic = currentMode === 'heic';
    if (mergeFiles.length < (heic ? 1 : 2)) return;
    els.mergeStaging.classList.add('hidden');
    els.processing.classList.remove('hidden');
    uiText(els.status, "Initializing...");
    runConversion(() => heic ? convertHeic([...mergeFiles]) : processMergePdf([...mergeFiles]));
});

// --- Encrypt Staging Logic ---
function showEncryptStaging(file) {
    encryptFile = file;
    els.dropZone.classList.add('hidden');
    els.encryptStaging.classList.remove('hidden');
    els.encryptFileName.textContent = file.name;
    els.encryptFileSize.textContent = formatFileSize(file.size);
    els.encryptPw.value = '';
    els.encryptPwConfirm.value = '';
    els.encryptPwError.classList.add('hidden');
    els.encryptPw.focus();
    lucide.createIcons();
}

els.encryptCancelBtn.addEventListener('click', () => resetUI());
els.encryptStartBtn.addEventListener('click', () => {
    const pw = els.encryptPw.value;
    const pw2 = els.encryptPwConfirm.value;
    if (!pw) {
        uiText(els.encryptPwError, 'Please enter a password.');
        els.encryptPwError.classList.remove('hidden');
        els.encryptPw.focus();
        return;
    }
    if (pw.length < 4) {
        uiText(els.encryptPwError, 'Password must be at least 4 characters.');
        els.encryptPwError.classList.remove('hidden');
        els.encryptPw.focus();
        return;
    }
    if (pw.length > 32 || /[^\x20-\x7e]/.test(pw)) {
        uiText(els.encryptPwError, 'Use 4–32 printable ASCII characters; this PDF encryption library does not support other passwords.');
        els.encryptPwError.classList.remove('hidden');
        return;
    }
    if (pw !== pw2) {
        uiText(els.encryptPwError, 'Passwords do not match.');
        els.encryptPwError.classList.remove('hidden');
        els.encryptPwConfirm.focus();
        return;
    }
    els.encryptPwError.classList.add('hidden');
    els.encryptStaging.classList.add('hidden');
    els.processing.classList.remove('hidden');
    uiText(els.status, "Initializing...");
    els.encryptPw.value = els.encryptPwConfirm.value = '';
    runConversion(() => processEncryptPdf(encryptFile, pw));
});

els.encryptPw.addEventListener('input', () => els.encryptPwError.classList.add('hidden'));
els.encryptPwConfirm.addEventListener('input', () => els.encryptPwError.classList.add('hidden'));

// --- Event Listeners ---
els.fileInput.addEventListener('change', handleFiles);

['dragenter', 'dragover', 'dragleave', 'drop'].forEach(e => {
    els.dropZone.addEventListener(e, (ev) => { ev.preventDefault(); ev.stopPropagation(); });
});
els.dropZone.addEventListener('dragenter', () => els.dropZone.classList.add('drag-active'));
els.dropZone.addEventListener('dragleave', () => els.dropZone.classList.remove('drag-active'));
els.dropZone.addEventListener('drop', (e) => {
    els.dropZone.classList.remove('drag-active');
    handleFiles({ target: { files: e.dataTransfer.files } });
});

// --- Mode Switching ---
function switchMode(mode) {
    if (busy || !Object.hasOwn(toolCatalog, mode)) return;
    if (['word-to-pdf', 'excel-to-pdf'].includes(mode) && location.hostname === 'cold-ay.github.io' && !officeAvailable) {
        location.assign('https://filebench-tools.vercel.app/#' + mode);
        return;
    }
    currentMode = mode;
    resetUI();
    drawWorkspace(mode);
    if (location.hash !== '#' + mode) history.replaceState(null, '', '#' + mode);
}

function showError(message) {
    const panel = document.getElementById('workspace-error');
    // Keep a third-party engine's diagnostic available in either language.
    const diagnostic = typeof message === 'string' && !Object.hasOwn(traditionalChinese, message);
    uiText(panel, diagnostic ? phrase('{detail}', { detail: message }) : message);
    panel.classList.remove('hidden');
}

function resetUI() {
    els.passwordInput.value = els.encryptPw.value = els.encryptPwConfirm.value = '';
    outputUrls.forEach(url => URL.revokeObjectURL(url));
    outputUrls.clear();
    els.singleDownBtn.onclick = null;
    els.downFilename.textContent = '';
    resetDocumentTools();
    clearScan();
    clearMarks();
    clearComparison();
    clearWorkbook();
    uiText(document.getElementById('result-title'), 'Conversion complete');
    els.output.classList.add('hidden');
    els.processing.classList.add('hidden');
    els.dropZone.classList.remove('hidden');
    els.gallery.innerHTML = '';
    els.gallery.classList.add('hidden');
    els.singleDown.classList.add('hidden');
    els.mergeStaging.classList.add('hidden');
    els.encryptStaging.classList.add('hidden');
    els.fileInput.value = '';
    mergeFiles = [];
    encryptFile = null;
}

// --- Main Handler ---
function handleFiles(e) {
    if (busy) return;
    const files = Array.from(e.target.files);
    els.fileInput.value = '';
    if (files.length === 0) return;

    const tool = toolCatalog[currentMode];
    document.getElementById('workspace-error').classList.add('hidden');
    if (!tool.multiple && files.length !== 1) return showError('Choose one file for this tool.');
    if (files.some(file => !acceptsFile(tool.accept, file))) {
        return showError(phrase('Choose a file with one of these extensions: {formats}', { formats: tool.accept.split(',').join(', ') }));
    }
    if (currentMode === 'merge-pdf' || currentMode === 'heic') return addQueueFiles(files);
    if (currentMode === 'encrypt-pdf') return showEncryptStaging(files[0]);
    if (currentMode === 'compare-pdf') return stageComparison(files[0]);
    if (currentMode === 'scan-pdf') return addScanPhotos(files);
    return processFiles(files);
}

async function runConversion(action, recover = resetUI) {
    if (busy) return;
    busy = true;
    const panels = document.querySelectorAll('#tool-nav, #next-tools, #drop-zone, #output-area, .form-panel, #merge-staging, #encrypt-staging');
    panels.forEach(panel => { panel.inert = true; });
    document.getElementById('workspace-main').setAttribute('aria-busy', 'true');
    document.getElementById('workspace-error').classList.add('hidden');
    try {
        await action();
    } catch (err) {
        recover();
        if (err.name !== 'AbortError') {
            showError(err.uiMessage || err.message || (typeof err === 'string' && err) || 'Conversion failed. Try another file.');
        }
    } finally {
        await Promise.allSettled([...pdfTasks].map(task => task.destroy()));
        pdfTasks.clear();
        panels.forEach(panel => { panel.inert = false; });
        document.getElementById('workspace-main').removeAttribute('aria-busy');
        busy = false;
    }
}

async function openPdf(options, tasks = pdfTasks) {
    const task = pdfjsLib.getDocument({
        cMapUrl: new URL('cmaps/', pdfDistribution).href,
        cMapPacked: true,
        standardFontDataUrl: new URL('standard_fonts/', pdfDistribution).href,
        ...options, isEvalSupported: false
    });
    tasks.add(task);
    return task.promise;
}

function showProgress(message) {
    els.dropZone.classList.add('hidden');
    els.processing.classList.remove('hidden');
    uiText(els.status, message);
}

async function processFiles(files) {
    showProgress('Reading your file…');
    await runConversion(async () => {
        const file = files[0];
        switch (currentMode) {
            case 'pdf-to-img': return processPdfToImg(file);
            case 'img-to-pdf': return processImgToPdf(files);
            case 'word-to-pdf': return processWordToPdf(file);
            case 'unlock-pdf': return processUnlockPdf(file);
            case 'split-pdf': return stageSplit(file);
            case 'page-numbers':
            case 'watermark': return stageMarks(file);
            case 'pdf-to-text': return extractText(file);
            case 'ocr': return makeSearchable(file);
            case 'excel-to-pdf': return stageWorkbook(file);
        }
    });
}

async function loadPdfWithPassword(arrayBuffer, tasks = pdfTasks) {
    let showError = false;
    while (true) {
        const password = await promptForPassword(showError);
        if (password === null) return null;

        try {
            return await openPdf({ data: arrayBuffer.slice(0), password }, tasks);
        } catch (err) {
            if (err.name === 'PasswordException') {
                showError = true;
                continue;
            }
            throw err;
        }
    }
}

// --- Engine 1: PDF to Image (Original) ---
async function processPdfToImg(file) {
    const arrayBuffer = await file.arrayBuffer();
    const fmt = document.getElementById('fmt-select').value;
    const qualityScale = parseFloat(document.getElementById('quality-select').value);

    let pdf;
    try {
        pdf = await openPdf({ data: arrayBuffer.slice(0) });
    } catch (err) {
        if (err.name === 'PasswordException') {
            pdf = await loadPdfWithPassword(arrayBuffer);
            if (!pdf) { resetUI(); return; }
        } else {
            throw err;
        }
    }

    els.processing.classList.add('hidden');
    els.output.classList.remove('hidden');
    els.gallery.classList.remove('hidden');

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: qualityScale });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');

        if (fmt === 'jpeg') {
            ctx.fillStyle = '#FFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        await page.render({ canvasContext: ctx, viewport }).promise;

        let dlUrl, prevUrl, ext;
        if (fmt === 'tiff') {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const tiff = UTIF.encodeImage(imgData.data, canvas.width, canvas.height);
            dlUrl = URL.createObjectURL(new Blob([tiff], { type: 'image/tiff' }));
            outputUrls.add(dlUrl);
            prevUrl = canvas.toDataURL('image/png');
            ext = 'tiff';
        } else {
            dlUrl = canvas.toDataURL(`image/${fmt}`, 0.9);
            prevUrl = dlUrl;
            ext = fmt === 'jpeg' ? 'jpg' : fmt;
        }

        const div = document.createElement('div');
        div.className = "bg-white rounded-xl shadow border border-slate-200 overflow-hidden";
        div.innerHTML = `
            <div class="h-48 bg-slate-100 flex items-center justify-center overflow-hidden">
                <img src="${prevUrl}" class="h-full object-contain">
            </div>
            <div class="p-3 flex justify-between items-center bg-white">
                <span class="font-bold text-sm">Page ${i}</span>
                <button type="button"
                    class="text-indigo-600 hover:bg-indigo-50 p-2 rounded-lg"
                    data-download-url="${dlUrl}"
                    data-download-name="page-${i}.${ext}"
                    title="Download">
                    <i data-lucide="download" class="w-4 h-4"></i>
                </button>
            </div>
        `;
        els.gallery.appendChild(div);

        const downloadBtn = div.querySelector('[data-download-url]');
        uiAttribute(downloadBtn, 'title', 'Download');
        uiText(div.querySelector('span'), 'Page {page}', { page: i });
        downloadBtn.addEventListener('click', async () => {
            downloadBtn.disabled = true;
            try {
                await saveUrlWithPicker(
                    downloadBtn.dataset.downloadUrl,
                    downloadBtn.dataset.downloadName
                );
            } catch (error) {
                if (error.name === 'AbortError') return;
                alert(translate("Unable to save the file. Please try again."));
            } finally {
                downloadBtn.disabled = false;
            }
        });
    }
    lucide.createIcons();
    uiText(document.getElementById('result-meta'), '{count} Pages Converted', { count: pdf.numPages });
}

// --- Engine 2: Image to PDF ---
async function processImgToPdf(files) {
    uiText(els.status, 'Merging {count} images...', { count: files.length });
    let doc;
    const fit = document.getElementById('page-size-select').value === 'fit';
    for (const file of files) {
        const image = new Image();
        image.src = await readFileAsDataURL(file);
        await image.decode();
        // Normalize supported browser image formats, including WebP, to PNG.
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        const width = fit ? canvas.width * 72 / 96 : 595.28;
        const height = fit ? canvas.height * 72 / 96 : 841.89;
        const orientation = width > height ? 'l' : 'p';
        if (!doc) doc = new jsPDF({ compress: true, unit: 'pt', format: [width, height], orientation });
        else doc.addPage([width, height], orientation);
        const ratio = Math.min(width / canvas.width, height / canvas.height);
        const w = canvas.width * ratio, h = canvas.height * ratio;
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', (width - w) / 2, (height - h) / 2, w, h);
        canvas.width = canvas.height = 0;
    }
    showSingleDownload(doc.output('blob'), 'combined-images.pdf');
}

// --- Engine 3: Word to PDF ---
const wordEngine = document.getElementById('word-engine');
const officeAvailable = window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
if (!officeAvailable) {
    wordEngine.options[0].disabled = true;
    wordEngine.value = 'preview';
}

function updateWordOptions() {
    const office = wordEngine.value === 'writer';
    document.getElementById('word-host').classList.toggle('hidden', officeAvailable);
    document.getElementById('word-font-label').classList.toggle('hidden', !office);
    uiText(document.getElementById('word-help'), office
        ? 'Export locally using LibreOffice (about 80 MB on first use). Add the original fonts for a closer match. For an exact Word layout, save as PDF in Microsoft Word.'
        : 'Image preview. Fonts and page breaks may differ from Word.');
}
wordEngine.addEventListener('change', updateWordOptions);

async function processWordToPdf(file) {
    if (wordEngine.value === 'preview') return renderWordPreview(file);
    uiText(els.status, 'Loading the office engine…');
    const blob = await exportOfficePdf(file, 'docx', document.getElementById('word-fonts').files,
        message => { uiText(els.status, message); });
    showSingleDownload(blob, file.name.replace(/\.docx$/i, '.pdf'));
}

async function renderWordPreview(file) {
    uiText(els.status, "Rendering Word page layout...");
    // Isolate document styles from Tailwind's resets and the application's CSS.
    const frame = document.createElement('iframe');
    frame.style.cssText = 'width:1600px;height:1200px;border:0';
    frame.setAttribute('sandbox', 'allow-same-origin');
    els.renderStage.appendChild(frame);
    try {
        const target = frame.contentDocument;
        target.head.innerHTML = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; frame-src \'self\' about:; img-src data: blob:; font-src data: blob:; style-src \'unsafe-inline\'">';
        target.body.style.margin = '0';
        await docx.renderAsync(await file.arrayBuffer(), target.body, target.head, {
            inWrapper: false, ignoreWidth: false, ignoreHeight: false,
            ignoreFonts: false, breakPages: true, ignoreLastRenderedPageBreak: false,
            renderHeaders: true, renderFooters: true, renderAltChunks: false,
            useBase64URL: true
        });
        await target.fonts.ready;
        await Promise.all([...target.images].map(img => img.decode()));
        const pages = [...target.querySelectorAll('section.docx')];
        if (!pages.length) throw new Error('No renderable pages found in this Word document.');
        let doc;
        for (const [index, page] of pages.entries()) {
            uiText(els.status, 'Rendering Word page {page} of {total}...', { page: index + 1, total: pages.length });
            const bounds = page.getBoundingClientRect();
            const expectedHeight = parseFloat(frame.contentWindow.getComputedStyle(page).minHeight);
            if (expectedHeight && bounds.height > expectedHeight + 2) {
                throw new Error('This preview needs automatic pagination. Choose Office layout or open the office layout converter to export the full document.');
            }
            const width = bounds.width * 72 / 96;
            const height = bounds.height * 72 / 96;
            const orientation = width > height ? 'l' : 'p';
            if (!doc) doc = new jsPDF({ compress: true, unit: 'pt', format: [width, height], orientation });
            else doc.addPage([width, height], orientation);
            const canvas = await html2canvas(page, { scale: 2, backgroundColor: '#ffffff', logging: false });
            doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height);
            canvas.width = canvas.height = 0;
        }
        showSingleDownload(doc.output('blob'), file.name.replace(/\.docx$/i, '.pdf'));
    } finally {
        frame.remove();
    }
}

// --- Engine 4: Merge PDFs (pdf-lib) ---
async function processMergePdf(files) {
    const { PDFDocument } = PDFLib;
    const mergedPdf = await PDFDocument.create();
    let totalPages = 0;

    for (let i = 0; i < files.length; i++) {
        uiText(els.status, 'Processing file {index} of {total}: {file}', { index: i + 1, total: files.length, file: files[i].name });
        const arrayBuffer = await files[i].arrayBuffer();

        let srcDoc;
        try {
            srcDoc = await PDFDocument.load(arrayBuffer);
        } catch (err) {
            if (err.message && err.message.includes('encrypted')) {
                alert(translate(phrase('"{file}" is password-protected. Please unlock it before merging.', { file: files[i].name })));
                resetUI();
                return;
            }
            throw err;
        }

        const pages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        pages.forEach(page => mergedPdf.addPage(page));
        totalPages += pages.length;
    }

    uiText(els.status, "Finalizing merged PDF...");
    const mergedBytes = await mergedPdf.save();
    const blob = new Blob([mergedBytes], { type: 'application/pdf' });
    showSingleDownload(blob, 'merged.pdf');
    uiText(document.getElementById('result-meta'), '{files} PDFs merged — {pages} total pages', { files: files.length, pages: totalPages });
}

// --- Engine 5: Unlock PDF ---
async function processUnlockPdf(file) {
    uiText(els.status, "Checking encryption...");
    const arrayBuffer = await file.arrayBuffer();
    const { PDFDocument } = PDFLib;

    // Step 1: Confirm the PDF is actually encrypted
    let isEncrypted = false;
    try {
        await PDFDocument.load(arrayBuffer);
    } catch (err) {
        if (err.message && err.message.includes('encrypted')) {
            isEncrypted = true;
        } else {
            throw err;
        }
    }

    if (!isEncrypted) {
        alert(translate('This PDF is not encrypted. No unlock needed.'));
        resetUI();
        return;
    }

    // Step 2: Check if PDF.js can open it without a password (owner-password-only)
    let pdf = null;
    let needsUserPassword = false;
    try {
        pdf = await openPdf({ data: arrayBuffer.slice(0) });
    } catch (err) {
        if (err.name === 'PasswordException') {
            needsUserPassword = true;
        } else {
            throw err;
        }
    }

    // pdf-lib does not decrypt streams. Even owner-only encryption must
    // be decoded by PDF.js before rebuilding the unprotected document.
    if (needsUserPassword) {
        pdf = await loadPdfWithPassword(arrayBuffer);
        if (!pdf) { resetUI(); return; }
    }
    els.processing.classList.remove('hidden');

    const scale = 2;
    const firstPage = await pdf.getPage(1);
    const vp = firstPage.getViewport({ scale: 1 });
    const isLandscape = vp.width > vp.height;

    const doc = new jsPDF({
        orientation: isLandscape ? 'l' : 'p',
        unit: 'pt',
        format: [vp.width, vp.height]
    });

    for (let i = 1; i <= pdf.numPages; i++) {
        uiText(els.status, 'Rendering page {page} of {total}...', { page: i, total: pdf.numPages });
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;

        const imgData = canvas.toDataURL('image/jpeg', 0.92);

        if (i > 1) {
            const pageLandscape = viewport.width > viewport.height;
            doc.addPage([viewport.width / scale, viewport.height / scale], pageLandscape ? 'l' : 'p');
        }

        const pw = doc.internal.pageSize.getWidth();
        const ph = doc.internal.pageSize.getHeight();
        doc.addImage(imgData, 'JPEG', 0, 0, pw, ph);
    }

    uiText(els.status, "Saving unlocked PDF...");
    const blob = doc.output('blob');
    const outName = file.name.replace(/\.pdf$/i, '') + '-unlocked.pdf';
    showSingleDownload(blob, outName);
    uiText(document.getElementById('result-meta'), 'Unlocked — {count} pages', { count: pdf.numPages });
}

// --- Engine 6: Encrypt PDF (PDF.js render → jsPDF with encryption) ---
async function processEncryptPdf(file, password) {
    uiText(els.status, "Reading PDF...");
    const arrayBuffer = await file.arrayBuffer();

    let pdf;
    try {
        pdf = await openPdf({ data: arrayBuffer.slice(0) });
    } catch (err) {
        if (err.name === 'PasswordException') {
            alert(translate('This PDF is already encrypted. Please unlock it first.'));
            resetUI();
            return;
        }
        throw err;
    }

    const firstPage = await pdf.getPage(1);
    const scale = 2;
    const vp = firstPage.getViewport({ scale: 1 });
    const isLandscape = vp.width > vp.height;

    const doc = new jsPDF({
        orientation: isLandscape ? 'l' : 'p',
        unit: 'pt',
        format: [vp.width, vp.height],
        encryption: {
            userPassword: password,
            ownerPassword: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
            userPermissions: []
        }
    });

    for (let i = 1; i <= pdf.numPages; i++) {
        uiText(els.status, 'Encrypting page {page} of {total}...', { page: i, total: pdf.numPages });

        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;

        const imgData = canvas.toDataURL('image/jpeg', 0.92);

        if (i > 1) {
            const pageVp = page.getViewport({ scale: 1 });
            const pageLandscape = pageVp.width > pageVp.height;
            doc.addPage([pageVp.width, pageVp.height], pageLandscape ? 'l' : 'p');
        }

        const pw = doc.internal.pageSize.getWidth();
        const ph = doc.internal.pageSize.getHeight();
        doc.addImage(imgData, 'JPEG', 0, 0, pw, ph);
    }

    uiText(els.status, "Finalizing encrypted PDF...");
    const blob = doc.output('blob');
    const outName = file.name.replace(/\.pdf$/i, '') + '-encrypted.pdf';
    showSingleDownload(blob, outName);
    uiText(document.getElementById('result-meta'), 'Encrypted — {count} pages', { count: pdf.numPages });
}

// --- Helpers ---
function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = () => reject(reader.error || new Error('Unable to read file.'));
        reader.onabort = () => reject(new Error('File reading was cancelled.'));
        reader.readAsDataURL(file);
    });
}

function getAcceptForFilename(filename, fallbackType) {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) {
        return { description: translate('PDF Document'), accept: { 'application/pdf': ['.pdf'] } };
    }
    if (lower.endsWith('.png')) {
        return { description: translate('PNG Image'), accept: { 'image/png': ['.png'] } };
    }
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
        return { description: translate('JPEG Image'), accept: { 'image/jpeg': ['.jpg', '.jpeg'] } };
    }
    if (lower.endsWith('.tiff') || lower.endsWith('.tif')) {
        return { description: translate('TIFF Image'), accept: { 'image/tiff': ['.tiff', '.tif'] } };
    }
    if (lower.endsWith('.txt')) return { description: translate('Text file'), accept: { 'text/plain': ['.txt'] } };
    if (lower.endsWith('.zip')) return { description: translate('ZIP archive'), accept: { 'application/zip': ['.zip'] } };
    if (fallbackType) {
        return { description: translate('File'), accept: { [fallbackType]: [] } };
    }
    return null;
}

async function saveBlobWithPicker(blob, filename) {
    if (window.showSaveFilePicker) {
        const typeEntry = getAcceptForFilename(filename, blob.type);
        const pickerOptions = {
            suggestedName: filename
        };
        if (typeEntry) {
            pickerOptions.types = [typeEntry];
        }

        const handle = await window.showSaveFilePicker(pickerOptions);
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return;
    }

    // Fallback: browser download prompt
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveUrlWithPicker(url, filename) {
    const response = await fetch(url);
    const blob = await response.blob();
    await saveBlobWithPicker(blob, filename);
}

function showSingleDownload(blob, filename) {
    els.processing.classList.add('hidden');
    els.output.classList.remove('hidden');
    els.singleDown.classList.remove('hidden');
    els.downFilename.innerText = filename;
    if (currentMode === 'word-to-pdf') {
        document.getElementById('compare-word-action').classList.remove('hidden');
        document.getElementById('compare-word').onclick = () => {
            if (busy) return;
            const converted = new File([blob], filename, { type: 'application/pdf' });
            switchMode('compare-pdf');
            stageComparison(converted, true);
        };
    }

    els.singleDownBtn.onclick = async () => {
        els.singleDownBtn.disabled = true;
        try {
            await saveBlobWithPicker(blob, filename);
        } catch (error) {
            if (error.name === 'AbortError') return;
            alert(translate("Unable to save the file. Please try again."));
        } finally {
            els.singleDownBtn.disabled = false;
        }
    };
    uiText(document.getElementById('result-meta'), "File Ready");
}

mountWorkspace();
document.getElementById('fmt-select').addEventListener('change', updateOutputDiagram);
document.getElementById('heic-format').addEventListener('change', updateOutputDiagram);
const initialMode = location.hash.slice(1);
switchMode(Object.hasOwn(toolCatalog, initialMode) ? initialMode : 'pdf-to-img');
