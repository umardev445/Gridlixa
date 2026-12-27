# Gridlixa.com

Static, GitHub Pages-ready website (32 indexable pages plus a 404 page).

## Publish
Extract the ZIP. Upload **all contents at the repository root**, including the `assets`, `downloads` and page folders, `CNAME`, and `.nojekyll`. In GitHub repository Settings > Pages, select Deploy from a branch and the main branch's root (/). Set the custom domain to gridlixa.com and configure DNS with your registrar following GitHub's custom domain documentation.

The sitemap uses https://gridlixa.com/ as its canonical host. No package installation, build step, API key, or database is required. Site links are relative so they work on a GitHub project site as well as on the custom domain.

To preview locally, serve this folder over HTTP, for example with `python -m http.server 8000`, then open http://localhost:8000/. (Opening individual files via file:// does not reproduce GitHub directory routing.)
