# FileBench

FileBench converts documents and images on your device. Turn Word and Excel files into PDFs, HEIC photos into JPEGs, and paper scans into searchable PDFs. You can also merge, split, number, watermark and compare PDF pages.

FileBench 可將 Word、Excel 轉為 PDF，將 HEIC 相片轉為 JPEG，也能掃描文件、辨識繁中或英文文字，以及替 PDF 加上頁碼和浮水印。桌面及手機都支援繁中／English 切換，檔案在裝置上處理。

[Open on GitHub Pages · 開啟工具箱](https://cold-ay.github.io/FileBench/) · [Full workspace on Vercel · 完整版](https://filebench-tools.vercel.app/)

On a phone, tap **Scan document**, then **Take photo** or **Choose photos**. To try the tools with a sample document, open **Split PDF**, **Page numbers** or **Watermark** and select **Try a sample PDF**.

Choose **繁中** or **English** in the header on desktop or mobile. The first visit follows the browser's preferred supported language. The site remembers a manual choice on the device. Switching updates the interface in place, including progress messages and results. Files, document text and the OCR language selection are preserved.

## Run on your device

With a current Node.js LTS installation, prepare the app once while online:

~~~sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
~~~

You can now disconnect Wi-Fi, Ethernet and any other external network. Run `npm start` and open **http://127.0.0.1:4173/** in the same device's browser. Word, Excel, OCR, HEIC and the other tools load from the built files on that device. Stop the server with Ctrl+C. If that port is busy, set `PORT` to a free local port. After setup, starting and using the app requires only Node and the built files.

The local server listens only on IPv4 loopback. It serves static files with GET and HEAD. It has no upload endpoint or request log. Documents, filenames and passwords are handled by the browser. FileBench stores the language preference locally. OCR can cache its language models. Downloads and text you explicitly copy can persist on your device or sync through your OS settings.

The hosted sites fetch application files from their own origins. Their hosts can see ordinary connection details such as IP addresses, timing and which assets are fetched. GitHub Pages opens the Vercel workspace for Office conversion before you select a document. For sensitive files, use the local address while disconnected and a browser profile without extensions. Browser cloud features, download sync and software on your device operate outside FileBench.

本機模式：首次連線安裝依賴並建置後，可中斷外部網絡，執行 `npm start`，在同一部裝置開啟 **http://127.0.0.1:4173/**。Word、Excel、HEIC 及 OCR 所需的檔案都已包含在本機建置中。

| Tool | What it produces |
| --- | --- |
| [Document scanner](https://cold-ay.github.io/FileBench/#scan-pdf) | Capture a page with a mobile camera or import photos. Crop with touch handles or sliders, rotate, adjust contrast and reorder pages. Save a multipage PDF at A4, US Letter or photo size, with an optional OCR step. |
| [Page numbers](https://cold-ay.github.io/FileBench/#page-numbers) | Add selectable page numbers to a page range. Set the starting number, format, position, font size and margin. Preview the first affected page before saving. |
| [Watermark](https://cold-ay.github.io/FileBench/#watermark) | Apply a text watermark (including Traditional Chinese) or a PNG/JPEG logo. Choose the page range, position, size, angle and opacity. The original page content stays selectable where it was selectable in the source. |
| [PDF to Image](https://cold-ay.github.io/FileBench/#pdf-to-img) | A PNG, JPEG or TIFF for each page, at the selected resolution. |
| [Image to PDF](https://cold-ay.github.io/FileBench/#img-to-pdf) | One PDF from PNG, JPEG or WebP images. Choose A4 or match each image's dimensions. |
| [Word to PDF](https://filebench-tools.vercel.app/#word-to-pdf) | A searchable PDF from DOCX using LibreOffice Writer, or an image PDF using Quick preview. |
| [Excel to PDF](https://filebench-tools.vercel.app/#excel-to-pdf) | Export one or all visible XLSX worksheets using LibreOffice Calc. Keep the saved print settings or choose orientation and one-page-wide scaling. Unselected sheets stay available to formulas. |
| [HEIC converter](https://cold-ay.github.io/FileBench/#heic) | A JPEG from one HEIC/HEIF photo, a ZIP of JPEGs from several, or one PDF. The file list supports reordering. |
| [Split PDF](https://cold-ay.github.io/FileBench/#split-pdf) | Extract original pages into one PDF. For example, `4, 1–2` exports page four first, followed by pages one and two. |
| [Merge PDFs](https://cold-ay.github.io/FileBench/#merge-pdf) | Combine unencrypted PDFs in list order, preserving original page sizes and text. |
| [Compare layouts](https://cold-ay.github.io/FileBench/#compare-pdf) | Choose a converted PDF and a reference. Inspect page count, dimensions, reading-order text and rendered differences, then view individual pages, highlighted changes or an adjustable overlay. |
| [PDF to Text](https://cold-ay.github.io/FileBench/#pdf-to-text) | Copy or download UTF-8 text with page boundaries. Pages without selectable text are listed for OCR. |
| [Searchable PDF](https://cold-ay.github.io/FileBench/#ocr) | Add an invisible text layer to scans using printed English or Traditional Chinese and English. Accepts PDF, PNG, JPEG and WebP. PDF pages with existing text pass through. |
| [Unlock PDF](https://cold-ay.github.io/FileBench/#unlock-pdf) | An unprotected, image-based copy after opening the PDF with its password where required. |
| [Encrypt PDF](https://cold-ay.github.io/FileBench/#encrypt-pdf) | A password-protected, image-based copy using jsPDF's legacy 40-bit encryption. |

## Checking an Office export

For the closest Word rendering, select **Office layout** and add original TTF, TTC or OTF fonts where needed, including bold and italic files. Both Office tools use a local WebAssembly engine (about 77 MB compressed on first conversion). For an exact Microsoft Word rendering, save the PDF in Word using the original fonts.

After conversion, select **Compare with Word export** and choose a reference PDF saved by Word. The converted file remains downloadable after comparison. Each pair of pages renders at a shared physical scale, up to 1.5 pixels per PDF point and 1,400 pixels on the longest edge. The tool reports visual and text differences separately. Metadata, links and form behavior require separate checks.

Desktop Chrome passed the Office reference tests. An older WebKit 26 test browser hit a memory error opening the reference DOCX. If that happens, retry in desktop Chrome or export from the original Office application. Vercel serves the isolation headers required for the Office worker. The GitHub Pages Office tools link to the Vercel version before file selection.

## PDF protection

Unlocking decodes encrypted content with PDF.js. Both protection tools rasterize pages at 2× resolution, retain each page's physical dimensions, and flatten text, links, annotations and forms. The legacy 40-bit encryption is unsuitable for sensitive documents. Passwords support 4–32 printable ASCII characters, including spaces. Each encrypted PDF gets a separate random owner password.

## Build and verify

~~~sh
npm ci
npx playwright install chromium
npm run build
npm test
~~~

Alternatively, point `CHROME_PATH` at an installed Chrome executable. The tests serve the compiled site locally with its isolation and compression headers. Set `TEST_URL` to run the same suite against a deployment. Run `npm run css` after changing Tailwind utility classes.

The suite exercises real downloads, ordered page extraction, HEIC batches, text extraction, bilingual OCR, worksheet selection and print layout, mobile navigation, password handling, and Word export followed by a reference comparison. The four-page reference in `tests/fixtures/layout-word.pdf` was exported from Microsoft Word for Mac. For a separate 144-DPI comparison, install pdfplumber, pypdfium2, and Pillow, then run the following command.

~~~sh
python3 tests/compare-layout.py tests/fixtures/layout-word.pdf test-results/office.pdf
~~~

Run `npm run test:privacy` after building to exercise the conversion suites against the loopback server behind a denying HTTP(S) proxy. The test checks browser requests and local static reads. Browser background attempts are reported separately. Run `npm audit` to check the current lockfile for known advisories.

GitHub Pages publishes directly from this branch. After upgrading a browser dependency, run `npm run vendor:pages` and commit the refreshed `vendor/` directory alongside the lockfile. The Vercel and offline builds copy their own assets from the locked packages.

The build uses [LibreOffice WASM](https://github.com/matbeedotcom/libreoffice-document-converter), [heic-to](https://github.com/hoppergee/heic-to), [Tesseract.js](https://github.com/naptha/tesseract.js), PDF.js, pdf-lib, jsPDF, docx-preview, JSZip, UTIF, html2canvas and Lucide. Dependency versions are locked. Distributed browser-library notices are included in the built vendor directory.
