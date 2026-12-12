# inzal.unimate.my

- `/app` on the server is a Git clone of this repository's `web` branch (the built web app).
  The `Web app` workflow rebuilds that branch on every push to main; the server then pulls it
  (Hostinger: deploy the same repository/branch/directory again, or a webhook in HOSTINGER_DEPLOY_WEBHOOK).
- The site root holds `.htaccess` (routes every address to /app, the policy pages stay at the root),
  `privacy.html`, `terms.html`, `contact.html`, `delete-account.html` and `s.css` (copies are in public/ and here).
