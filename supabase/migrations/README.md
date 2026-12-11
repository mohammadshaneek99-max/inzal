# Database migrations

Each file is named `<version>_<name>.sql`, where `<version>` is the version the live project
recorded when the change was applied (see `list_migrations` / `supabase_migrations.schema_migrations`).
So the file-name order (`ls`) is exactly the order the changes ran on production, and every version
is unique, which the Supabase CLI requires.

When adding a migration: apply it with `apply_migration`, then save the SQL here using the version
the project recorded for it (a full 14-digit timestamp), not a date-only prefix.

A file may hold several migrations that were applied together (for example the Telegram bot file);
it carries the version of the first one. Several files patch a function defined earlier, so the
latest file that touches a function is the one in force.

The original base schema (core tables such as profiles, stores, listings, orders, wallets and the
first versions of their functions) was created before this folder existed and is not in it. A full
schema snapshot (`schema.sql`) is produced every night by `.github/workflows/db-backup.yml` once its
secrets are set; use that, not these files alone, to rebuild a database from scratch.
