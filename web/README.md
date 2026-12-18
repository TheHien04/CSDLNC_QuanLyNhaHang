# Hana Sushi Web Application

The public restaurant site and authenticated workspaces are split by responsibility: `public-home.js` handles public menu and location state, `app.js` routes staff and customer workspaces, `i18n.js` manages locale and currency selection, and `locale-*.js` contains the English, Vietnamese, and Japanese dictionaries. `server.mjs` provides the API and static web server.

The public site reads dishes, prices, locations, hours, and contact details from the Node.js API and SQL Server. It does not include a demo account or fabricated restaurant records. When the database service is unavailable, the site displays that status directly.

## Requirements

- Node.js 22 or newer.
- A SQL Server instance reachable over TCP/IP.
- A `QuanLyNhaHang` database with the core schema, seed data, historical-price migration, triggers, and stored procedures installed. See the [repository README](../README.md).

## Database and application setup

1. Apply `sql/001_application.sql` to `QuanLyNhaHang`. It adds menu metadata, reservation hours/guest counts, accounts, and sessions; it also backfills order totals from price snapshots and branch references from source invoices. Apply the historical-price migration from the root setup guide first.
2. Apply `sql/002_invoice_branch_integrity.sql`. It validates existing invoices before installing the constraint trigger that keeps invoice branches aligned with their source orders or bookings.
3. Apply `sql/003_online_order_total_integrity.sql` to keep online order totals in sync when detail rows or order headers are inserted, updated, or deleted.
4. Create a dedicated SQL Server login and database user named `hana_app` with a private password managed by the deployer. Do not use `sa`.
5. Apply `sql/004_performance_indexes.sql` to install the three indexes evaluated by the included benchmark.
6. As a database administrator, apply `sql/005_web_role_permissions.sql`. The script grants `hana_web_role` only the table and sequence permissions required by the API. It expects the `hana_app` user to exist and does not create a password.
7. Install dependencies and create a local configuration file:

   ```sh
   npm ci
   cp .env.example .env
   ```

8. Configure the SQL Server host, port, database, login, password, and exact app origin in `.env`. Never commit this file. Do not grant the web login `sysadmin`, `db_owner`, or DDL permissions.
9. Provision a staff account linked to an existing `NHAN_VIEN` row:

   ```sh
   npm run provision:staff
   ```

   The command prompts for email, employee ID, role, and password; the password is not echoed. Customers can create accounts from the sign-in page.
10. Check JavaScript syntax and start the service:

    ```sh
    npm run check
    npm start
    ```

11. Open `http://localhost:4173` when using the default development origin.

## Security and data handling

- Passwords use `scrypt`. Sessions use a random token stored as a SHA-256 hash in SQL Server and an `HttpOnly`, `SameSite=Strict` cookie.
- API statements use parameters, authentication is rate-limited, and server routes enforce role and branch permissions. Passwords and session tokens are not stored in `localStorage`.
- A `STAFF` account must belong to a branch. An unassigned `MANAGER` can access system-wide views; a branch-assigned manager is limited to that branch.
- `MON_AN` prices and availability are shared system-wide. Only managers without a branch assignment can add, edit, hide, or delete dishes. Branch workspaces hide those controls, and the API independently checks permissions.
- `THEM_HOADON` calculates invoice totals from price-locked detail rows inside a transaction instead of trusting a caller-supplied total. Triggers prevent invoices from referencing a different branch than their source order or booking.
- Branch-level new-customer metrics include only customers with an online order or booking at that branch during the selected month.
- `DB_ENCRYPT=true` enables SQL Server transport encryption. Use `DB_TRUST_SERVER_CERTIFICATE=true` only for development with a self-signed certificate.
- Production startup requires an HTTPS origin and safe SQL configuration. The first database connection rejects privileged logins, DDL access, or a login that is not in `hana_web_role`.
- API responses use `Cache-Control: no-store`, frame protections, and restricted browser permissions. Static assets use a Content Security Policy and browser security headers.
- The public site only calls its same-origin API. It does not load analytics, advertising, external fonts, embedded video, or third-party tracking pixels. The `hana_session` cookie is created only after sign-in; language selection is stored in browser storage, not a cookie.
- Online orders and bookings retain the prices selected at creation time. A later menu-price change does not rewrite historical order or invoice values. Reservations store time, guest count, branch, notes, and status.
- Report filters use the SQL Server date: the dashboard can show the latest seven days or the current month, including zero-value dates. Order lists are bounded before detail rows are loaded.
- Reservation validation checks calendar dates, time-of-day, business hours, and guest count. Online carts are limited to 30 distinct dishes and 50 units per dish, with the same limits enforced by the API.
- In `DATA/`, customer emails use the reserved `.invalid` domain; sample customer phone/ID values and staff/driver phone values are test data. Do not treat them as operational contacts.

## Before production use

The deployer must provide the database, HTTPS origin, and dedicated SQL login. Email verification/password reset, payment processing, delivery-provider integrations, production monitoring, incident recovery, and formal retention/privacy policies are not configured in this project. The app does not claim orders have been paid or delivered without an integration.

After migrations are installed, run `../AUDIT/001_data_integrity.sql` for read-only checks of price snapshots, quantities, and invoice totals. The [benchmark and execution plans](../output/benchmark/2026-12-18-sql-edge/) were measured on a local SQL Edge development engine; repeat the workload on the target SQL Server edition before making performance commitments.

## Offline behavior and localization

- A manifest and service worker support installation in compatible browsers. The service worker caches only static HTML, CSS, JavaScript, brand images, and the manifest.
- Locale dictionaries live in `locale-vi.js`, `locale-en.js`, and `locale-ja.js`; selection and currency formatting live in `i18n.js`. Increment `CACHE_NAME` in `service-worker.js` whenever cached assets change.
- `/api/` requests always go to the server. Sessions, menus, orders, bookings, reports, and mutations are never cached or replayed offline.
- If the API is unavailable, the UI explains that live data cannot be loaded; it does not substitute sample transactions or reports.
- Use HTTPS in deployed environments. Browsers treat `http://localhost` as secure for development.
- Workspace URLs include `/#app/overview`, `/#app/menu`, `/#app/orders`, `/#app/reservations`, `/#app/analytics`, `/#app/browse`, `/#app/my-orders`, and `/#app/bookings`. Routes are restored according to role after sign-in, and browser Back/Forward navigates previously opened views.
- View Transitions are used where supported and respect `prefers-reduced-motion`; navigation works in browsers without that API.
- Press `⌘/Ctrl + K` to open quick actions. Available destinations are limited by role, with keyboard search and arrow/Enter navigation.

## Production container

`Dockerfile` and `compose.production.yaml` package Node.js 22 as a non-root service with a read-only filesystem, dropped Linux capabilities, resource limits, and a mounted Docker secret for the SQL password. The container binds to `127.0.0.1:4173`; put an HTTPS reverse proxy on the host. SQL Server runs outside the web container.

1. Create a private configuration copy: `cp production.env.example production.env`. Set the real HTTPS origin and SQL configuration. `production.env` is ignored by Git.
2. Create a password file outside the repository without echoing the password:

   ```sh
   python3 -c 'import getpass,pathlib; p=pathlib.Path.home()/".config/hana/db-password"; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(getpass.getpass("SQL password: ")); p.chmod(0o600)'
   ```

3. Set `HANA_DB_SECRET_FILE` in `production.env` to the absolute path of that file. `DB_USER` must be the SQL login granted `hana_web_role` by migration `005_web_role_permissions.sql`.
4. Build and start the container:

   ```sh
   docker compose --env-file production.env -f compose.production.yaml up --build -d
   ```

   The health check succeeds only when the API can reach SQL Server.
5. Configure TLS and HTTP-to-HTTPS redirects at the reverse proxy. Publish only the declared HTTPS origin, not the Node.js port directly to the public Internet.

This Compose file is a packaging reference and has not been load-tested or deployed to a cloud provider. Validate proxy TLS, SQL permissions, backup/restore, monitoring, and email/payment/delivery integrations in staging before release.
