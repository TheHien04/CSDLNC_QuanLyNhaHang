# Hana Sushi — Restaurant Operations Platform

> Advanced Database Systems course project · Microsoft SQL Server · Node.js 22+ · English / Tiếng Việt / 日本語

Hana Sushi combines a multi-branch restaurant database, a guest-facing ordering site, and role-based staff workspaces. The repository includes the schema, seed scripts, migrations, stored procedures, triggers, audit queries, API, and responsive web interface.

## Product highlights

- Restaurant workflows for menus, online orders, reservations, invoices, membership, promotions, reviews, and revenue reporting.
- SQL Server integrity controls with primary/foreign keys, checks, sequences, triggers, transactions, and stored procedures.
- Separate staff, manager, and customer experiences with branch-aware authorization in the API.
- Localized English, Vietnamese, and Japanese interface; display currencies VND, EUR, and JPY.
- Responsive public site, keyboard-accessible navigation, reduced-motion support, and a privacy panel that explains the required session cookie and disabled analytics/marketing cookies.
- Security controls include parameterized SQL, `scrypt` password hashing, server-side sessions, rate limits, least-privilege database roles, and ignored local secrets.

## Interface gallery

The screenshots below were captured from the running local website. Screens 02 and 04 preserve the service-unavailable fallback shown when the database API is offline. Screens 13–16 show authenticated staff pages connected to the local SQL Server database with seeded sample records. The Overview and Reports pages default to all recorded history so the available sample data is visible immediately. The latest seeded activity is December 22, 2024; current-day and current-month metrics therefore show zero. These records are for demonstration only and do not represent live restaurant operations.

<details><summary>01 · English home page</summary>

![Hana Sushi English home page](docs/screenshots/01-home-en.png)

</details>

<details><summary>02 · English menu and service status</summary>

![English menu page and service status](docs/screenshots/02-menu-status-en.png)

</details>

<details><summary>03 · English restaurant story</summary>

![English restaurant story section](docs/screenshots/03-story-en.png)

</details>

<details><summary>04 · English locations and service status</summary>

![English locations section and service status](docs/screenshots/04-locations-status-en.png)

</details>

<details><summary>05 · Reservation call to action</summary>

![Reservation call to action](docs/screenshots/05-reservation-en.png)

</details>

<details><summary>06 · FAQ with an expanded answer</summary>

![English FAQ with an expanded answer](docs/screenshots/06-faq-expanded-en.png)

</details>

<details><summary>07 · Cookie and privacy information</summary>

![Cookie and privacy information dialog](docs/screenshots/07-cookie-privacy-en.png)

</details>

<details><summary>08 · English sign-in screen</summary>

![English sign-in screen](docs/screenshots/08-sign-in-en.png)

</details>

<details><summary>09 · Customer registration form</summary>

![Customer registration form](docs/screenshots/09-customer-registration-en.png)

</details>

<details><summary>10 · Mobile navigation</summary>

![English mobile navigation](docs/screenshots/10-mobile-navigation-en.png)

</details>

<details><summary>11 · Vietnamese home page</summary>

![Hana Sushi Vietnamese home page](docs/screenshots/11-home-vi.png)

</details>

<details><summary>12 · Japanese mobile home page</summary>

![Hana Sushi Japanese mobile home page](docs/screenshots/12-home-mobile-ja.png)

</details>

<details><summary>13 · Staff overview with historical revenue trends</summary>

![Authenticated staff overview with all-time revenue chart and recent orders](docs/screenshots/13-overview-en.png)

</details>

<details><summary>14 · Order queue and status controls</summary>

![Authenticated order queue](docs/screenshots/14-orders-en.png)

</details>

<details><summary>15 · Reservation queue</summary>

![Authenticated reservation queue](docs/screenshots/15-reservations-en.png)

</details>

<details><summary>16 · Invoice-based revenue report and top dishes</summary>

![Authenticated restaurant report with invoiced totals, revenue chart, and top dishes](docs/screenshots/16-reports-en.png)

</details>

## Repository layout

```text
.
├── AUDIT/                 Read-only integrity checks
├── DATA/                  Ordered seed data for the core schema
├── MIGRATION/             Schema and data migrations
├── SP/                    Stored procedures by business area
├── TRG/                   Database triggers
├── docs/
│   ├── architecture/      Data model and normalization notes
│   ├── audits/            SQL review and verification limits
│   ├── reports/           Original reports, updated reports, and appendix
│   └── screenshots/       Local website screenshots
├── output/benchmark/      Recorded measurements and execution plans
├── Project/               Original project reference images
├── web/
│   ├── sql/               Application database migrations
│   ├── scripts/           Staff-account provisioning utility
│   ├── public-home.js     Public menu/location state
│   ├── app.js             Authenticated workspace routing
│   └── server.mjs         Node.js API and static server
├── Quan_li_nha_hang.sql   Core database creation script
└── index.sql              Index benchmark script
```

## Run the website

### Requirements

- Node.js 22 or newer.
- A reachable SQL Server instance with the project database and web migrations installed.

### Configure the database and web app

1. On a clean SQL Server, run `Quan_li_nha_hang.sql`. It creates `QuanLyNhaHang` and stops if that database already exists; it does not delete an existing database.
2. Load the scripts in `DATA/` once, in foreign-key order: `BO_PHAN`, `MON_AN`, `CHI_NHANH`, `TAI_XE`, `NHAN_VIEN`, `KHACH_HANG`, `THE_THANH_VIEN`, `UU_DAI`, `PHIEU_DAT`, `CHI_TIET_PHIEU`, `THUC_DON`, `CHI_TIET_THUC_DON`, `DON_HANG_ONLINE`, `CHI_TIET_DON_HANG_ONLINE`, `HOA_DON`, `DANH_GIA`, and `DOANH_THU`.
3. Apply `MIGRATION/001_HISTORICAL_PRICES.sql`, `002_rating_constraints.sql`, and `003_employee_manager_delete_safety.sql` as documented in each file.
4. Install `TRG/QuanLyNhaHang_Triggers.sql`, then the procedures in `SP/`.
5. Create a dedicated SQL Server login/database user for the web app. Apply `web/sql/001_application.sql` through `005_web_role_permissions.sql` in numeric order. Do not use `sa` or `dbo` for the app connection.
6. Configure and run the web app:

   ```sh
   cd web
   npm ci
   cp .env.example .env
   ```

   Set `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and `APP_ORIGIN` in the local `.env`. Use the `hana_web_role` permissions established by the SQL migrations.

   ```sh
   npm run check
   npm start
   ```

7. Open <http://localhost:4173> when using the default development origin.

Seed data is designed for a clean database and is not idempotent. Load it once, before installing the triggers and procedures. Sample customer emails use `.invalid`, phone values are non-routable, and national-ID values are invalid placeholders; do not use seed data for real operations.

### Staff accounts

Run `npm run provision:staff` from `web/` to provision an account linked to an existing `NHAN_VIEN` record. The command prompts for the employee ID, role, email, and password; it does not echo the password. Customers can register through the sign-in page.

## Database review and performance evidence

- [Data model and normalization](docs/architecture/DATABASE_DESIGN.md)
- [SQL audit and verification limits](docs/audits/SQL_AUDIT.md)
- [Final report appendix](docs/reports/REPORT_FINAL_APPENDIX.md)
- [Original course reports](docs/reports/original/)
- [Updated report PDFs](docs/reports/updated/)
- [Web deployment guide](web/README.md)
- [Benchmark method, results, and query plans](output/benchmark/2026-12-18-sql-edge/)

Run `AUDIT/001_data_integrity.sql` for read-only checks. The benchmark files document measurements from a local SQL Edge development engine; they do not establish production latency. The SQL audit records which recent migrations still need to be rerun and verified against the target SQL Server instance.

## Security and deployment notes

- `.env`, `production.env`, `node_modules`, logs, and temporary files are excluded by Git. Commit only the example environment files, with no real secrets.
- The API uses parameterized queries, server-side sessions, `HttpOnly`/`SameSite=Strict` cookies, role and branch authorization, and rate-limited authentication.
- Production requires HTTPS, SQL encryption, and a least-privilege database user. Review [web/README.md](web/README.md) before deployment.
- The project does not currently configure email verification/password reset, payment processing, delivery-provider integrations, production monitoring, or backup/restore automation.
- The public site reads restaurant data from the same-origin API. If SQL Server is unavailable, the site shows an explicit service status instead of invented menu or location data.

## Verification

`npm run check` runs Node.js syntax checks for the API, frontend modules, locale files, and service worker. Database migrations and stored procedures must also be executed and verified on the intended SQL Server version before assessment or deployment.
