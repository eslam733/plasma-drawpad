# Draw Pad Website

This is the static website for Draw Pad, deployed to Vercel at [https://drawpad-sketch.vercel.app/](https://drawpad-sketch.vercel.app/).

It includes a live demo of the Draw Pad editor running in the browser using Canvas2D.

## Local Development

1. Sync the core files from the main project:
   ```sh
   ./sync-core.sh
   ```

2. Run a local HTTP server:
   ```sh
   python3 -m http.server 8123
   ```

3. Open `http://localhost:8123` in your browser.

## Deployment

To deploy to Vercel:

```sh
npx vercel@latest deploy --prod
```

Make sure to run `./sync-core.sh` before deploying to ensure the latest core files are included.
