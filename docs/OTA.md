# Over-the-air updates (التحديث المباشر)

Inzal can update its screens and texts on installed phones without a TestFlight build.
Everything runs inside the project's own Supabase: no outside service.

## How a commit is delivered

| Commit message contains | What happens |
| --- | --- |
| `[skip ci]` | Nothing. The change waits for the next build or update. |
| `[ota]` | The **OTA update** workflow exports the JavaScript and publishes it. Phones get it within minutes. |
| neither | The **TestFlight** workflow builds the app (15–30 minutes). |

Use `[ota]` only for changes in `app/` and `src/` (screens, texts, colors, logic).
Anything native needs a TestFlight build: `app.json`, `app.config.js`, permissions, `modules/`, or a new library.
The OTA workflow checks this itself: it compares the fingerprint of everything native with the last
TestFlight build and refuses to publish when they differ.

## How it is protected

- The app only accepts an update signed with the certificate in `certs/ota-certificate.pem` (public).
- The private key was generated inside the `ota` edge function and stored in the Supabase vault.
  Nobody has seen it and no function returns it.
- Only this repository's `ota.yml` and `testflight.yml` workflows on `main` can publish. They prove who
  they are with GitHub's OIDC token; there is no stored password or key.
- So whoever can push to `main` can update the app. Protect the GitHub account (2FA).

## Parts

- `supabase/functions/ota/` — the update server (manifest for phones, upload and commit for the workflow).
- `private.ota_updates`, `private.ota_config`, bucket `ota` — updates, settings, files.
- `scripts/ota-publish.mjs` — sends an exported update from the workflow.
- `src/components/UpdateBar.tsx` — checks when the app opens or returns to the front, downloads, then
  offers «تحديث الآن».

## Undo a bad update

Revert the commit and push it with `[ota]`: phones take the newest update.
To stop serving an update at once: `update private.ota_updates set active = false where id = '…';`

## Known limits

- Old bundles are not deleted yet (about 5 MB each; the free plan has 1 GB of storage).
- Every app launch asks the update server once (free plan: 500,000 function calls a month).
