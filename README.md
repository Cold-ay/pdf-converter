# Universal Converter · PDF tools

Scan paper documents with your phone, turn scans into searchable PDFs with OCR, or add page numbers and watermarks to an existing PDF. The toolbox also converts Word, Excel and HEIC files, merges and splits PDFs, and compares page layouts. Files are processed on your device.

用手機掃描文件並辨識繁中或英文文字，或替 PDF 加上頁碼和浮水印。桌面及手機都支援繁中／English 切換，檔案在裝置上處理。

[Open on GitHub Pages · 開啟工具箱](https://cold-ay.github.io/pdf-converter/) · [Full workspace on Vercel · 完整版](https://pdf-converter-opal.vercel.app/)

On a phone, tap **Scan document**, then **Take photo** or **Choose photos**. To try the tools with a sample document, open **Split PDF**, **Page numbers** or **Watermark** and select **Try a sample PDF**.

Choose **繁中** or **English** in the header on desktop or mobile. The first visit follows the browser's preferred supported language. The site remembers a manual choice on the device. Switching updates the interface in place, including progress messages and results. Files, document text and the OCR language selection are preserved.

The production site processes document contents in the browser and serves its libraries from the same origin. The Office engine, HEIC decoder, and OCR language data load when needed.

| Tool | What it produces |
| --- | --- |
| [Document scanner](https://pdf-converter-opal.vercel.app/#scan-pdf) | Capture a page with a mobile camera or import photos. Crop with touch handles or sliders, rotate, adjust contrast and reorder pages. Save a multipage PDF at A4, US Letter or photo size, with an optional OCR step. |
| [Page numbers](https://pdf-converter-opal.vercel.app/#page-numbers) | Add selectable page numbers to a page range. Set the starting number, format, position, font size and margin. Preview the first affected page before saving. |
| [Watermark](https://pdf-converter-opal.vercel.app/#watermark) | Apply a text watermark (including Traditional Chinese) or a PNG/JPEG logo. Choose the page range, position, size, angle and opacity. The original page content stays selectable where it was selectable in the source. |
| [PDF to Image](https://pdf-converter-opal.vercel.app/#pdf-to-img) | A PNG, JPEG or TIFF for each page, at the selected resolution. |
| [Image to PDF](https://pdf-converter-opal.vercel.app/#img-to-pdf) | One PDF from PNG, JPEG or WebP images. Choose A4 or match each image's dimensions. |
| [Word to PDF](https://pdf-converter-opal.vercel.app/#word-to-pdf) | A searchable PDF from DOCX using LibreOffice Writer, or an image PDF using Quick preview. |
| [Excel to PDF](https://pdf-converter-opal.vercel.app/#excel-to-pdf) | Export one or all visible XLSX worksheets using LibreOffice Calc. Keep the saved print settings or choose orientation and one-page-wide scaling. Unselected sheets stay available to formulas. |
| [HEIC converter](https://pdf-converter-opal.vercel.app/#heic) | A JPEG from one HEIC/HEIF photo, a ZIP of JPEGs from several, or one PDF. The file list supports reordering. |
| [Split PDF](https://pdf-converter-opal.vercel.app/#split-pdf) | Extract original pages into one PDF. For example, `4, 1–2` exports page four first, followed by pages one and two. |
| [Merge PDFs](https://pdf-converter-opal.vercel.app/#merge-pdf) | Combine unencrypted PDFs in list order, preserving original page sizes and text. |
| [Compare layouts](https://pdf-converter-opal.vercel.app/#compare-pdf) | Choose a converted PDF and a reference. Inspect page count, dimensions, reading-order text and rendered differences, then view individual pages, highlighted changes or an adjustable overlay. |
| [PDF to Text](https://pdf-converter-opal.vercel.app/#pdf-to-text) | Copy or download UTF-8 text with page boundaries. Pages without selectable text are listed for OCR. |
| [Searchable PDF](https://pdf-converter-opal.vercel.app/#ocr) | Add an invisible text layer to scans using printed English or Traditional Chinese and English. Accepts PDF, PNG, JPEG and WebP. PDF pages with existing text pass through. |
| [Unlock PDF](https://pdf-converter-opal.vercel.app/#unlock-pdf) | An unprotected, image-based copy after opening the PDF with its password where required. |
| [Encrypt PDF](https://pdf-converter-opal.vercel.app/#encrypt-pdf) | A password-protected, image-based copy using jsPDF's legacy 40-bit encryption. |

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

The build uses [LibreOffice WASM](https://github.com/matbeedotcom/libreoffice-document-converter), [heic-to](https://github.com/hoppergee/heic-to), [Tesseract.js](https://github.com/naptha/tesseract.js), PDF.js, pdf-lib, jsPDF, docx-preview, JSZip, UTIF, html2canvas and Lucide. Dependency versions are locked. Distributed browser-library notices are included in the built vendor directory.
