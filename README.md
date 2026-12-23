# Focus

A deliberately small Manifest V3 Chrome extension for protected focus sessions.

Repository: [https://github.com/varudhamalabinaya/LockIn](https://github.com/varudhamalabinaya/LockIn)

## Development

```sh
npm install
npm run typecheck
npm run build
```

Load the generated `dist/` directory from `chrome://extensions` with Developer mode enabled. To apply the same session in Incognito windows, enable **Allow in Incognito** for the extension.

## Windows desktop timer

The optional Electron companion displays the same Focus deadline above every
desktop application. Install its dependencies once, then start it before
testing the extension:

```sh
cd desktop
npm install
npm run dev
```

For a release executable, run `npm run desktop:build` from the repository
root. Launching that release once enables Windows startup registration.