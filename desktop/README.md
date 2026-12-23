# Focus Desktop Overlay

Repository: [https://github.com/varudhamalabinaya/LockIn](https://github.com/varudhamalabinaya/LockIn)

The desktop companion listens on `127.0.0.1:47831` for the existing Chrome
extension session deadline. It never creates or pauses a separate Focus
session.

## Development

1. Run `npm install` in this directory.
2. Run `npm run dev`.
3. Rebuild and reload the unpacked extension from the repository `dist`
   directory.

The installed Electron companion starts with Windows after it is launched once.
Development builds must be started manually.

## Release build

Run `npm run build`. The Windows installer is written under `release/`.
