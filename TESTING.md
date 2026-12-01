# Testing iPhoniq

Two kinds of testing: the **automated tests** (52 checks of every business rule, run in a minute or two) and a **hands-on checklist** for you and the client to try on the real site.

## Automated tests

```bash
npm test
```

They run against a fresh in-memory Postgres, the same engine the app uses, so they test the real SQL and rules. What they cover:

| Area | What's checked |
| --- | --- |
| IMEI | 15 digits, check digit catches typos, spaces/dashes cleaned |
| Phone rules | price never below cost (equal is OK); pre-owned needs grade, condition, age, battery (iPhone); grade B/C needs a remark; IMEI 2 valid and different; battery 1–100; sealed is always full kit |
| Adding stock | supplier + purchase + phones + payment saved together; codes P-0001, P-0002…; duplicate IMEI refused (also as IMEI 2, also twice in one list); a bad phone saves **nothing**; walk-in seller needs mobile and ID; paying more than the total refused |
| Selling | bill IQ-0001; same phone can't be sold twice or put on a bill twice; **staff and manager can't sell below cost, even by forcing it**; owner can, and the bill records it; error never shows the buying price; locked / unchecked pre-owned phones blocked; a failed sale changes nothing; dealer bill with part payment, overpaying refused |
| Returns | phone back in stock, refund limits, bill value and paid amount adjust, phone can be resold |
| Editing | sold phone's IMEI and cost locked; history never writes the buying price; can't take another phone's IMEI |
| Who sees what | staff get no buying prices, suppliers, purchases, activity, staff list. **Supplier names are also removed from phone history** (a leak the tests found and that's now fixed) |
| Staff & settings | PIN must be 4 digits; owner can't demote or switch off themselves; bill prefix cleaned |
| Import & go-live | one purchase per supplier in the sheet; existing suppliers reused; START needed to clear sample data; staff kept |
| Sample data | every sold phone is on a bill, nothing in stock is under cost, totals add up, all IMEIs unique |

Also checked on the live site: with no login, `/api/snapshot` returns nothing; a forged login cookie is rejected; a made-up bill link shows "Bill not found"; Supabase's public API can't read the tables.

## Hands-on checklist

Site: **https://iphoniq.vercel.app**. Sample PINs: owner 1111, manager 2222, staff 3333.
Tick each one. If something feels wrong or slow, note the screen and what you did.

### As the owner (1111)
- [ ] **Home**: today's sales, this month, stock, money to collect/pay all show numbers. Hover a bar in the 14-day chart.
- [ ] **Add stock → existing supplier**: add a **sealed** iPhone. Use IMEI `490154203237518`; for more test phones, see "Test IMEIs" below.
- [ ] Try the same IMEI again: it should refuse.
- [ ] Change one digit of an IMEI: it should say "not valid, check for a typo".
- [ ] Add a **pre-owned** phone, grade **B**, no remark: it should ask "why B?". Add the remark, tick Find My + Sanchar Saathi, set prices, save.
- [ ] Put the selling price **below** the buying price: it should refuse.
- [ ] Add **three of the same model**: after the first, only the IMEI should clear.
- [ ] **Add stock → walk-in seller** (trade-in): it should require mobile + ID.
- [ ] **Sell**: type the last 5 digits of a phone you added and press Enter. Pick a customer, make the bill. The bill opens.
- [ ] **Share on WhatsApp** from the bill: WhatsApp opens with the link. Open the link on another phone: the bill shows, **with no buying price**.
- [ ] **Sell to a business (B2B)**: 3 phones on one bill, create a new business, pay part now. Then **Bills → Money pending**, open it, receive the rest.
- [ ] **Sell below cost** as owner: tick "allow it". The bill shows "below cost allowed by Owner".
- [ ] **Stock**: open a sold phone → "Customer returned it" → it's back in stock and the bill shows "Returned".
- [ ] **Reports**: This month → Who bought / By model / Each phone → Excel download opens in Excel.
- [ ] **Suppliers**: open one with a pending amount → record a payment.
- [ ] **Staff**: change a PIN, log out, log in with the new one.
- [ ] **Settings**: change shop name / bill note → open any bill and see it.

### As staff (3333)
- [ ] Only **Sell, Stock, Bills** in the menu. Typing `/` + `reports` or `suppliers` in the address bar shows "not part of your login".
- [ ] Stock and phone panel show **no buying price and no supplier**; phone history says "Added to stock".
- [ ] On Sell, staff can change the price only **within the range** (lowest price → selling price). Going lower says "the lowest price for this phone is ₹X".
- [ ] No **Money** page, no expenses, no account balances.
- [ ] A pre-owned phone without the checks says "Can't sell yet".

### On a phone (not a laptop)
- [ ] Log in, bottom menu works, the Sell search is easy to type in.
- [ ] **Scan** button (use the https site, not a local http:// address): allow the camera, point at a phone box sticker.
  - Point at the **serial** or **UPC/EAN** barcode first: it should stay open and say which barcode that was.
  - Point at the barcode labelled **IMEI**: it should close and add the phone (Sell) or fill the IMEI (Add stock).
  - In a dim spot, try the **Light** button (Android). Try **Or type the IMEI** with one digit wrong: it should say "typo".
- [ ] Open a bill and share it on WhatsApp.

### Two people at once
- [ ] Two devices, both on Sell, both add the **same phone**, both press Make bill together. One should succeed; the other should get "already sold".

### Test IMEIs (valid, not real phones)
`490154203237518`, `356938035643809`, `353456789012348`, `356789012345672`, `352099001761481`.
Need more? Any 15 digits that pass the check work. The app tells you when one doesn't.

### Excel import (the client's sheet)
- [ ] **Import Excel → Download the sheet layout**: it opens with the client's columns and a "How to fill" tab.
- [ ] Upload the client's sheet. Step 2 should show each column with the right meaning (Variant → Storage, BH → Battery health, Remarks → Box / accessories, Condition remarks → Condition remark, Sl.no → Don't use). Change one dropdown and see the preview update.
- [ ] Step 3 splits rows into **Ready**, **Need details** and **Can't come in**. "Row N" matches the row number in Excel.
- [ ] Bring them in. **Stock → Needs details** lists the incomplete phones with what's missing. Selling one says "Details missing".
- [ ] Open one → Edit → fill in part of it → Save: it saves, still "can't sell". Fill in the rest → it's sellable, and history says "all details filled in ✓".
- [ ] The Dashboard shows one line "N phones need details" with a Fill in button.

### Client review round (Dec 2026)
- [ ] **Sell**: the keyboard doesn't pop up on a phone; brand chips filter the tiles; pick **Sold by** and **Shop warranty**.
- [ ] **Split payment**: ₹20,000 Shop UPI + ₹30,000 Shop bank on a ₹56,000 phone → "₹6,000 pending". The bill shows each line as "UPI → Shop UPI", Total received and **Balance due ₹6,000**.
- [ ] On that bill, **Receive payment** ₹6,000 → a third payment line appears and the bill says **Fully paid**. Add more than one payment on a dealer bill the same way.
- [ ] **Send payment reminder** (bill, Bills → Money pending, Dashboard): opens WhatsApp with the amount; the count "reminded 1×" goes up.
- [ ] **Return a phone from a B2B bill** that was only part paid: the refund box can't go above "can refund up to"; the bill strikes the phone through and shows Less returns / Net invoice value.
- [ ] **Add stock**: supplier mobile is optional; split the payment across accounts; "Pay the rest within" goes up to 12 months.
- [ ] **Money** (owner/manager): each account's balance and in/out this month; add an expense (salary, rent…) and see it in the ledger and the profit-after-expenses figure. Owner can add a partner account with an opening balance.
- [ ] **Reports**: Month by month (12 months), Top buyers, Top salesmen, Best sellers with B2B · B2C.
- [ ] **Dashboard**: 12-month chart, "to remind" and "warranty ending" alerts, top salesmen.
- [ ] **Stock → Export Excel**: choose columns. "Shop sheet layout" exports in the import layout, so it can be edited and imported again. "Price list for dealers" has no buying price.
- [ ] On a phone, no page is wider than the screen (no zooming out), and the search box looks clean.
- [ ] On an iPhone, tapping any text box does not zoom the page in.

### Production round
- [ ] **Add more phones to a bill**: open a dealer bill → **Add more phones** → Sell opens as "Add to IQ-00xx" with the buyer fixed → add 2 phones → the same bill now lists them with "Added <date>", the total and balance due go up, and the old WhatsApp link shows the new bill.
- [ ] A phone that was returned from a bill can't be added back to that bill (make a new bill for it).
- [ ] **Wrong PIN**: it says how many tries are left; after 5 wrong the login is locked for 15 minutes. The owner setting a new PIN on Staff unlocks it.
- [ ] **Add to home screen** (phone browser menu): the iPhoniq icon appears and opens full screen.
- [ ] A broken link like `/abc` shows "Page not found" with a way back.

### When testing is done
Log in as owner → **Import Excel** → type START → this clears all test and sample data. Staff and PINs stay.
