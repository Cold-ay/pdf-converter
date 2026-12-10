function engineAsset(bundledPath, cdnPath) {
    return document.documentElement.hasAttribute('data-bundled')
        ? new URL('vendor/' + bundledPath, document.baseURI).href
        : 'https://cdn.jsdelivr.net/npm/' + cdnPath;
}

async function convertHeic(files) {
    await loadToolScript(engineAsset('heic/heic-to.js', 'heic-to@1.6.7/dist/iife/heic-to.js'));
    const pdf = byId('heic-format').value === 'pdf' ? await PDFLib.PDFDocument.create() : null;
    const zip = !pdf && files.length > 1 ? new JSZip() : null;
    for (const [index, file] of files.entries()) {
        uiText(els.status, 'Converting photo {index} of {total}…', { index: index + 1, total: files.length });
        const jpg = await HeicTo({ blob: file, type: 'image/jpeg', quality: .92 });
        if (pdf) {
            const image = await pdf.embedJpg(await jpg.arrayBuffer());
            const width = image.width * .75, height = image.height * .75;
            pdf.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
        } else if (zip) {
            const name = fileStem(file).replace(/[/\\]/g, '_');
            zip.file(String(index + 1).padStart(String(files.length).length, '0') + '-' + name + '.jpg', jpg);
        } else {
            showSingleDownload(jpg, fileStem(file) + '.jpg');
        }
    }
    if (pdf) showSingleDownload(new Blob([await pdf.save()], { type: 'application/pdf' }), files.length === 1 ? fileStem(files[0]) + '.pdf' : 'photos.pdf');
    if (zip) showSingleDownload(await zip.generateAsync({ type: 'blob' }), 'photos.zip');
    uiText(byId('result-meta'), files.length === 1 ? '{count} photo converted' : '{count} photos converted', { count: files.length });
}

async function startOcrWorker(progress) {
    await loadToolScript(engineAsset('ocr/tesseract.min.js', 'tesseract.js@6.0.1/dist/tesseract.min.js'));
    const local = document.documentElement.hasAttribute('data-bundled');
    const options = {
        workerPath: engineAsset('ocr/worker.min.js', 'tesseract.js@6.0.1/dist/worker.min.js'),
        corePath: engineAsset('ocr/core', 'tesseract.js-core@6.1.2'),
        workerBlobURL: !local,
        logger: progress,
        errorHandler: error => console.error('OCR', error)
    };
    if (local) options.langPath = new URL('vendor/ocr/lang', document.baseURI).href;
    return Tesseract.createWorker(byId('ocr-language').value, 1, options);
}

async function imageScanPdf(file) {
    const image = new Image();
    const url = URL.createObjectURL(file);
    const canvas = document.createElement('canvas');
    try {
        image.src = url;
        await image.decode();
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0);
        const pdf = await PDFLib.PDFDocument.create();
        const buffer = await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not read this image.')), 'image/png'));
        const png = await pdf.embedPng(await buffer.arrayBuffer());
        const width = canvas.width * .75, height = canvas.height * .75;
        pdf.addPage([width, height]).drawImage(png, { x: 0, y: 0, width, height });
        return new File([await pdf.save()], fileStem(file) + '.pdf', { type: 'application/pdf' });
    } finally {
        URL.revokeObjectURL(url);
        canvas.width = canvas.height = 0;
    }
}

// Place the OCR layer back into the original page's coordinate system,
// including its crop-box offset and rotation.
function placeTextLayer(page, layer, viewport) {
    const [x, y] = viewport.convertToPdfPoint(0, viewport.height);
    const right = viewport.convertToPdfPoint(viewport.width, viewport.height);
    const top = viewport.convertToPdfPoint(0, 0);
    page.drawPage(layer, {
        x, y,
        width: Math.hypot(right[0] - x, right[1] - y),
        height: Math.hypot(top[0] - x, top[1] - y),
        rotate: PDFLib.degrees(Math.atan2(right[1] - y, right[0] - x) * 180 / Math.PI)
    });
}

async function makeSearchable(file) {
    const source = isPdfFile(file) ? file : await imageScanPdf(file);
    const pdf = await readEditablePdf(source);
    const display = await readDisplayPdf(source);
    let worker, number = 0, added = 0, skipped = 0;
    const empty = [];
    try {
        for (number = 1; number <= display.numPages; number++) {
            uiText(els.status, 'Page {page} of {total} · Checking for text…', { page: number, total: display.numPages });
            const page = await display.getPage(number);
            const canvas = document.createElement('canvas');
            try {
                if (await pageText(page)) { skipped++; continue; }
                if (!worker) {
                    uiText(els.status, 'Loading OCR and the selected language data…');
                    worker = await startOcrWorker(update => {
                        if (update.status === 'recognizing text') uiText(els.status, 'Page {page} of {total} · Recognizing text {percent}%', { page: number, total: display.numPages, percent: Math.round(update.progress * 100) });
                    });
                }
                const viewport = page.getViewport({ scale: 1 });
                const scale = Math.min(3, 3200 / Math.max(viewport.width, viewport.height));
                const render = page.getViewport({ scale });
                canvas.width = Math.max(1, Math.ceil(render.width));
                canvas.height = Math.max(1, Math.ceil(render.height));
                await page.render({ canvasContext: canvas.getContext('2d'), viewport: render, background: 'white' }).promise;
                const { data } = await worker.recognize(canvas, { pdfTextOnly: true }, { pdf: true, text: true });
                if (!data.text.trim()) { empty.push(number); continue; }
                const [layer] = await pdf.embedPdf(new Uint8Array(data.pdf), [0]);
                placeTextLayer(pdf.getPage(number - 1), layer, viewport);
                added++;
            } finally {
                canvas.width = canvas.height = 0;
                page.cleanup();
            }
        }
        const out = added ? new Blob([await pdf.save()], { type: 'application/pdf' }) : source;
        showSingleDownload(out, fileStem(file) + '-ocr.pdf');
        const summary = byId('result-meta');
        uiText(summary, added === 1 ? '{count} page recognized · {skipped} already had text' : '{count} pages recognized · {skipped} already had text', { count: added, skipped });
        if (empty.length) summary.append(messageText(phrase(' · No text detected on pages {pages}', { pages: empty.join(', ') })));
    } finally {
        if (worker) await worker.terminate();
    }
}
