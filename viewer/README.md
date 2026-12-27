# Printlook viewer

The live 3D window on the [Printlook page](https://sergeishere.com/printlook/): three.js for the model, [Glisse](https://glisse.kelvinzhang.com) for the controls.

```sh
npm install
npm run build   # writes ../printlook/viewer.js and licenses.txt
```

The page loads modules, so open it through a local web server rather than as a file.

## Link preview

`preview.html` is the source of `../printlook/preview.png`, the picture shown when someone shares a link to the site. Export it after changing the icon or `window.webp`:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --hide-scrollbars --allow-file-access-from-files \
  --window-size=1200,630 --force-device-scale-factor=2 --screenshot="$PWD/../printlook/preview.png" "file://$PWD/preview.html"
```
