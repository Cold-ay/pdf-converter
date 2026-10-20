# Universal Doc Converter

A static browser application for converting documents locally. Document contents are not uploaded. Internet access is needed to load the CDN libraries.

Open `index.html` in a modern browser, select a mode, upload files, and download the result.

| Mode | Behavior |
|------|----------|
| PDF to Image | Render every page as PNG, JPEG, or TIFF; prompt for a password if required. |
| Image to PDF | Accept PNG, JPEG, and WebP. A4 fits the whole image without cropping; Fit Image creates pages matching the image aspect ratio at 96 DPI. |
| Word to PDF | Render DOCX styles, tables, margins, page sizes, headers/footers, and supported page breaks using docx-preview, then capture each page separately. |
| Merge PDFs | Copy pages with pdf-lib in selection order without rasterizing. Unlock encrypted inputs first. |
| Unlock PDF | Decode using PDF.js and rebuild unprotected image-based pages. A password is requested when required. |
| Encrypt PDF | Rebuild image-based pages using jsPDF's legacy password protection. |

## Word layout

The previous Mammoth pipeline intentionally extracted semantic content rather than Word formatting. It also imposed Arial, new spacing, and A4 page slices. The replacement uses `docx-preview` in an isolated frame so application CSS does not reset document formatting, waits for fonts/images, and captures each rendered page at 2x resolution.

This is **not a Microsoft Word layout engine**. Installed/embedded fonts affect results. Complex shapes, fields, automatic pagination, and other unsupported Word features may differ. Explicit page breaks and saved Word page-break markers are used. If a rendered page exceeds its declared height, conversion reports the unsupported pagination rather than silently changing paper size or clipping content. For exact reproduction, export to PDF in Word or LibreOffice.

Word output is image-based: text is not searchable/selectable and links/forms are not interactive.

## PDF protection

Unlocking always decodes pages through PDF.js. `pdf-lib`'s `ignoreEncryption` option does **not** decrypt content and must not be used to claim a lossless unlock.

Encrypt/unlock preserve the original physical page dimensions, including mixed portrait/landscape documents. Both rasterize pages at 2x resolution; text, links, annotations, and form behavior are not preserved as interactive objects.

The bundled jsPDF encryption uses **legacy 40-bit RC4**, unsuitable for protecting sensitive documents. Password entry supports 4–32 printable ASCII characters and preserves spaces. An independent random owner password is generated. Strong modern encryption requires a different PDF engine.

## Regression tests

Requires Node.js and network access for the application's CDN scripts:

```sh
npm install
npx playwright install chromium
npm test
```

Alternatively set `CHROME_PATH` to an installed Chrome executable. Tests generate fixtures locally and exercise the real browser libraries, not mocked converters. They cover tall-image cropping, image-sized output, password round trips, owner-only encryption, mixed page dimensions, DOCX styles/tables/page breaks, merge, TIFF export, malformed DOCX cleanup, literal filenames, and busy-state guarding. A Word-page preview is saved under `test-results/`.

## Libraries

PDF.js, UTIF.js, jsPDF, pdf-lib, JSZip, docx-preview, html2canvas, Tailwind CSS, and Lucide are loaded from CDNs. Conversion libraries are version-pinned in the HTML. The app remains a static site with no build step; `package.json` supplies development test dependencies only.
