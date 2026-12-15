# Install and deploy

## Local

```
git clone https://github.com/john6938/likelihood-rat.git
cd likelihood-rat
npm install
npm run dev          # development server
npm test             # tests
npm run build        # production build in dist/
npm run preview      # serve dist/ locally
```

Node 20 or later is needed. The built-in corpus `public/corpus/enron.json` is in the repository, so the raw Enron tarball is needed only to rebuild it (see corpus.md).

## Static hosting

`dist/` is a static site: `index.html`, `assets/`, `corpus/enron.json`, `favicon.jpg` (the TNT logo, used for the tab icon, the title bar and the loading screen), `logo.svg` (no longer shown) and `.htaccess`. It runs from any folder because Vite's `base` is `./`, and it needs no server-side code. On Apache or LiteSpeed, `.htaccess`:
- sets content types;
- compresses JSON (5.4 MB → about 2 MB);
- sets cache lifetimes;
- turns off directory listings.

It applies only to the folder it is in.

## jb11.org/likelihood-rat

The site is served at https://jb11.org/likelihood-rat/, which is `public_html/likelihood-rat/` on the host. Upload the *contents* of `dist/` into that folder by FTPS, or zip them and extract the zip in cPanel File Manager **inside that folder only**.

`public_html` holds other projects and the site's own `index.html` and `.htaccess`. Never delete, rename or overwrite anything outside `public_html/likelihood-rat/`. To publish a new version, upload over the existing files. Old hashed assets can stay: they are small, and nothing refers to them any more.

After uploading, check:
1. https://jb11.org/likelihood-rat/ loads.
2. `corpus/enron.json` returns 200 compressed.
3. An empirical run completes.
4. https://jb11.org/ itself is unchanged.
