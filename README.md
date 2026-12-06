# Bella Roog BTQ — Fabric inventory & suppliers

Design for the boutique's fabric stock and supplier tracking.

- Website: https://ruqaihalzaid-btq.github.io/bella-roog-inventry-and-sublaiers/
- Working app (Next.js): https://claude.ai/artifact/YPTGio6UFTAQJf27SKR8Kx
- Design canvas: https://claude.ai/artifact/BSGjnvz5vCzvKvnp5oQoGi

## The app

A Next.js app (static export). Switch between **Admin** and **User 1–3** at the top.

- Input users record fabric used or received (English or Arabic) and see stock left.
- The admin approves or rejects entries (approving updates stock), adds and edits fabrics,
  creates purchase orders and marks them received.
- Data is kept in each browser only (localStorage); there is no shared database yet.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static site in out/
```

Every push to `main` rebuilds and publishes the website (`.github/workflows/deploy.yml`, GitHub Pages).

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
Black #0A0A0A · Ivory #F4EFE6 · Burgundy #8B1A1A · Taupe #5F5A52 · Sand #D8D0C3. Logo in `assets/`.

Placeholders in [brackets] (names, suppliers, prices, dates) still need real values.
