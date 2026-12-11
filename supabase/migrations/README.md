# Database migrations

Applied to the live project in file-name order (the same order as `ls`). Several files patch a
function defined earlier by replacing a line of its current definition, so the latest file that
touches a function is the one in force.

The original base schema (core tables such as profiles, stores, listings, orders, wallets and the
first versions of their functions) was created before this folder existed and is not in it. A full
schema snapshot (`schema.sql`) is produced every night by `.github/workflows/db-backup.yml` once its
secrets are set; use that, not these files alone, to rebuild a database from scratch.
