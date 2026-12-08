// LibreOffice's worker runs in its own realm, with a fresh filesystem for each document.
async function exportWithWriter(file, fontFiles, report) {
    const base = new URL('office/2.7.2/', document.baseURI);
    const asset = name => new URL(name, base).href;
    const inputData = new Uint8Array(await file.arrayBuffer());
    const fonts = await Promise.all(Array.from(fontFiles, async (font, index) => ({
        filename: index + '-' + font.name.replace(/[^\w.-]/g, '_'),
        data: new Uint8Array(await font.arrayBuffer())
    })));
    const worker = new Worker(asset('writer.js'));
    try {
        return await new Promise((resolve, reject) => {
            let timer;
            function fail(message) {
                clearTimeout(timer);
                reject(new Error(message));
            }
            function startTimer(message) {
                clearTimeout(timer);
                timer = setTimeout(() => fail(message), 180000);
            }
            startTimer('The office engine took too long to load. Check your connection and try again.');
            worker.onerror = () => fail('The office engine stopped. Try again or use Word’s PDF export.');
            worker.onmessageerror = () => fail('Could not read the response from the office engine.');
            worker.onmessage = ({ data }) => {
                switch (data.type) {
                    case 'loaded':
                        worker.postMessage({
                            type: 'init', id: 1, fonts,
                            sofficeJs: asset('soffice.js'), sofficeWorkerJs: asset('soffice.worker.js'),
                            sofficeWasm: asset('soffice.wasm.gz'), sofficeData: asset('soffice.data.gz')
                        });
                        break;
                    case 'ready':
                        report('Laying out the document and exporting the PDF…');
                        startTimer('Conversion timed out. Try Word’s PDF export for this document.');
                        worker.postMessage({ type: 'convert', id: 2, inputExt: 'docx', inputData, outputFormat: 'pdf' }, [inputData.buffer]);
                        break;
                    case 'result':
                        clearTimeout(timer);
                        resolve(new Blob([data.data], { type: 'application/pdf' }));
                        break;
                    case 'error':
                        fail(data.error || 'Word document conversion failed.');
                        break;
                }
            };
        });
    } finally {
        worker.terminate();
    }
}
