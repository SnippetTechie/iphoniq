# iPhoniq: stock system plan (v1)

The client is a phone dealer in Bengaluru (iPhones mainly, plus Android, e.g. Pixel 6A). They sell to other shops and dealers (B2B) and to walk-in customers (B2C), and they buy from suppliers, from the market and through trade-ins.

**The one rule behind every phone: we track it by its IMEI, one phone at a time.**

This plan is built on what the client said in the meeting (Recording 13), what we showed him from the S.A Computers system, and research into how Indian phone shops work and what they legally have to do. It is a smaller version of S.A Computers made for phones. It reuses the same stack, the same login style and the same role rules, so most of the base already exists.

---

## 1. What the client actually asked for

These come from the meeting. Each item notes what he said, roughly where in the recording, and what the system will do about it.

| # | He said | What we build |
|---|---|---|
| 1 | Phones come in four kinds: **Sealed, Seal open (non-activated), Activated (unused, "ACT is fine"), Pre-owned (used)** | A required **Status** field with exactly these 4 values. Buyers think in these words, so we show them on every screen |
| 2 | "Some devices are only device: no box, no charger" | A **Contents** field: *Full kit (box + accessories)* / *Box only* / *Device only*. Sealed phones are always full kit |
| 3 | For pre-owned: "how many months old, age of the device" | **Device age** (months, or the purchase/activation date so the age works itself out), plus **warranty left** (date) |
| 4 | "I want one more column: what is the condition", e.g. flawless, mint, light scratch, dent, average, below average | **Condition** picked from a short list, plus a short **condition note** (e.g. "light scratch on back, screen clean") |
| 5 | The ratings A/B/C are fine, but "after the rating you have to give a remark: why that rating". A "B" doesn't tell you whether the scratch is on the screen or the back | **Grade A/B/C** (internal), and the condition note is **required** whenever the grade is B or C. The grade is not shown on what customers see |
| 6 | Battery health (his example: iPhone 15 Blue, 80%) | **Battery health %** (required for pre-owned iPhones) |
| 7 | Search by the **last 5 digits** of the IMEI and see everything: model, colour, battery, cost, selling price, supplier | One search box everywhere (sale screen, stock list). Typing 4–5 digits matches the end of the IMEI and opens that phone at once. Camera barcode scan too |
| 8 | Inward: where each phone came from ("1 from A, 5 from B, 10 from C"), and whether we've paid that supplier | A **Purchase entry (Inward)** with the supplier, date, phones and amount, and a **Paid / Pending / Part-paid** status with payment records |
| 9 | Outward: **B2B** (company name, contact person, mobile, area/city) and **B2C** (name, mobile, area). "Select from existing **or create new**" right inside the sale | A sale screen with a buyer picker: search existing buyers or create one inline. B2B and B2C have their own short forms |
| 10 | "Between the 1st and 10th, who took how much stock" | A **Sales report** filtered by date range and buyer, plus a buyer history page |
| 11 | Only two prices: **buying rate and selling rate**. The selling price is set when the phone comes in. At sale time "only that price should come" | Every phone has `cost_price` and `selling_price`. Staff see the selling price only |
| 12 | "It should not go below buying" so nobody can misuse stock | **Price floor**: the server rejects any sale below the cost price, whoever enters it. The owner can still override, and the override is logged |
| 13 | Three logins: owner (everything), manager, and an outside staff member who "should not know what we are buying" or the vendor details | Roles **Owner / Manager / Staff**. Staff never receive cost price, profit or supplier names, even from the server (the same approach as S.A) |
| 14 | No GST on pre-owned, but a simple invoice he can **share** with the customer digitally | A simple bill/receipt (no GST) with a **Share** button that opens WhatsApp with the bill link. A list of the day's bills, where you tap a customer and share |
| 15 | WhatsApp automation "later" | Phase 3, a paid add-on |
| 16 | Excel upload of current stock, done on-site when the system is ready, because his sheet changes every day | An **Import from Excel** screen (columns in any order, preview, bad rows flagged). We do it at his shop on go-live day |
| 17 | Admin wants "how much I earned today, how sales are going" | An **Owner dashboard**: today's sales, profit, phones sold, stock value, money pending from buyers, money owed to suppliers |
| 18 | Trade-in: "we take this phone for 20,000 in exchange, market price is 30,000" | **Trade-in** as a purchase source (walk-in seller). It can be linked to a sale (customer gives an old phone and buys a new one) |

## 2. Things he didn't say but a phone shop needs (from research)

These are cheap to build now and painful to add later. The ones marked ⚖️ protect him legally.

- **No duplicate IMEIs.** The same IMEI can never be in stock twice. Indian mobile-shop software treats this as a basic feature.
- **IMEI check digit.** A 15-digit IMEI has a built-in check digit (Luhn), so we catch typos the moment they're entered.
- **IMEI 2.** Most phones have two IMEIs. We store both, and search finds either one.
- ⚖️ **Seller ID for used phones.** District orders in India (e.g. Gujarat) require dealers to keep a register of who they bought each used phone from, with an ID document. Stolen phones being resold is a known DoT problem, and tampering with an IMEI can bring up to 3 years in jail or a ₹50 lakh fine. For trade-ins and walk-in sellers we take name, phone and ID type/number, plus an optional photo of the ID. This is his "used phone purchase register" if police ever ask.
- ⚖️ **Blacklist check.** A tick box, "Checked on Sanchar Saathi / CEIR: clean", with a link to the government check. Required before a pre-owned phone can be marked ready.
- **iPhone lock status.** "Find My / iCloud off" (Android: "Google account removed"). A locked phone is unsellable, so this should be a required tick for pre-owned phones.
- **Model details as fields:** brand, model, storage, colour (and RAM for Android). This lets stock be counted like "iPhone 15 · 128GB · Blue: 7 in stock".
- **Phone life stages:** *In stock → Reserved (on hold for a buyer) → Sold → Returned*, plus *In repair*. Every change is recorded with who made it and when.
- **Returns.** A sold phone can come back: refund amount and reason, and it returns to stock.
- **Activity log.** Who added, edited, sold or changed a price. This is the "nobody can misuse stock" promise, made visible.
- **Aging stock.** A list of phones sitting more than 30/60 days, because phone prices fall every month.

## 3. Screens

| Screen | Who | What it does |
|---|---|---|
| Login | everyone | Pick your name, enter a 4-digit PIN (the same style as S.A) |
| **Home / Dashboard** | Owner, Manager | Today's and this month's sales and profit, phones in stock and stock value, buyers who owe money, suppliers we owe, old stock |
| **Search / Stock** | everyone | The IMEI search (last 4–5 digits), filters by status, model, condition and location. Excel download (owner/manager) |
| **Phone page** | everyone (cost hidden for Staff) | Every field for the phone, its history and its sale. Edit condition and price (price for owner/manager) |
| **Add stock (Inward)** | Owner, Manager | Pick or create a supplier, then add phones one by one (scan or type the IMEI) or paste/upload an Excel sheet. Set the buying and selling price for each |
| **Trade-in** | Owner, Manager (Staff optional) | Buy a phone from a customer: seller details with ID, condition checks, the price paid |
| **Sell (Outward)** | everyone | Search the IMEI, the phone appears with its selling price, pick or create a B2B/B2C buyer, choose payment mode (cash/UPI/card/credit), done, then share the bill on WhatsApp |
| **Bills** | everyone | Bills by date, tap to view, print or share |
| **Buyers** | Owner, Manager | B2B and B2C buyers, what each one bought and what they owe, record payments |
| **Suppliers** | Owner, Manager | Every supplier, what we bought, what we owe, record payments |
| **Reports** | Owner, Manager | Sales by date range, buyer, model and staff member. Profit by phone and by purchase. Excel export |
| **Import** | Owner | First-day upload of the current Excel sheet |
| **Staff & Settings** | Owner | Add staff, set roles and PINs, switch access off. Shop name, address, bill footer, warranty text |

## 4. Who sees what

| | Owner | Manager | Staff |
|---|---|---|---|
| Search stock, see selling price | ✅ | ✅ | ✅ |
| Sell, make bills, share | ✅ | ✅ | ✅ |
| See **buying price / profit** | ✅ | ✅ | ❌ |
| See **supplier names and details** | ✅ | ✅ | ❌ |
| Add stock, set prices | ✅ | ✅ | ❌ |
| Sell below cost (override) | ✅ | ❌ | ❌ |
| Dashboard, reports, payments | ✅ | ✅ | ❌ |
| Staff, PINs, settings, import | ✅ | ❌ | ❌ |

These are checked **on the server** for every action, not just hidden in the menu. Whether the manager can see costs is a question for the client (he said "okay, no problem" in the meeting). The default above says yes, and it's one line to change.

## 5. Data model (Supabase Postgres)

```
staff        id, name, role(owner|manager|staff), pin_hash, active
settings     key, value                         -- shop name, bill footer, etc.

suppliers    id, name, kind(dealer|market|walk_in), contact_person, phone, city,
             id_type, id_number, id_photo_url, notes
purchases    id, code(P-0001), supplier_id, date, bill_no, total_cost,
             paid_status(pending|part|paid), due_date, note, created_by
supplier_payments  id, purchase_id, amount, mode, date, note, by

phones       id, imei1 (unique), imei2 (unique, nullable), purchase_id,
             brand, model, storage_gb, ram_gb, colour, region,
             status(sealed|seal_open|activated|pre_owned),
             contents(full_kit|box_only|device_only),
             grade(A|B|C, nullable), condition(flawless|mint|light_scratches|
             scratches|dent|average|below_average), condition_note,
             battery_health, device_age_months, activation_date, warranty_until,
             lock_off(bool), blacklist_checked(bool),
             cost_price, selling_price,
             stage(in_stock|reserved|in_repair|sold|returned),
             location(shop|godown), added_at, updated_at, added_by
phone_events id, phone_id, at, by, kind, text   -- full history

buyers       id, kind(b2b|b2c), name, company_name, contact_person, phone, area_city,
             gstin(optional), notes
sales        id, code(S-0001), phone_id, buyer_id, price, mode(cash|upi|card|credit),
             paid_status, sold_by, at, below_cost_override_by, tradein_phone_id
buyer_payments id, buyer_id, sale_id, amount, mode, date, note, by
bills        id, number(IQ/26-27/0001), sale_ids[], public_token, created_at
returns      id, sale_id, phone_id, reason, refund, at, by
activity     id, at, by, kind, text
```

Rules enforced in the database or the server layer:
- `imei1` and `imei2` are unique across the whole table (no duplicates, ever).
- `sales.price >= phones.cost_price` unless the owner overrides, and the override is stored.
- B/C grade means `condition_note` is required. Pre-owned means battery (for iPhones), the lock check and the blacklist check are required before a sale.
- Row Level Security is on for every table, and only our server talks to the DB (as in S.A). Bill share links use a random `public_token`, so customers can open their own bill and nothing else.

## 6. Tech

Reuse the **S.A Computers** stack, because it's proven and it's ours:
- **Next.js 16 + React 19 + Tailwind**, hosted on **Vercel** (free tier)
- **Supabase Postgres** (project `jpmzfwmyyqhgsntrinnu`), with server-side access only
- PIN login with signed cookies, and the roles table (copied from S.A `roles.ts` and trimmed to 3 roles)
- `xlsx` for import/export, `@zxing` for camera barcode/IMEI scan
- Mobile-first, because staff will use it on phones at the counter
- Code in GitHub `ShoaebMalik19/inventor-iphoniq` (currently empty)

## 7. Phases (he pays per feature, so v1 is tight)

### Phase 1: the base system (the agreed price)
Everything he asked for in the meeting:
1. Login, the 3 roles and staff management
2. Add stock (single phone + Excel) with suppliers and purchases
3. Phone fields: status, contents, grade + remark, condition, battery, age, both prices
4. Last-5-digit IMEI search and the phone page
5. Sell to B2B/B2C with an inline buyer picker, and the price floor
6. A simple bill with a WhatsApp share link
7. Supplier pending/paid and buyer pending/paid with payment records
8. Owner dashboard (today/month sales and profit, stock value, money owed both ways)
9. Sales report by date range and buyer, with Excel export
10. First-day Excel import of his current stock
11. Activity log, and no-duplicate IMEI plus check-digit validation

> Small and mostly free to include in Phase 1 (they protect us and him): seller ID on trade-ins, lock/blacklist ticks, returns. If he wants v1 smaller, **returns** can move to Phase 2.

### Phase 2: paid add-ons (offer each one separately)
- **Trade-in linked to a sale** (exchange: the old phone's value is taken off the new phone's price)
- **Reserve / hold** a phone for a buyer, with an expiry
- **Barcode labels** with IMEI and price for each phone
- **Stock by model** ("iPhone 15 128GB Blue × 7") and an **old-stock alert**
- **Staff performance** (who sold what, sales per staff member)
- **Price list share**: send selected stock with selling prices to dealers on WhatsApp (he mentioned sending lists to dealers)
- **Godown / shop transfers**
- **Repairs** (in repair, repair cost added to the phone's cost)

### Phase 3: bigger add-ons
- **WhatsApp automation** (bill sent automatically after a sale; WhatsApp Business API, with ongoing per-message cost)
- **Accounting** (expenses, cash book, daily closing). Sahil was mentioned for this
- **GST invoices** for new or sealed phones if he ever needs them (S.A already has the GST code: margin scheme and normal)
- **AI helpers** (suggested selling price from past sales, smart search)

## 8. Questions to ask the client before we start

1. **Status meaning:** is "Activated" always unused, and are all "Pre-owned" phones used? Is "seal open" ever used at all?
2. **Manager costs:** should the manager see buying prices and supplier names?
3. **Price floor:** should a sale at exactly the cost price be allowed (he said "equal or more", so yes)? Should the owner be able to override it at all?
4. **Selling price:** is it set per phone, or should the same model/condition share one price that he updates daily?
5. **Payment modes** he takes: cash, UPI, card, credit (pay later)? Do B2B dealers buy on credit?
6. **Bill:** what goes on it (shop name, address, phone, warranty days, terms)? Does he have a logo?
7. **Locations:** one shop, or a shop and a godown?
8. **Seller ID:** is he OK with us asking trade-in sellers for an ID (we recommend yes, for police records)?
9. **His Excel sheet:** can we get one old copy now (even outdated) just to see the column names, so the import is ready on day one?
10. Brands: iPhone only, or Samsung/Pixel/OnePlus too? (This changes which fields are required.)

## 9. Build order (about 2–3 weeks part-time for Phase 1)

1. Repo setup (Next.js), Supabase connection, schema and seed sample data, PIN login and roles
2. Suppliers, purchases, add phone and Excel add, with duplicate and check-digit rules
3. IMEI search and the phone page, with cost hidden for Staff
4. Sell flow: buyer picker, price floor, payment, bill and share link
5. Payments both ways and the dashboard
6. Reports and Excel export, then the import screen
7. Activity log, polish on phone screens, deploy to Vercel
8. Go-live at the shop: import his sheet, set PINs, train staff (this is when he gives his system and internet)

## Sources (research)
- [Gofrugal: mobile shop billing software](https://www.gofrugal.com/retail/electronics-pos/mobile-shop-billing-software.html), [myBillBook](https://mybillbook.in/s/mobile-shop-billing-software/), [BUSY mobile store](https://busy.in/mobile-store), [GimBooks 2026 comparison](https://www.gimbooks.com/blog/best-mobile-shop-billing-software-india/): what Indian phone-shop software includes (IMEI-wise stock, duplicate IMEI blocking, exchange)
- [NSYS Group: inventory for used devices](https://nsysgroup.com/blog/what-is-an-inventory-management-system-and-how-does-it-work/): IMEI used for blacklist/lock status and grading
- [Anand district order on used phone registers](https://anand.nic.in/?p=27680): dealers record seller and buyer details and ID for used phones
- [DoT caution to resellers on IMEI](https://sancharsaathi.gov.in/SancharSaathiDocuments/ImportantDocuments/Department%20of%20Telecommunications%20Cautions%20Manufacturers,%20Importers%20and%20Resellers%20about%20Mandatory%20IMEI%20Registration%20and%20Consequences%20of%20IMEI%20Tampering.pdf), [IMEI tampering penalties](https://www.freepressjournal.in/tech/imei-tampering-can-lead-to-3-years-jail-50-lakh-fine-govt-advises-sanchar-saathi-use), [TechCrunch on Sanchar Saathi](https://techcrunch.com/2025/12/02/india-plans-to-verify-and-record-every-smartphone-in-circulation)
