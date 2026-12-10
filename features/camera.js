const scanPages = [];
let scanIndex = 0;
let scanPreviewImage = null;
let scanViewRevision = 0;
const wholePhoto = () => ({ left: 0, top: 0, right: 1, bottom: 1 });

function clearScan() {
    scanViewRevision++;
    scanPreviewImage = null;
    for (const page of scanPages) URL.revokeObjectURL(page.url);
    scanPages.length = 0;
    scanIndex = 0;
    byId('scan-staging').classList.add('hidden');
    byId('scan-ocr-action').classList.add('hidden');
    byId('scan-ocr-action').onclick = null;
    byId('scan-crop-controls').open = false;
    byId('scan-size').value = 'a4';
    byId('scan-active').replaceChildren();
    byId('scan-preview').width = byId('scan-preview').height = 1;
}

async function decodedPhoto(url) {
    const img = new Image();
    img.src = url;
    try { await img.decode(); }
    catch { throw new Error('Could not read this image.'); }
    return img;
}

function canvasBlob(canvas, type = 'image/png', quality) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not read this image.')), type, quality));
}

async function prepareScanPhoto(file) {
    let url = URL.createObjectURL(file);
    const canvas = document.createElement('canvas');
    try {
        let img;
        try { img = await decodedPhoto(url); }
        catch (error) {
            if (!/\.hei[cf]$/i.test(file.name) && !/image\/hei[cf]/i.test(file.type)) throw error;
            await loadToolScript(engineAsset('heic/heic-to.js', 'heic-to@1.6.7/dist/iife/heic-to.js'));
            URL.revokeObjectURL(url);
            url = URL.createObjectURL(await HeicTo({blob: file, type: 'image/jpeg', quality: .95}));
            img = await decodedPhoto(url);
        }
        const scale = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return {name: file.name, url: URL.createObjectURL(await canvasBlob(canvas, 'image/jpeg', .94)), turns: 0, filter: 'color', crop: wholePhoto()};
    } finally { URL.revokeObjectURL(url); canvas.width = canvas.height = 0; }
}

function paintScan(canvas, image, page, maxEdge, cropped) {
    const sideways = page.turns % 2 !== 0;
    const width = sideways ? image.naturalHeight : image.naturalWidth;
    const height = sideways ? image.naturalWidth : image.naturalHeight;
    const box = cropped ? page.crop : wholePhoto();
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    canvas.width = Math.max(1, Math.round((box.right - box.left) * width * scale));
    canvas.height = Math.max(1, Math.round((box.bottom - box.top) * height * scale));
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.scale(scale, scale);
    ctx.translate(width * (.5 - box.left), height * (.5 - box.top));
    ctx.rotate(page.turns * Math.PI / 2);
    ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
    if (page.filter !== 'color') {
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = frame.data;
        for (let i = 0; i < data.length; i += 4) {
            const gray = .299 * data[i] + .587 * data[i+1] + .114 * data[i+2];
            data[i] = data[i+1] = data[i+2] = page.filter === 'gray' ? gray : (gray - 140) * 1.75 + 160;
        }
        ctx.putImageData(frame, 0, 0);
    }
}

function drawScanCrop() {
    const { crop } = scanPages[scanIndex];
    Object.assign(byId('scan-crop-box').style, {
        left: crop.left * 100 + '%', top: crop.top * 100 + '%',
        width: (crop.right - crop.left) * 100 + '%', height: (crop.bottom - crop.top) * 100 + '%'
    });
    document.querySelector('.scan-mask span').style.cssText = byId('scan-crop-box').style.cssText;
    for (const input of document.querySelectorAll('[data-edge]')) input.value = Math.round(crop[input.dataset.edge] * 100);
}

function refreshScanCanvas() {
    if (!scanPreviewImage) return;
    const canvas = byId('scan-preview');
    paintScan(canvas, scanPreviewImage, scanPages[scanIndex], 900, false);
    canvas.parentElement.style.width = 'min(100%, ' + 390 * canvas.width / canvas.height + 'px)';
    canvas.parentElement.style.visibility = 'visible';
    drawScanCrop();
}

async function displayScanPage() {
    const page = scanPages[scanIndex];
    const revision = ++scanViewRevision;
    scanPreviewImage = null;
    byId('scan-preview').parentElement.style.visibility = 'hidden';
    const options = scanPages.map((entry, index) => {
        const option = document.createElement('option');
        option.value = index;
        uiText(option, '{number} · {file}', {number: index + 1, file: entry.name});
        return option;
    });
    byId('scan-active').replaceChildren(...options);
    byId('scan-active').value = scanIndex;
    uiText(byId('scan-counter'), 'Page {page} of {total}', {page: scanIndex + 1, total: scanPages.length});
    byId('scan-prev').disabled = byId('scan-earlier').disabled = scanIndex === 0;
    byId('scan-next').disabled = byId('scan-later').disabled = scanIndex === scanPages.length - 1;
    byId('scan-filter').value = page.filter;
    try {
        const image = await decodedPhoto(page.url);
        if (revision !== scanViewRevision) return;
        scanPreviewImage = image;
        refreshScanCanvas();
    } catch (error) { if (revision === scanViewRevision) showError(error.message); }
}

function returnToScan() {
    els.processing.classList.add('hidden');
    els.dropZone.classList.toggle('hidden', scanPages.length > 0);
    byId('scan-staging').classList.toggle('hidden', !scanPages.length);
}

async function addScanPhotos(files) {
    if (!files.length || busy) return;
    await runConversion(async () => {
        showProgress('Preparing photos…');
        byId('scan-staging').classList.add('hidden');
        const prepared = [];
        try {
            for (const file of files) prepared.push(await prepareScanPhoto(file));
        } catch (error) {
            for (const page of prepared) URL.revokeObjectURL(page.url);
            throw error;
        }
        scanIndex = scanPages.length;
        scanPages.push(...prepared);
        await displayScanPage();
        returnToScan();
    }, returnToScan);
}

function moveScan(step, reorder) {
    const next = scanIndex + step;
    if (next < 0 || next >= scanPages.length) return;
    if (reorder) [scanPages[scanIndex], scanPages[next]] = [scanPages[next], scanPages[scanIndex]];
    scanIndex = next;
    displayScanPage();
}

function setScanEdge(edge, value) {
    const box = scanPages[scanIndex].crop;
    const lower = edge === 'right' ? box.left + .12 : edge === 'bottom' ? box.top + .12 : 0;
    const upper = edge === 'left' ? box.right - .12 : edge === 'top' ? box.bottom - .12 : 1;
    box[edge] = Math.max(lower, Math.min(upper, value));
}

async function saveScan() {
    byId('scan-staging').classList.add('hidden');
    showProgress('Creating scanned PDF…');
    const pdf = await PDFLib.PDFDocument.create();
    const canvas = document.createElement('canvas');
    try {
        for (const [index, scan] of scanPages.entries()) {
            uiText(els.status, 'Preparing page {page} of {total}…', {page: index + 1, total: scanPages.length});
            paintScan(canvas, await decodedPhoto(scan.url), scan, 2200, true);
            const jpg = await canvasBlob(canvas, 'image/jpeg', .92);
            const image = await pdf.embedJpg(await jpg.arrayBuffer());
            const size = byId('scan-size').value;
            let [width, height] = size === 'letter' ? PDFLib.PageSizes.Letter : PDFLib.PageSizes.A4;
            if (size === 'fit') { width = image.width * .75; height = image.height * .75; }
            else if (image.width > image.height) [width, height] = [height, width];
            const scale = Math.min(width / image.width, height / image.height);
            const w = image.width * scale, h = image.height * scale;
            pdf.addPage([width, height]).drawImage(image, {x: (width-w)/2, y: (height-h)/2, width: w, height: h});
        }
        const count = scanPages.length;
        const blob = new Blob([await pdf.save()], {type: 'application/pdf'});
        clearScan();
        showSingleDownload(blob, 'scan.pdf');
        uiText(byId('result-meta'), 'Scanned pages: {count}', {count});
        byId('scan-ocr-action').classList.remove('hidden');
        byId('scan-ocr-action').onclick = () => {
            if (busy) return;
            switchMode('ocr');
            handleFiles({target: {files: [new File([blob], 'scan.pdf', {type: 'application/pdf'})]}});
        };
    } finally { canvas.width = canvas.height = 0; }
}

byId('scan-capture').onclick = byId('scan-more-camera').onclick = () => byId('scan-camera-input').click();
byId('scan-camera-input').onchange = event => {
    const files = Array.from(event.target.files);
    event.target.value = '';
    addScanPhotos(files);
};
byId('scan-more-files').onclick = () => byId('file-input').click();
byId('scan-active').onchange = event => { scanIndex = Number(event.target.value); displayScanPage(); };
byId('scan-prev').onclick = () => moveScan(-1, false);
byId('scan-next').onclick = () => moveScan(1, false);
byId('scan-earlier').onclick = () => moveScan(-1, true);
byId('scan-later').onclick = () => moveScan(1, true);
byId('scan-remove').onclick = () => {
    URL.revokeObjectURL(scanPages.splice(scanIndex, 1)[0].url);
    if (!scanPages.length) return resetUI();
    scanIndex = Math.min(scanIndex, scanPages.length - 1);
    displayScanPage();
};
byId('scan-rotate').onclick = () => {
    const page = scanPages[scanIndex];
    const c = page.crop;
    page.turns = (page.turns + 1) % 4;
    page.crop = {left: 1-c.bottom, top: c.left, right: 1-c.top, bottom: c.right};
    refreshScanCanvas();
};
byId('scan-filter').onchange = event => { scanPages[scanIndex].filter = event.target.value; refreshScanCanvas(); };
byId('scan-uncrop').onclick = () => { scanPages[scanIndex].crop = wholePhoto(); drawScanCrop(); };
for (const input of document.querySelectorAll('[data-edge]')) {
    input.oninput = () => { setScanEdge(input.dataset.edge, Number(input.value)/100); drawScanCrop(); };
}
for (const horizontal of ['left', 'right']) {
    for (const vertical of ['top', 'bottom']) {
        const handle = document.createElement('span');
        handle.className = 'crop-grip ' + horizontal + ' ' + vertical;
        handle.onpointerdown = e => { e.preventDefault(); handle.setPointerCapture(e.pointerId); };
        handle.onpointermove = e => {
            if (!handle.hasPointerCapture(e.pointerId)) return;
            const frame = byId('scan-preview').getBoundingClientRect();
            setScanEdge(horizontal, (e.clientX - frame.left) / frame.width);
            setScanEdge(vertical, (e.clientY - frame.top) / frame.height);
            drawScanCrop();
        };
        byId('scan-crop-box').append(handle);
    }
}
byId('scan-save').onclick = () => runConversion(saveScan, returnToScan);
