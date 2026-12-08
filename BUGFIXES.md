# Conversion bug fixes

## Findings and changes

1. **Word formatting lost:** Mammoth discards most visual formatting, followed by an Arial/spacing override. Replaced it with docx-preview, isolated document CSS, original page dimensions, font/image readiness, and one canvas per rendered page. This also removes the previous exact-page-boundary blank-page bug. This original fix now applies only to Quick preview. Office layout uses LibreOffice and supports automatic pagination.
2. **A4 images cropped:** Width-only scaling pushed tall images below the page. Now both dimensions constrain scaling. “Fit Image” now actually creates image-sized pages rather than another A4 variant.
3. **Corrupt owner-only PDF unlock:** `ignoreEncryption: true` bypasses pdf-lib's check without decrypting streams. All unlocks now decode through PDF.js before rebuilding pages.
4. **PDF paper size changes:** 2x rendering dimensions were passed to jsPDF as physical pixels. Output now uses unscaled PDF points; render resolution remains independent.
5. **Password alteration and unsupported characters:** Removed trimming, preserved spaces, validated jsPDF's password limits, and generated a distinct random owner password. Disclosed legacy encryption strength.
6. **Mode-switch races:** A conversion lock prevents concurrent jobs and mode changes while a conversion/password prompt is active. Controls are restored in `finally`.
7. **Filename HTML injection:** Merge filenames now use `textContent`, not HTML interpolation.
8. **Unsupported TIFF input:** The application advertised TIFF input but did not decode it. Input now explicitly accepts PNG/JPEG/WebP; TIFF output remains available.
9. **Uppercase extensions and repeat selections:** Validation is case-insensitive; the file input resets after selection. Initial PDF accept settings are applied on startup.
10. **Cleanup and errors:** PDF workers/loading tasks and TIFF blob URLs are released; Word frames are removed even on failure; file-read failures reject rather than hang; cancelling the save picker does not raise an error alert. Disabled PDF.js eval support as a defense for the pinned legacy reader.

## Validation and limits

`tests/regression.cjs` runs the actual application in headless Chromium using generated fixtures. It checks PDF dimensions and counts, samples rendered pixels to detect image cropping, and inspects the Word renderer's styles/table/page split. A page image is generated for visual inspection.

No original failing Word file was supplied. The generated fixture verifies supported formatting, not exact fidelity for every Word feature. Office layout supports automatic pagination. See the Word reference comparison in the README for limits. PDF encryption remains legacy 40-bit RC4, now visibly disclosed. Rebuilding PDFs as images loses searchable text and interactive features.

Upstream references:
- https://github.com/mwilliamson/mammoth.js (semantic HTML rather than visual fidelity)
- https://github.com/VolodymyrBaydalka/docxjs (supported rendering options and pagination limits)
- https://github.com/Hopding/pdf-lib#encryption-handling (ignoreEncryption does not decrypt)
