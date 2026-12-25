# PakkaBill

An invoice generator for Indian businesses: GST invoices, quotations, receipts and challans, with accounts, PDF export, a ₹249 a month Premium plan and an admin area. One Next.js application, one PostgreSQL database.

PakkaBill is a provisional name. Change it in [src/config/brand.ts](src/config/brand.ts); every page, email, PDF footer and metadata tag reads from there.

## Run it locally

You need Node 20.19 or newer and Docker (or any PostgreSQL 16 server).

```powershell
npm install
```
```powershell
Copy-Item .env.example .env
```

Set `AUTH_SECRET` in `.env` to 32 or more random characters. This prints one:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```
```powershell
npm run db:up
```
```powershell
npm run db:deploy
```
```powershell
npm run dev
```

Open http://localhost:3000. With `MAIL_TRANSPORT="file"` no email is sent: each message, with its sign-in code, is written to `.dev-mail/`.

## Set up the admin

The admin area is at `{APP_URL}/admin/{ADMIN_ROUTE_SECRET}`, for example `http://localhost:3000/admin/<your secret>`. The summary is there, with `/users`, `/subscriptions`, `/payments` and `/audit` below it. Plain `/admin` is not a page. There is no default admin. The area is off while `ADMIN_ROUTE_SECRET` is blank or not valid; for a value that is not valid, the server log says why.

1. **Set the address.** Run this in the project folder. It writes a random `ADMIN_ROUTE_SECRET` into `.env` without showing it. `.env` needs an `ADMIN_ROUTE_SECRET=` line, as in `.env.example`.

   ```powershell
   $b = New-Object byte[] 32; $g = [Security.Cryptography.RandomNumberGenerator]::Create(); $g.GetBytes($b); $s = [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_'); $f = "$PWD\.env"; [IO.File]::WriteAllText($f, ([IO.File]::ReadAllText($f) -replace '(?m)^ADMIN_ROUTE_SECRET=[^\r\n]*', "ADMIN_ROUTE_SECRET=`"$s`"")); Remove-Variable s, b
   ```

2. **Choose the first admin.** In `.env`, set `ADMIN_BOOTSTRAP_USERNAME` to your own **email address**, such as `you@example.com`. A plain name like `admin` is refused, because you log in with it and password reset codes go there. Set `ADMIN_BOOTSTRAP_PASSWORD` to a new password of 14 to 128 characters. Write it in single quotes in place of the `""`, as in `'your password'`. `.env` drops or changes part of some passwords with `#`, quotes or `\` in them, so the command refuses one that would not be saved exactly as you wrote it.
3. **Make the account.** This needs Node 22.18 or newer.

   ```powershell
   npm run admin:bootstrap
   ```

   It saves only a hash of the password, writes the event to the audit log and blanks both values in `.env`.
4. **Log in.** Open your admin address. It takes you to the login page and then to the admin area. Or log in at `/login` and choose **Admin** in the menu, which only admins see. `npm run dev` notices a changed `.env` by itself; restart `npm start`.

**If your address says "Torn out"** (page not found), either it does not match `ADMIN_ROUTE_SECRET`, or you are logged in with an account that is not an admin. Log out and open it again: the right address asks you to log in, a wrong one does not.

**If the admin password is lost or refused,** set a new one from the server:

```powershell
npm run admin:password
```

It asks for the admin's email address and then for the new password twice, showing nothing while you type it, so the password never reaches a file or the shell history. It changes only the password: the role, the account's data and the audit log stay, and the change is added to the log. The account is signed out everywhere. It works only for active admins, and needs Node 22.18 or newer. Everyone else, and admins who can receive email, can use **Forgot your password?** on the login page.

**The bootstrap works once per database.** It refuses if any admin exists, if it has run before (even if that admin was since removed) or if the address already has an account. The website never reads the two values, and no page or API makes an admin from them. If your host sets them outside `.env`, the command cannot remove them there, so delete them yourself: it says so.

**The address is an extra layer, not the lock.** Every admin page and API also checks for an admin session on the server. At the right address a visitor is only asked to log in, and an ordinary account gets "page not found". The address does show in an admin's browser history and in server access logs, and `next dev` keeps it in its own files in `.next/dev`. To change it, run step 1 again and restart; the old address stops working.

**More admins.** An admin can give or remove the role under **Users**, but cannot change their own account. From the server, this makes an existing account an admin, which is also the way back in if every admin is gone:

```powershell
npm run admin:grant -- person@example.com
```

It refuses addresses with no account and suspended accounts, signs the account out everywhere and is written to the audit log.

An admin stays logged in for 12 hours, and each admin login is written to the audit log.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm run lint`, `npm run typecheck` | ESLint and TypeScript |
| `npm run db:up` | Starts PostgreSQL in Docker on 127.0.0.1:5442 |
| `npm run db:deploy` | Applies existing migrations |
| `npm run db:migrate` | Creates a migration after you edit `prisma/schema.prisma` |
| `npm run test:unit` | Engines, rules and React components. No database needed |
| `npm run test:integration`, `test:api`, `test:security` | Each builds and uses its own `pakka_test_*` databases |
| `npm run test:e2e` | Browser journeys against a production build. Run `npm run build` first |

The four Vitest suites can run at the same time. For the browser tests, install the browser once with `npx playwright install chromium`.

## Settings

Every variable is explained in [.env.example](.env.example). Google sign-in, Razorpay, SMTP and GA4 are optional locally: the related button or feature stays off until its variables are set.

`APP_URL` must be correct **when you build** as well as when you run, because canonical addresses and the sitemap are written at build time.

## Documentation

- [Architecture](docs/architecture/overview.md): modules, data model, API and the decisions behind them
- [Design system](docs/design/design-system.md), [design audit](docs/design/design-audit.md), [Unslop report](docs/design/unslop-report.md), [page-by-page report](docs/design/page-by-page.md) with before and after screenshots
- [Security controls](docs/audits/security.md), [vulnerability register](docs/security/vulnerability-register.md), [remediation](docs/security/remediation-report.md), [dependencies](docs/security/dependency-audit.md), [what Cloudflare did and did not cover](docs/security/cloudflare-and-local-audit.md)
- [Performance and accessibility](docs/performance-accessibility.md)
- [Agents and skills used](docs/agents-and-skills.md)
- [Changed files](docs/changed-files.md)
- [Repository and skills audit](docs/audits/repository.md)
- [Test report](docs/testing/report.md)
- [Production readiness](docs/production-readiness.md): what to do before launch
- [Phase report](docs/phase-reports/phases.md)
