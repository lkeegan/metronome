# Metronome

A simple metronome in the browser: <https://keegan.ch/metronome/>

## Install on macOS

Open the site, then

- **Safari**: File > Add to Dock
- **Chrome / Edge**: click the install icon in the address bar

The app works offline. When online it always loads the latest version when opened.

## Development

```sh
npm install
npx playwright install chromium
npm run dev    # local dev server
npm run build  # type-check and build to dist/
npm test       # build, then run the Playwright tests against it
```

Every push to `main` is tested and, if the tests pass, deployed to GitHub Pages.
