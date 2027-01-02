# Bella Roog BTQ — Fabric inventory & suppliers

Design for the boutique's fabric stock and supplier tracking.

- Website: https://ruqaihalzaid-btq.github.io/bella-roog-inventry-and-sublaiers/
- Working app (Next.js): https://claude.ai/artifact/YPTGio6UFTAQJf27SKR8Kx
- Design canvas: https://claude.ai/artifact/BSGjnvz5vCzvKvnp5oQoGi

## The app

A Next.js app (static export). Switch between **Admin** and **User 1–3** at the top.

- Two sales branches: **Kuwait (KD)** and **Bahrain (BD)**. Each has its own fabric stock.
  Each input user belongs to one branch and only sees that branch. The admin switches between
  branches at the top, and moves people between branches on the Team page.
- **Sales:** input users record sales in their branch's currency (3 decimals, fils). The admin's
  **Sales** page shows today, this month and last month for each branch, never added together.
- **Prices** per metre or spool, with a price-tag icon: **sale price** (staff in that branch see it)
  and **supplier price** (admin only; kept in its own table that staff cannot read).
- **Barcodes:** every fabric gets its own EAN-13 barcode when it is added (issued by the database,
  never changed; numbers start with 21 for Kuwait and 22 for Bahrain). The admin prints labels from
  Inventory (all, filtered, or one fabric). Scan with a USB/Bluetooth scanner or type the number into
  the search box, or on staff phones use the scan field (and the camera button where the phone supports it).
- **Units:** each fabric's stock is counted in metres, yards or spools; totals of different units are never added.
- **Fabric types:** the admin creates and deletes them (**Edit types** on Inventory). One in use can't be deleted.
- **Suppliers:** the admin adds and edits suppliers with a contact person, telephone number, email
  (tap to call or write) and address, on the Suppliers page or while adding a fabric (**New supplier**). Only the admin can see them. A supplier that still has fabrics can't be removed.
- **Export file:** the admin saves all fabrics (both branches, with stock, prices, barcode and supplier)
  from Inventory, and all suppliers from Suppliers, as CSV files for Excel or Google Sheets. Each row has
  an `id` that never changes and `supplier_id` links the two files, so another app can import them.
- **Fabric photos:** in Add fabric and Edit, the admin adds, changes or removes a photo of the fabric. It is
  shrunk to 800 px (which also drops hidden details such as location) and kept in private storage; staff see
  the photos of their own branch only. In the export file, `has_photo` says whether a fabric has one.
- **Languages:** every page works in English and Arabic (right to left), with the **العربية / English** button at the
  top; the choice is remembered on that device. Staff entry wording is in `components/Entry.tsx`, everything else in
  `lib/ar.ts` (the key is the English wording). `tests/arabic.test.mjs` fails if new wording has no Arabic.
- **Sub-admins:** on Team, the admin (and nobody else) taps **Make sub-admin** on an input user. In their own branch a
  sub-admin does what an input user does, and also: fabric photos, reorder levels and suppliers of fabrics, approving
  entries (never their own), suppliers, contacts and orders, new passwords for that branch's input users, and a backup
  of what they can see. Supplier prices, sales totals, new users, suggestions, types and direct fabric changes stay
  with the admin. The rules are in `supabase/schema.sql` (`is_sub`, `can_manage_fabric`).
- **Calendar:** everyone with access sees the exhibitions (dates, place, booth, staff, notes) and shares a task list for each
  one. The admin and sub-admins add, edit and delete exhibitions; staff add tasks and tick them off. It warns when
  exhibitions are on the same days, and every other page shows a reminder from 2 days before one starts. The dates are in the database only, never in this repository.
- **New users:** everyone who signs up waits on Team, under **Waiting for your approval**, together with what staff
  send. The admin picks their branch and taps **Approve** or **Reject**. Rejected people see nothing; the admin can
  still give them access later. A banner on every admin page says when something is waiting.
- **Backup:** on Team, the admin taps **Back up everything** once a week. It saves one .zip with all tables of
  both branches (Excel files plus `backup.json`, an exact copy) and the photos. Passwords and recovery codes are
  never in it. `supabase/restore.sql` puts back missing rows from `backup.json` without changing existing ones.
- **Merchant clients:** on Clients (admin only), businesses that buy in bulk, with their contacts. A **bulk receipt** lists
  the materials, quantities and agreed prices; saving it takes the fabric off the stock and adds the total to the sales.
  Payments can come later. A receipt can be printed, or cancelled (the stock comes back and the sale is removed).
- **Refund or exchange:** on Sales (admin) or New entry > Sale (staff). A refund takes the money off the sales total; an
  exchange counts only the price difference. Fabric that comes back is added to the stock and fabric taken instead is
  taken off: straight away for the admin, after approval for everyone else.
- **Vendor receipt:** on Inventory or Suppliers, the admin photographs a supplier's receipt (English or Arabic). It fills in each
  fabric's barcode, description, colour, metres or yards and supplier price, checks quantity × price against the
  printed amounts, and shows everything for checking before saving. A supplier's valid barcode is kept; a fabric whose
  barcode is already in the branch gets more stock instead of a second entry.
- **Photo reader:** in Add supplier, **Read business card** fills in the name, contact person, phone,
  email and place. In Add fabric (and New fabric for input users), **Read fabric label** fills in the
  type, name, colour and metres. It reads printed English and Arabic text; it cannot tell a fabric's type
  from the cloth itself. Photos are read on the device and are never uploaded or saved. Always check
  the details before saving. The first use downloads about 9 MB.
- Input users record fabric used or received (English or Arabic) and see stock left.
- Input users can also **suggest a new fabric** or **a change to a fabric** (name, colour, type,
  swatch, stock). Nothing changes until the admin approves it on the Team page; when approving a
  new fabric the admin picks its supplier and reorder level. Rejected suggestions change nothing.
- The admin approves or rejects entries (approving updates stock), adds fabrics and edits everything about them
  (English and Arabic names, colour, type, supplier, stock, prices, photo; the barcode never changes),
  creates purchase orders and marks them received.
- With the shared database connected, everyone signs in with their **mobile number and a password**
  and sees the same live data. **Forgot password** works without
  the admin: everyone gets a private recovery code (shown once when they first sign in, or from
  **Recovery code** at the top), and sets a new password with it. Each code works once. Without a code,
  the admin can set a new password on the Team page (**Set new password**).
  Without it, the site is a demo and data stays in each browser.

## Guide videos (`guide/`)

`Bella-Roog-guide-English.mp4` and `Bella-Roog-guide-Arabic.mp4` show how to add a user and use the website
(made-up names only). `guide/source/` has the screens (`img/` English, `img-ar/` Arabic),
the words (`scenes.json`), the made-up data used for filming (`film.js`) and the program that makes them (`make.sh`).

## Shared database and sign-in (Supabase)

Without these settings the website runs as a demo (data stays in each browser).
To connect it (the database project is `bella-roog-fabric-stock`; steps 1 and 2 are already done there):

1. Create a free project at https://supabase.com.
2. In the project: **SQL Editor > New query**, paste all of `supabase/schema.sql`, press **Run**.
3. **Authentication > Sign In / Providers > Email**: turn **off** “Confirm email”, then Save.
   People sign in with a mobile number, so there is no email to confirm. (Text-message codes are not
   needed and not used.)
4. **Authentication > URL Configuration**: set **Site URL** to
   `https://ruqaihalzaid-btq.github.io/bella-roog-inventry-and-sublaiers/` and add it under **Redirect URLs**.
5. **Settings > API**: copy the **Project URL** and the **anon public** key, then run:
   ```bash
   ~/.local/bin/gh variable set SUPABASE_URL --repo ruqaihalzaid-btq/bella-roog-inventry-and-sublaiers
   ~/.local/bin/gh variable set SUPABASE_ANON_KEY --repo ruqaihalzaid-btq/bella-roog-inventry-and-sublaiers
   ~/.local/bin/gh workflow run "Deploy website" --repo ruqaihalzaid-btq/bella-roog-inventry-and-sublaiers
   ```
   If you already ran `schema.sql` before, run it again after updating: it is safe to rerun.
6. **Set the first admin.** Open the website and create your account with your mobile number.
   It waits for access, like everyone's. Then in Supabase open **SQL Editor > New query**, paste this
   with your number (country code, digits only), and press **Run**:

   ```sql
   update public.profiles set role = 'admin' where phone = '96551234567';
   ```

   Signing up never makes anyone the admin, because the website is public.
   After that the admin approves or rejects each new user on the Team page.

**If the admin forgets their own password and has no recovery code:** in Supabase open **SQL Editor > New query**, paste this
with your new password and your number (country code, digits only), and press **Run**:

```sql
update auth.users
set encrypted_password = extensions.crypt('your-new-password', extensions.gen_salt('bf'))
where email = '96551234567@ruqaihalzaid-btq.github.io';
```

Who can do what is enforced by the database rules in `supabase/schema.sql`, not only by the screens.
For local development put the same two values in `.env.local` as
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static site in out/
npm test         # all checks (photo text and database rules)
npm run test:db  # checks the database rules on a real Postgres (no Supabase needed)
```

Every push to `main` rebuilds and publishes the website (`.github/workflows/deploy.yml`, GitHub Pages).

A copy can also run on Vercel (`vercel.json`). It needs `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel's Environment Variables; without them the build stops
(`scripts/check-settings.mjs`), so it can never become a demo by mistake. Both copies use the same database.

`scripts/ocr-files.mjs` copies the photo reader (Tesseract) into `public/ocr` before each build.
`scripts/relative-paths.mjs` runs after the build so the site works from any folder
(it renames `_next` to `assets`, which the artifact host requires).

Code: `app/` (layout, styles), `components/` (screens), `lib/` (sample data and state).

## Design screens (`design/`)
- `Main.dc.html` — Fabric inventory (admin, laptop/tablet/phone)
- `Suppliers.dc.html` — Suppliers and reorder alert (admin)
- `Team.dc.html` — Team & access: 1 admin, 3 input-only users
- `StaffEntry.dc.html` — Input user phone screen (English)
- `StaffEntryAr.dc.html` — Input user phone screen (Arabic, right to left)
- `Phone*.dc.html`, `TabletInventory.dc.html` — device previews
- `canvas.json` — canvas layout

## Roles
- **Admin:** full access — stock, costs, suppliers, orders, team.
- **Input users (3):** record fabric used / received and see stock left. No costs, no editing.

## Brand
Black #0A0A0A · Ivory #F4EFE6 · Burgundy #8B1A1A · Taupe #5F5A52 · Sand #D8D0C3. Logo in `assets/`. `assets/calendar-qr.png` is the QR code that opens the Calendar page.

Placeholders in [brackets] (names, suppliers, prices, dates) still need real values.
