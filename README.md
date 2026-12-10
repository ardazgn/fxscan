# fxscan

The browser server check at [ardaozgun.com/scan](https://ardaozgun.com/scan): drop a FiveM server folder (or one resource, or a `.zip`) and get a health score from [netguard](https://github.com/ardazgn/netguard) (security) and [cfx-lint](https://github.com/ardazgn/cfx-lint) (setup). Everything runs in the page; no file is uploaded.

## How it works

netguard and cfx-lint are imported from their sources (`../netguard`, `../cfx-lint`) and run unchanged in a Web Worker. Their Node imports are pointed at small browser stand-ins in `src/shims/` (see `vite.config.ts`):

- `fs.ts`: an in-memory file system. Dropped `.lua` and `.cfg` files get their text; every other file is listed by name and size only, so servers with gigabytes of streamed assets stay quick.
- `path.ts`, `url.ts`, `os.ts`, `empty.ts`: POSIX paths and stubs for modules that are imported but not called.
- fengari (the Lua VM cfx-lint uses) gets the same build-time replacements as fengari-web.

`src/score.ts` turns the findings into a 0-100 score: up to 70 points for security, up to 30 for setup; each issue costs a share of the points that are left.

## Develop

```
npm install
npm run dev      # http://localhost:5173
npm test         # sample server, zip reading, score
npm run build    # dist/ -> copy to ../../site/public/scan/
```

`tests/real.test.ts` checks that the browser engine reports exactly what the two CLIs report on disk. Build both CLIs, then run it against a folder of real resources:

```
FXSCAN_REAL_REPOS=/path/to/resources npm test
```
