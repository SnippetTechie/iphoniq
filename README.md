# iPhoniq: phone stock system (Phase 1)

Stock, sales and bills for a phone dealer, tracking every phone by its **IMEI**.
Sealed, seal open, activated (unused) or pre-owned. Sells to businesses (B2B) and walk-in customers (B2C).
See [PLAN.md](PLAN.md) for the full plan, the reasons behind each feature, and the paid add-ons for later phases.

## Run it on your laptop (no setup)

```bash
npm install
npm run dev          # open http://localhost:3000
```

The first start creates its own database in `./.data` (a real Postgres engine, embedded) and fills it with a sample shop:
about 150 phones, a month of sales, suppliers and buyers. Log in with a sample PIN:

| Who | Role | PIN | Lands on |
| --- | --- | --- | --- |
| Owner | Everything: buying prices, suppliers, reports, staff, settings | 1111 | Home |
| Manager | Everything except staff, settings and selling below cost | 2222 | Home |
| Counter staff | Search stock, sell, bills. **Never receives buying prices or suppliers** | 3333 | Sell |

To start completely fresh, stop the app and delete the `.data` folder.

## Go live (Supabase + Vercel)

1. **Database:** in the Supabase project, open **Connect → Transaction pooler** and copy the URI (port 6543), with the database password filled in.
2. **Hosting:** on vercel.com choose *Add New → Project* and import this GitHub repo. Under *Environment Variables* add:
   - `DATABASE_URL` = the Supabase URI
   - `SESSION_SECRET` = any long random text
3. Deploy. The first visit creates the tables and the sample data, which takes a few seconds.
4. Log in as the owner and **change all three PINs** on the Staff page. Set the shop name, address and bill note in Settings.
5. On go-live day, open **Import Excel**, type START to clear the sample data, then upload the shop's current stock sheet.

Row Level Security is switched on for every table, so Supabase's public API can't read anything. Only this app's server talks to the database.
`supabase/schema.sql` has the same tables if you'd rather create them by hand in the SQL editor.
`vercel.json` pins the server to Tokyo (`hnd1`), next to the Supabase database (`ap-northeast-1`). If the database ever moves, change this region to match.

## What's inside (Phase 1)

| Screen | What it does |
| --- | --- |
| Home | Today and this month: sales, phones sold, profit. Stock value, money to collect and money owed to suppliers. Phones that can't be sold yet, phones in stock 30+ days, who did what |
| Sell | Type the **last 4–5 IMEI digits** (or scan), add one or many phones to one bill, pick or create a B2B/B2C buyer inline, take full or part payment, then **share the bill on WhatsApp** |
| Stock | Every phone, with counts by status. Search by IMEI digits or words ("15 pro blue"), filter sold/in stock, shop/godown, 30+ days. Excel download |
| Phone panel | All details, history, where it came from (owner/manager only), its bill. Edit, or record a customer return (the phone goes back to stock) |
| Add stock | Supplier (dealer, market, or walk-in seller with ID), then phones one by one. Model and prices stay filled in for the next phone. Paid now / pending, with a due date |
| Bills | Bills by day, search any bill, "money pending" filter, one-tap WhatsApp share, print. Record payments on a bill |
| Buyers | B2B and B2C buyers, what each bought and what they still owe |
| Suppliers | What you bought from each, what's still in stock, what you owe per purchase. Record payments |
| Reports | Any date range, B2B/B2C or one buyer: phones sold, sales, cost, profit. "Who bought", "By model", "Each phone". Excel export |
| Import Excel | The shop's own sheet, with columns in any order and common names understood. Shows a preview and flags bad rows before saving |
| Staff / Settings | Logins, roles and PINs. Shop name, address, bill note, bill number prefix |
| `/b/<link>` | The bill page the customer opens from WhatsApp. No login, no buying prices |

### Rules the server enforces (not just the screens)

- **One IMEI, one phone.** Duplicates are refused. IMEIs are checked with their built-in check digit, which catches most typos.
- **Selling price is never below the buying price**, either when stock is added or when it's sold. Only the owner can allow a sale below cost, and it's logged on the bill.
- **Pre-owned phones** need a grade, condition, device age and (for iPhones) battery health. **Grade B or C needs a remark saying why.**
- **A pre-owned or activated phone can't be sold** until "Find My / Google account removed" is ticked. A pre-owned phone also needs "checked on Sanchar Saathi" ticked.
- **Walk-in sellers** (trade-ins) need a mobile number and an ID, which serves as the shop's used-phone register.
- **Staff logins never receive buying prices, profit, suppliers or purchases** from the server.
- Two people can't sell the same phone at once: the rows are locked during a sale. Every change is recorded with who made it.

## How it's built

Next.js 16 + React 19 + Tailwind 4, Postgres (Supabase, or embedded PGlite on a laptop). It uses the same foundation as the S.A Computers system.

```
src/
  app/                    one folder per screen; b/[token] is the public bill
  components/             app shell, login, phone form/panel, bill, buyer picker
  lib/
    data/types.ts         the data model and the shop's words for statuses
    data/rules.ts         phone rules shared by browser and server (what's required, what blocks a sale)
    data/selectors.ts     money maths: bill paid/due, purchase paid/due, sold lines and profit, search
    data/excel.ts         import (column guessing) and export
    imei.ts               IMEI clean-up and check digit
    roles.ts              who can do what: the menu and the server use the same table
  server/
    schema.ts             tables, created automatically
    service.ts            every business rule, one transaction per action
    actions.ts            server actions: check login → check role → run → send back what changed, trimmed for the role
    repo.ts               reading data; strips costs and suppliers for staff
    seed-db.ts            sample shop
```
