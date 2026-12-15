# Starbook

A fast, self-hosted bookmark start page, split into spaces so each browser profile gets its own subset.

See [docs/spec.md](docs/spec.md) for the design.

## Layout

| Path | What |
|---|---|
| `src/Starbook.Api` | ASP.NET Core minimal API, .NET 10, Native AOT. Serves the page, the API and the images. |
| `web` | Plain TypeScript frontend, built by Vite into `src/Starbook.Api/wwwroot`. |
| `extension` | Chrome/Edge/Firefox extension (Manifest V3) that shows a space on every new tab. |
| `tests/Starbook.Api.Tests` | xUnit v3 tests for storage and validation. |
| `data` | Runtime data in development. Never committed. |

## Develop

Requires the .NET 10 SDK and Node.js 22+.

```sh
dotnet run --project src/Starbook.Api   # API on http://localhost:5080, data in ./data
cd web && npm install && npm run dev      # page on http://localhost:5173, proxies the API
```

Open <http://localhost:5173/spaces/personal>. An empty data folder is seeded with a `personal` space.

To run the production setup locally, build the frontend once (`npm run build` in `web`) and open
<http://localhost:5080/> instead: the API then serves the page with the space embedded.

```sh
dotnet test
```

## Run

```sh
mkdir -p data && sudo chown 1654:1654 data   # the container runs as uid 1654
STARBOOK_PORT=8080 docker compose up -d --build
```

- The app has **no login**. [compose.yml](compose.yml) publishes it on `127.0.0.1` only; put a private network
  in front of it, for example `tailscale serve --bg --https=<port> http://127.0.0.1:<port>`.
- Everything the app stores is in `data/`: JSON files and images, always written via temp file + rename, so a
  plain file backup is consistent while the app runs.
- The image has a healthcheck (`/healthz`: data folder loaded and writable).

## Open Starbook on every new tab

Chrome and Edge have no setting for a custom new tab page, so Starbook ships its own small extension in
[extension](extension). It overrides the new tab with a page that shows your space in a full-window frame. That
is not a redirect, so Chrome keeps the focus in the address bar and you can type a search or paste a URL straight
away.

1. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
2. **Load unpacked**, and pick the `extension` folder of this repo.
3. The extension's settings page opens. Enter your space URL, for example `https://<host>/spaces/personal`, and
   save. The URL is stored in the browser profile (and synced if you are signed in), so each profile gets its own
   space and the host never lives in this repo.

Limits: browsers do not let extensions override the new tab in incognito or InPrivate windows. Chrome may ask
once to confirm the override. Update the extension by pulling the repo and pressing reload on its card. Changes to the page itself need no
extension update: the server delivers it.

### Firefox

Same extension, different manifest (Firefox needs an extension ID). Build it with `node extension/package-firefox.mjs`,
which writes `artifacts/starbook-firefox`.

- **Try it:** open `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, and pick
  `artifacts/starbook-firefox/manifest.json`. It is removed when Firefox closes.
- **Keep it:** release and beta Firefox only install signed extensions. Sign it as *unlisted* (self-distributed)
  on addons.mozilla.org, for example `npx web-ext sign --channel=unlisted --source-dir artifacts/starbook-firefox
  --api-key=... --api-secret=...`, then open the signed `.xpi`. Firefox Developer Edition and Nightly can skip
  signing with `xpinstall.signatures.required` set to `false` in `about:config`.
- Tested on desktop Firefox: the address bar is focused on a new tab, as in Chrome.
- A signed `.xpi` stays installed but does not update itself. To release a change to the extension (not to the
  page, which the server delivers), raise `version` in **both** `manifest.json` and `manifest.firefox.json`,
  rebuild, and sign again: AMO rejects a version it has already seen. Open the new `.xpi` over the old one.
  Credentials are an API key and secret from <https://addons.mozilla.org/developers/addon/api/key/>; keep them
  out of the repo.
