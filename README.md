# Universal Doc Converter

A static browser application for converting documents locally. Document contents are not uploaded. Internet access is needed to load the CDN libraries.

Open the [hosted app](https://pdf-converter-opal.vercel.app/) in a modern browser, select a mode, upload files, and download the result.

| Mode | Behavior |
|------|----------|
| PDF to Image | Render every page as PNG, JPEG, or TIFF; prompt for a password if required. |
| Image to PDF | Accept PNG, JPEG, and WebP. A4 fits the whole image without cropping; Fit Image creates pages matching the image aspect ratio at 96 DPI. |
| Word to PDF | Export locally using LibreOffice Writer with automatic pagination and searchable text. Quick preview produces an image PDF. |
| Merge PDFs | Copy pages with pdf-lib in selection order without rasterizing. Unlock encrypted inputs first. |
| Unlock PDF | Decode using PDF.js and rebuild unprotected image-based pages. A password is requested when required. |
| Encrypt PDF | Rebuild image-based pages using jsPDF's legacy password protection. |

## Word layout

Office layout loads a pinned LibreOffice WebAssembly worker on the first conversion (about 77 MB compressed). The document and any extra font files stay in the browser. Select the original TTF, OTF or TTC fonts, including bold and italic variants where relevant, if the document uses fonts outside the bundled set. Font availability, Word-specific fields, and differences between the two layout engines can affect output. For a required exact match, use Word’s PDF export with the original fonts.

The Vercel site serves the isolation headers the worker needs. The Word tab on the project's GitHub Pages site opens the Vercel converter before file selection. Opening the HTML directly supports Quick preview and provides a link to the hosted office converter.

Desktop Chrome passed the four-page reference test. Playwright WebKit 26 hit a memory error while opening the same DOCX. If that happens, retry in desktop Chrome or save as PDF in Microsoft Word.

## PDF protection

Unlocking always decodes pages through PDF.js. `pdf-lib`'s `ignoreEncryption` option does **not** decrypt content and must not be used to claim a lossless unlock.

Encrypt/unlock preserve the original physical page dimensions, including mixed portrait/landscape documents. Both rasterize pages at 2x resolution; text, links, annotations, and form behavior are not preserved as interactive objects.

The bundled jsPDF encryption uses **legacy 40-bit RC4**, unsuitable for protecting sensitive documents. Password entry supports 4–32 printable ASCII characters and preserves spaces. An independent random owner password is generated. Strong modern encryption requires a different PDF engine.

## Regression tests

Requires Node.js and network access for the application's CDN scripts:

```sh
npm ci
npx playwright install chromium
npm run build
npm test
```

Alternatively set `CHROME_PATH` to an installed Chrome executable. Tests generate fixtures locally and exercise the real browser libraries, not mocked converters. They cover tall-image cropping, image-sized output, password round trips, owner-only encryption, mixed page dimensions, DOCX styles/tables/page breaks, merge, TIFF export, malformed DOCX cleanup, literal filenames, and busy-state guarding. A Word-page preview is saved under `test-results/`.

## Libraries

PDF.js, UTIF.js, jsPDF, pdf-lib, JSZip, docx-preview, html2canvas, and Lucide are loaded from CDNs. Conversion libraries are version-pinned in the HTML. The build packages the pinned [LibreOffice converter](https://github.com/matbeedotcom/libreoffice-document-converter) and its bundled fonts as static assets. Tailwind CSS is precompiled in `styles/app.css`. Run `npm run css` when changing utility classes.

The office regression uploads `tests/fixtures/layout.docx` and downloads the resulting PDF. The fixture includes 64 flowing paragraphs, a table, an image, repeating headers/footers and a landscape section. `tests/fixtures/layout-word.pdf` is its Microsoft Word for Mac PDF export. To compare another pair, install `pdfplumber`, `pypdfium2`, and Pillow, then run:

```sh
python3 tests/compare-layout.py tests/fixtures/layout-word.pdf test-results/office.pdf
```

This reports exact page text and rendered pixel equality at 144 DPI, plus position differences for words when the text sequence matches. PDF metadata and interactive features are outside this comparison.
