# PakkaBill

An invoice generator for Indian businesses: GST invoices, quotations, receipts and challans, with accounts, PDF export, a ₹249 a month Premium plan and an admin area. One Next.js application, one PostgreSQL database.

PakkaBill is a provisional name. Change it in [src/config/brand.ts](src/config/brand.ts); every page, email, PDF footer and metadata tag reads from there.

## Screenshots

These are captures of the running app with sample data. The contact address in the footer is covered. Most show the desktop page on the left and the phone page on the right. Click one to see it full size.

### Homepage

A 3D bill book that follows the mouse, then a scroll story from a rough note to a finished invoice.

<a href="readme-screenshots/01-homepage-3d-story.jpg"><img src="readme-screenshots/01-homepage-3d-story.jpg" alt="The 3D bill book on the homepage and the six steps of the scroll story" width="100%"></a>

<details>
<summary>See the whole homepage</summary>
<br>

<a href="readme-screenshots/02-homepage.jpg"><img src="readme-screenshots/02-homepage.jpg" alt="The whole homepage on desktop and phone" width="100%"></a>

</details>

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="readme-screenshots/05-about.jpg"><img src="readme-screenshots/05-about.jpg" alt="The About page on desktop and phone" width="250"></a><br><b>About</b></td>
<td align="center" valign="top" width="33%"><a href="readme-screenshots/06-contact.jpg"><img src="readme-screenshots/06-contact.jpg" alt="The Contact page on desktop and phone" width="250"></a><br><b>Contact</b></td>
<td align="center" valign="top" width="33%"><a href="readme-screenshots/07-faq.jpg"><img src="readme-screenshots/07-faq.jpg" alt="The FAQ page on desktop and phone" width="250"></a><br><b>FAQ</b></td>
</tr>
</table>

### Features

Five invoice templates. Classic and Compact are free, with a watermark. Letterhead, Band and Ledger come with Premium.

<a href="readme-screenshots/32-invoice-templates.jpg"><img src="readme-screenshots/32-invoice-templates.jpg" alt="The five invoice templates: Classic, Compact, Letterhead, Band and Ledger" width="100%"></a>

<details>
<summary>See the features page</summary>
<br>

<a href="readme-screenshots/03-features.jpg"><img src="readme-screenshots/03-features.jpg" alt="The Features page on desktop and phone" width="100%"></a>

</details>

### Pricing

Five invoices a month are free. Premium is ₹249 a month with no limit and no watermark.

<a href="readme-screenshots/04-pricing.jpg"><img src="readme-screenshots/04-pricing.jpg" alt="The Pricing page on desktop and phone, with Free and Premium side by side" width="640"></a>

### Free Tools

Eight tools that work without an account.

<table>
<tr>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/08-gst-calculator.jpg"><img src="readme-screenshots/08-gst-calculator.jpg" alt="GST calculator on desktop and phone" width="180"></a><br><b>GST calculator</b></td>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/09-quotation-generator.jpg"><img src="readme-screenshots/09-quotation-generator.jpg" alt="Quotation generator on desktop and phone" width="180"></a><br><b>Quotation generator</b></td>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/10-receipt-generator.jpg"><img src="readme-screenshots/10-receipt-generator.jpg" alt="Receipt generator on desktop and phone" width="180"></a><br><b>Receipt generator</b></td>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/11-proforma-invoice.jpg"><img src="readme-screenshots/11-proforma-invoice.jpg" alt="Proforma invoice generator on desktop and phone" width="180"></a><br><b>Proforma invoice generator</b></td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/12-delivery-challan.jpg"><img src="readme-screenshots/12-delivery-challan.jpg" alt="Delivery challan generator on desktop and phone" width="180"></a><br><b>Delivery challan generator</b></td>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/13-profit-margin-calculator.jpg"><img src="readme-screenshots/13-profit-margin-calculator.jpg" alt="Profit margin calculator on desktop and phone" width="180"></a><br><b>Profit margin calculator</b></td>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/14-discount-calculator.jpg"><img src="readme-screenshots/14-discount-calculator.jpg" alt="Discount calculator on desktop and phone" width="180"></a><br><b>Discount calculator</b></td>
<td align="center" valign="top" width="25%"><a href="readme-screenshots/15-invoice-number-generator.jpg"><img src="readme-screenshots/15-invoice-number-generator.jpg" alt="Invoice number generator on desktop and phone" width="180"></a><br><b>Invoice number generator</b></td>
</tr>
</table>

### Authentication

Email and password with a code sent by email, or Google.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="readme-screenshots/16-login.jpg"><img src="readme-screenshots/16-login.jpg" alt="The login page on desktop and phone" width="250"></a><br><b>Log in</b></td>
<td align="center" valign="top" width="33%"><a href="readme-screenshots/17-registration.jpg"><img src="readme-screenshots/17-registration.jpg" alt="The registration page on desktop and phone" width="250"></a><br><b>Create account</b></td>
<td align="center" valign="top" width="33%"><a href="readme-screenshots/18-forgot-password.jpg"><img src="readme-screenshots/18-forgot-password.jpg" alt="The forgot password page on desktop and phone" width="250"></a><br><b>Forgot password</b></td>
</tr>
</table>

### Dashboard

What is owed, what is overdue, GST charged and top customers, with the invoice editor and its live preview.

<a href="readme-screenshots/19-user-dashboard.jpg"><img src="readme-screenshots/19-user-dashboard.jpg" alt="The dashboard overview on desktop and phone, with amounts, charts and recent invoices" width="100%"></a>

<table>
<tr>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/20-invoice-list.jpg"><img src="readme-screenshots/20-invoice-list.jpg" alt="The invoice list on desktop and phone" width="390"></a><br><b>Invoices</b></td>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/21-new-invoice.jpg"><img src="readme-screenshots/21-new-invoice.jpg" alt="The new invoice form on desktop and phone" width="390"></a><br><b>New invoice</b></td>
</tr>
<tr>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/22-edit-invoice.jpg"><img src="readme-screenshots/22-edit-invoice.jpg" alt="The invoice editor with its live preview on desktop and phone" width="390"></a><br><b>Edit invoice</b></td>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/23-business-profile.jpg"><img src="readme-screenshots/23-business-profile.jpg" alt="The business profile on desktop and phone" width="390"></a><br><b>Business profile</b></td>
</tr>
<tr>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/26-settings.jpg"><img src="readme-screenshots/26-settings.jpg" alt="The account settings on desktop and phone" width="390"></a><br><b>Settings</b></td>
</tr>
</table>

### Billing

<table>
<tr>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/24-free-billing.jpg"><img src="readme-screenshots/24-free-billing.jpg" alt="The billing page of a Free account on desktop and phone" width="390"></a><br><b>On Free</b></td>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/25-premium-billing.jpg"><img src="readme-screenshots/25-premium-billing.jpg" alt="The billing page of a Premium account on desktop and phone" width="390"></a><br><b>On Premium</b></td>
</tr>
</table>

### Admin

Only for accounts with the admin role, which the server checks on every page and API.

<a href="readme-screenshots/27-admin-summary.jpg"><img src="readme-screenshots/27-admin-summary.jpg" alt="The admin summary on desktop and phone, with revenue, accounts and payments" width="100%"></a>

<table>
<tr>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/28-admin-users.jpg"><img src="readme-screenshots/28-admin-users.jpg" alt="The admin user list on desktop and phone" width="390"></a><br><b>Users</b></td>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/29-admin-subscriptions.jpg"><img src="readme-screenshots/29-admin-subscriptions.jpg" alt="The admin subscription list on desktop and phone" width="390"></a><br><b>Subscriptions</b></td>
</tr>
<tr>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/30-admin-payments.jpg"><img src="readme-screenshots/30-admin-payments.jpg" alt="The admin payment list on desktop and phone" width="390"></a><br><b>Payments</b></td>
<td align="center" valign="top" width="50%"><a href="readme-screenshots/31-admin-audit-log.jpg"><img src="readme-screenshots/31-admin-audit-log.jpg" alt="The admin audit log on desktop and phone" width="390"></a><br><b>Audit log</b></td>
</tr>
</table>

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

2. **Choose the first admin.** In `.env`, set `ADMIN_BOOTSTRAP_USERNAME` to a username: 4 to 32 letters, digits, dots, hyphens or underscores, starting with a letter. It is not an email address. Avoid one that is easy to guess, such as `admin`. Set `ADMIN_BOOTSTRAP_PASSWORD` to a new password of 14 to 128 characters. Write it in single quotes in place of the `""`, as in `'your password'`. `.env` drops or changes part of some passwords with `#`, quotes or `\` in them, so the command refuses one that would not be saved exactly as you wrote it.
3. **Make the account.** This needs Node 22.18 or newer.

   ```powershell
   npm run admin:bootstrap
   ```

   It saves only a hash of the password and writes the event to the audit log. It does not change `.env`.
4. **Log in.** Open your admin address and log in with the username and password. `npm run dev` notices a changed `.env` by itself; restart `npm start`.
5. **Delete the two bootstrap values.** Once that login has worked, take `ADMIN_BOOTSTRAP_USERNAME` and `ADMIN_BOOTSTRAP_PASSWORD` out of `.env`, or out of your host's settings. They did their only job in step 3, and nothing reads them again.

**An admin logs in only with the username.** For an account with an admin username, the email login, **Forgot your password?** and Google are all closed, with the same replies as for an address that has no account. Customers log in as before, with their email or Google.

**If an admin still logs in with an email** (made before usernames existed), that keeps working at `/login` until you give the account a username. First update the database, which adds one empty column and changes no account:

```powershell
npm run db:deploy
```

```powershell
npm run admin:username
```

The second command asks for the admin's email address and the new username, and asks you to confirm. It changes only the username: the password, the role, the account's data and the audit log stay, and the change is added to the log. The account is signed out everywhere. Run it again to change the username. To undo the database change, see [down.sql](prisma/migrations/20261226120000_admin_username/down.sql).

**If your address says "Torn out"** (page not found), either it does not match `ADMIN_ROUTE_SECRET`, or you are logged in with an account that is not an admin. Log out and open it again: the right address asks you to log in, a wrong one does not.

**If the admin password is lost or refused,** set a new one from the server:

```powershell
npm run admin:password
```

It asks for the admin's username, or email address, and then for the new password twice, showing nothing while you type it, so the password never reaches a file or the shell history. It changes only the password: the role, the account's data and the audit log stay, and the change is added to the log. The account is signed out everywhere. It works only for active admins, and needs Node 22.18 or newer. This is the only way to replace a lost admin password. Customers use **Forgot your password?** on the login page.

**The bootstrap works once per database.** It refuses if any admin exists, or if it has run before (even if that admin was since removed). The website never reads the two values, and no page or API makes an admin from them. The account it makes has no email address, so no mail is ever sent to it.

**The address is an extra layer, not the lock.** The username, the password and the role are. Every admin page and API checks on the server for a session whose account has the admin role. At the right address a visitor only gets a login form, and an ordinary account gets "page not found". That login works only together with the address, so an admin cannot log in while `ADMIN_ROUTE_SECRET` is blank. The address does show in an admin's browser history and in server access logs, and `next dev` keeps it in its own files in `.next/dev`. To change it, run step 1 again and restart; the old address stops working.

**More admins.** An admin can give the role under **Users**, with a username for the new admin, or remove it, but cannot change their own account. From the server, this makes an existing account an admin, which is also the way back in if every admin is gone:

```powershell
npm run admin:grant -- person@example.com their.username
```

The new admin keeps their password, which needs at least 14 characters: set a longer one with `npm run admin:password`. The command refuses addresses with no account and suspended accounts, signs the account out everywhere and is written to the audit log.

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

## Where things are

| Path | What is there |
| --- | --- |
| [src/app](src/app) | Pages and API routes |
| [src/components](src/components) | Interface components |
| [src/modules](src/modules) | Business logic: [GST](src/modules/gst), [invoices](src/modules/invoice), [PDF](src/modules/pdf), [subscriptions](src/modules/subscription), [payments](src/modules/payment), [sign-in](src/modules/auth), [admin](src/modules/admin) |
| [src/config/plans.ts](src/config/plans.ts) | What Free and Premium include |
| [prisma/schema.prisma](prisma/schema.prisma) | Database models |
| [tests](tests) | Unit, integration, API, security and browser tests |
| [.env.example](.env.example) | Every setting, explained |
