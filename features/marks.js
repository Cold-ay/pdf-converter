let markSource = null;
const markPositions = [
    ['top-left', 'Top left'], ['top-center', 'Top centre'], ['top-right', 'Top right'],
    ['middle-left', 'Middle left'], ['middle-center', 'Centre'], ['middle-right', 'Middle right'],
    ['bottom-left', 'Bottom left'], ['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right']
];
for (const [value, label] of markPositions) {
    const option = document.createElement('option');
    option.value = value;
    uiText(option, label);
    byId('marks-position').append(option);
}

function hideMarkPreview() {
    byId('marks-preview').classList.add('hidden');
    byId('marks-canvas').width = byId('marks-canvas').height = 1;
}

function clearMarks() {
    markSource = null;
    byId('marks-staging').reset();
    byId('marks-staging').classList.add('hidden');
    updateFileCaption(byId('watermark-logo'));
    hideMarkPreview();
}

function toggleWatermarkKind() {
    const logo = byId('watermark-kind').value === 'image';
    byId('watermark-image-field').classList.toggle('hidden', !logo);
    byId('watermark-text-field').classList.toggle('hidden', logo);
    byId('watermark-color-field').classList.toggle('hidden', logo);
}

async function stageMarks(file) {
    const pdf = await readEditablePdf(file);
    const count = pdf.getPageCount();
    if (!count) throw new Error('This PDF has no pages.');
    markSource = {file, count};
    const numbers = currentMode === 'page-numbers';
    for (const [id, active] of [['number-settings', numbers], ['watermark-settings', !numbers]]) {
        byId(id).classList.toggle('hidden', !active);
        byId(id).disabled = !active;
    }
    byId('marks-position').value = numbers ? 'bottom-center' : 'middle-center';
    toggleWatermarkKind();
    uiText(byId('marks-heading'), numbers ? 'Numbering settings' : 'Watermark settings');
    uiText(byId('marks-save'), numbers ? 'Save numbered PDF' : 'Save watermarked PDF');
    uiText(byId('marks-source'), count === 1 ? '{name} · {count} page' : '{name} · {count} pages', {name: file.name, count});
    els.processing.classList.add('hidden');
    byId('marks-staging').classList.remove('hidden');
}

// Map upright display coordinates back into the PDF's visible, rotated page.
function markFrame(page) {
    const media = page.getMediaBox(), crop = page.getCropBox();
    const x = Math.max(media.x, crop.x), y = Math.max(media.y, crop.y);
    const w = Math.min(media.x + media.width, crop.x + crop.width) - x;
    const h = Math.min(media.y + media.height, crop.y + crop.height) - y;
    if (w <= 0 || h <= 0) throw new Error('This page has no visible area.');
    const angle = (page.getRotation().angle % 360 + 360) % 360;
    const matrices = {
        0: [1, 0, 0, 1, x, y], 90: [0, 1, -1, 0, x+w, y],
        180: [-1, 0, 0, -1, x+w, y+h], 270: [0, -1, 1, 0, x, y+h]
    };
    const sideways = angle === 90 || angle === 270;
    const unit = page.node.lookupMaybe(PDFLib.PDFName.of('UserUnit'), PDFLib.PDFNumber)?.asNumber() || 1;
    return {width: sideways ? h : w, height: sideways ? w : h, matrix: matrices[angle], unit};
}

function markCentre(frame, width, height, margin, position) {
    const [row, column] = position.split('-');
    return {
        x: column === 'left' ? margin + width/2 : column === 'right' ? frame.width - margin - width/2 : frame.width/2,
        y: row === 'bottom' ? margin + height/2 : row === 'top' ? frame.height - margin - height/2 : frame.height/2
    };
}

async function textStamp(pdf, text) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = '600 100px system-ui, sans-serif';
    ctx.font = font;
    const metrics = ctx.measureText(text);
    const left = Math.max(0, metrics.actualBoundingBoxLeft);
    const width = left + Math.max(metrics.width, metrics.actualBoundingBoxRight) + 8;
    const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent + 8;
    // Cap the bitmap even for long captions. Only the mark is rasterized.
    const scale = Math.min(3, 2400 / width, 1200 / height);
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    ctx.scale(scale, scale);
    ctx.font = font;
    ctx.fillStyle = byId('watermark-color').value;
    ctx.fillText(text, left + 4, metrics.actualBoundingBoxAscent + 4);
    try { return await pdf.embedPng(await (await canvasBlob(canvas)).arrayBuffer()); }
    finally { canvas.width = canvas.height = 0; }
}

async function markSettings(pdf, count) {
    const position = byId('marks-position').value;
    if (currentMode === 'page-numbers') {
        return {position, font: await pdf.embedFont(PDFLib.StandardFonts.Helvetica), start: byId('number-start').valueAsNumber,
            size: byId('number-size').valueAsNumber, margin: byId('number-margin').valueAsNumber,
            total: byId('number-format').value === 'total', count};
    }
    let image;
    if (byId('watermark-kind').value === 'image') {
        const file = byId('watermark-logo').files[0];
        if (!file) throw new Error('Choose a PNG or JPEG logo.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        try {
            if (bytes[0] === 0x89 && bytes[1] === 0x50) image = await pdf.embedPng(bytes);
            else if (bytes[0] === 0xff && bytes[1] === 0xd8) image = await pdf.embedJpg(bytes);
            else throw new Error();
        } catch { throw new Error('Choose a PNG or JPEG logo.'); }
    } else {
        const text = byId('watermark-text').value.trim();
        if (!text) throw new Error('Enter watermark text.');
        image = await textStamp(pdf, text);
    }
    return {position, image, angle: byId('watermark-angle').valueAsNumber, opacity: byId('watermark-opacity').valueAsNumber/100,
        fraction: byId('watermark-width').valueAsNumber/100};
}

function drawMark(page, settings, index) {
    const f = markFrame(page);
    page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...f.matrix));
    if (settings.font) {
        const number = settings.start + index;
        const label = settings.total ? number + ' / ' + (settings.start + settings.count - 1) : String(number);
        const margin = Math.min(settings.margin/f.unit, f.width/4, f.height/4);
        const font = settings.font;
        const size = Math.min(settings.size/f.unit, (f.width-2*margin)/font.widthOfTextAtSize(label, 1), (f.height-2*margin));
        const width = font.widthOfTextAtSize(label, size);
        const height = font.heightAtSize(size, {descender: false});
        const centre = markCentre(f, width, height, margin, settings.position);
        page.drawText(label, {font, size, x: centre.x - width/2, y: centre.y - height/2});
    } else {
        const {image, angle, opacity} = settings;
        const rad = angle * Math.PI / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const bw = Math.abs(c)*image.width + Math.abs(s)*image.height;
        const bh = Math.abs(s)*image.width + Math.abs(c)*image.height;
        const margin = Math.min(16/f.unit, f.width*.025, f.height*.025);
        const scale = Math.min(f.width*settings.fraction/image.width, (f.width-2*margin)/bw, (f.height-2*margin)/bh);
        const centre = markCentre(f, bw*scale, bh*scale, margin, settings.position);
        const w = image.width*scale, h = image.height*scale;
        page.drawImage(image, {x: centre.x - (w*c-h*s)/2, y: centre.y - (w*s+h*c)/2,
            width: w, height: h, opacity, rotate: PDFLib.degrees(angle)});
    }
    page.pushOperators(PDFLib.popGraphicsState());
}

async function applyMarks(preview) {
    const {file, count} = markSource;
    const range = byId('marks-range').value.trim();
    const pages = range ? parsePageRange(range, count).sort((a,b) => a-b) : Array.from({length: count}, (_, i) => i);
    const doc = preview ? await PDFLib.PDFDocument.create() : await readEditablePdf(file);
    const settings = await markSettings(doc, pages.length);
    if (preview) {
        const [copy] = await doc.copyPages(await readEditablePdf(file), [pages[0]]);
        drawMark(doc.addPage(copy), settings, 0);
        const display = await openPdf({data: await doc.save()});
        const page = await display.getPage(1);
        const viewport = page.getViewport({scale: 1});
        const scaled = page.getViewport({scale: Math.min(2, 900/Math.max(viewport.width, viewport.height))});
        const canvas = byId('marks-canvas');
        canvas.width = Math.ceil(scaled.width);
        canvas.height = Math.ceil(scaled.height);
        await page.render({canvasContext: canvas.getContext('2d'), viewport: scaled}).promise;
        uiText(byId('marks-preview-label'), 'Preview · Page {page} of {total}', {page: pages[0]+1, total: count});
        byId('marks-preview').classList.remove('hidden');
    } else {
        showProgress('Applying changes…');
        pages.forEach((page, index) => drawMark(doc.getPage(page), settings, index));
        const suffix = currentMode === 'page-numbers' ? '-numbered.pdf' : '-watermarked.pdf';
        showSingleDownload(new Blob([await doc.save()], {type: 'application/pdf'}), fileStem(file) + suffix);
        uiText(byId('result-meta'), 'Updated pages: {changed} of {total}', {changed: pages.length, total: count});
        clearMarks();
    }
}

function runMarks(preview) {
    if (!markSource || !byId('marks-staging').reportValidity()) return;
    return runConversion(() => applyMarks(preview), () => { els.processing.classList.add('hidden'); hideMarkPreview(); });
}
byId('watermark-kind').onchange = toggleWatermarkKind;
byId('marks-staging').oninput = hideMarkPreview;
byId('marks-staging').onchange = hideMarkPreview;
byId('marks-show-preview').onclick = () => runMarks(true);
byId('marks-staging').onsubmit = event => { event.preventDefault(); runMarks(false); };
