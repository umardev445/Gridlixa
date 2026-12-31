# Gridlixa v2 — GitHub Pages release

Static GitHub Pages site with 36 canonical indexable pages, 6 compatibility redirects and a custom 404 page. The 32 previous canonical URLs and the 7 original XLSX downloads are unchanged as paths and original files respectively. Version 2 adds two image-conversion tools, two practical guides, and an optional Expense Tracker Plus workbook.

## Before deploying

1. Pause Muse AI's automated writing/deployment jobs, and back up or tag the existing GitHub repository.
2. Extract the ZIP. Copy **all contents** to the repository root, including hidden `.nojekyll`, `CNAME`, all folders under `assets`, `downloads`, and every page directory. Do not upload the ZIP itself as a page or nest all contents inside a new folder.
3. In Settings > Pages, keep the existing publishing branch/root and custom domain gridlixa.com. Existing DNS and Search Console verification records should remain untouched.
4. Commit the changes and wait for Pages to publish. Open https://gridlixa.com/ and confirm HTTPS, navigation, article pages, downloads and mobile layout.
5. Open each image conversion tool, select **Use sample image**, then **Extract table**. After recognition, verify 4 rows and 3 columns, Food = 450 and 412, download the output and open it in Excel or another compatible spreadsheet application. Test one of your own non-sensitive printed English tables. The first run downloads the local OCR code/model; the selected image itself is processed in your device's browser. Accuracy and alignment vary, particularly for complex layouts.
6. In Search Console, submit https://gridlixa.com/sitemap.xml and inspect the new canonical conversion pages, the homepage, and a few previously indexed pages. Avoid requesting indexing of redirect aliases. No website publishing, DNS change, GSC action, analytics setup or AdSense action is performed by the ZIP itself.

## Local preview
Run `python -m http.server 8000` from the extracted root, then open http://localhost:8000/. Use HTTP, not file://. No npm install, database, API key or build is needed.

## Quality checks
The release was checked for canonical/sitemap consistency, duplicate page titles and descriptions, internal URLs/fragments/assets, original download integrity, valid XLSX files and OCR exports. The OCR engine was tested in a local Node runtime with four synthetic table images and one blank image; browser interaction and real-world image accuracy still require the post-publish smoke test. Spreadsheet previews are illustrative or rendered from workbook data, not native Excel or Google Sheets screenshots. No claim of search ranking or AdSense approval is made.

OCR uses locally hosted Tesseract.js, Tesseract WebAssembly core and English trained data. Third-party license notices are bundled under assets/ocr.
