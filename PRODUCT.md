# ManiKunj

ManiKunj is a multi-brand storefront, content studio, and retail workspace for Imphal. Its responsive web app keeps the black header and fluorescent green palette across screens and supports installation on iPhone and iPad.

## Local setup

```sh
npm ci
npm run dev
```

Open [localhost:8000](http://localhost:8000). The sample catalog, Studio, retail features, and preview checkout work without credentials. In this mode records are saved in this browser's IndexedDB. Prices, sizes, and store stock are samples. The local checkout records a preview order and does not accept money or schedule fulfilment.

Run `npm test`, `npm run typecheck`, and `npm run build` before shipping. Use the production build to exercise the service worker. Install the iOS app through Safari using Share, Add to Home Screen, and Open as Web App. Open Retail online before using disconnected POS.

## Shared store setup

1. Create or select a Supabase project dedicated to ManiKunj.
2. Run [schema.sql](supabase/schema.sql) once in the Supabase SQL editor. It adds the catalog, roles, sales, stock movements, work queue, customer leads, and upload policies.
3. Run [seed.sql](supabase/seed.sql), [discount-club.sql](supabase/discount-club.sql), then [retail-erp.sql](supabase/retail-erp.sql). These initialize the catalog, reward ledger and branch ERP. Existing databases can apply [storefront-update.sql](supabase/storefront-update.sql), [category-update.sql](supabase/category-update.sql) and [retail-erp.sql](supabase/retail-erp.sql) as needed. Edit or replace sample entries in Studio before opening the store for real orders.
4. Create the first staff account in Supabase Authentication, then add its user UUID to `public.retail_roles` with role `admin`. Further accounts can be assigned `manager`, `staff`, or `customer`. Users without a role default to customer.
5. Set the public project URL and publishable key using [.env.example](.env.example) locally and in Vercel environments. Set `NEXT_PUBLIC_SITE_URL` once the deployment domain is assigned. Configure the Supabase Auth Site URL and redirect URLs to match.
6. Configure approved GST rates on items and verify pricing, tax treatment, delivery coverage, and fulfilment before accepting orders.
7. To open online checkout, set `online_orders` to `true` in `manikunj_private.settings` and set `NEXT_PUBLIC_ENABLE_LIVE_CHECKOUT=true` in the production environment, then redeploy. The sample catalog starts with online orders closed.

## Routes and data

- `/` has campaigns, a ticker, brand rail, categories, search, product views, cart, checkout, customer account and lead capture.
- `/admin` is the password-only meeting preview. Hold the footer settings icon for five seconds to open its password prompt. Publish changes to the browser and open **View storefront preview** to see them.
- `/admin/live` uses the verified account and admin role. It publishes campaign, ticker, product, pricing, category, brand, coupon and footer changes using a checked catalog revision.
- Enable the meeting preview by setting the server-only `STUDIO_PREVIEW_CREDENTIAL` to the chosen password, a colon, and a random signing secret of at least 32 characters. Remove the variable and redeploy to disable preview access.
- In Studio, open **Campaigns** for per-message ticker colors and **Store details** for branch addresses, Google Maps links, hours, social icons, product stock visibility, and Discount Club settings.
- Shoppers can open the category directory from the hamburger menu or the Women, Men, Kids and Baby row directly below the hero. Parent categories include their descendants. Filters use the current selection to offer sizes, colours and fits, with price bounds and an in-stock option.
- In Studio, **Categories** adds, moves and hides branches. **Items** can create a custom subcategory right from the selected category, assign departments, and add standard or custom sizes. **Campaigns** can upload an optional MP4 alongside the images and set the ticker speed. Use **Publish changes** to share these settings with shoppers.
- Discount Club members earn one reward per qualifying paid sale. Retail can identify members by their enrolled email when recording a cash sale. Online purchases earn after a manager confirms payment. Existing rewards can be redeemed once, at their original rate. To offer an early Christmas discount, set the coupon's early-access flag, choose both dates in Store details, and publish.
- `/erp` is the staff workspace for POS, stock, procurement, consignments, staff records, planning and sales exports. For cloud offline POS, IndexedDB keeps a user-scoped queue and the same sale UUID is submitted on retry. Conflicts appear in Sync queue.
- Open **Retail ERP** from the password-only Studio to demonstrate checkout and stock entry with sample receipts. This preview keeps its transactions and stock changes in the current browser.
- On a live register, sign in and open the assigned branch while online before going offline. The main branch retains its catalog inventory. Other branches start with zero stock per SKU until a manager receives stock or imports an opening count. POS can record confirmed cash, UPI, card or other payments. The register does not process electronic payments.
- **Import & Export** accepts the first worksheet in an `.xlsx` or a CSV with up to 500 rows. Match SKU or barcode, quantity and optional category columns. Unknown SKUs go through Studio first. Choose a counted balance or a delivery and review the proposed changes. A concurrent stock change sends a stale stock count to review.
- Export a sales or stock workbook, GST CSV or an offline register file for email attachment. The register file carries receipt IDs and excludes contact and Discount Club data. Use register import to transfer unsynced receipts. Staff can see whether reports use the last shared snapshot while offline.
- `/api/catalog`, `/api/sales`, `/api/quote`, `/api/stock`, `/api/work`, `/api/leads`, and `/api/club` expose the shared backend. Supabase roles, database policies and transaction-level checks enforce access and prevent duplicate sales, repeated reward redemption, and overselling.

Checkout supports cash on delivery. Bulk campaign sending, card or UPI checkout, and automatic supplier emails require configured service providers. Studio opens individual email and WhatsApp drafts, and approved purchase requests can open a supplier email. Stock movement, sales, and work records use sample data or user-entered data until the project is connected.

## Publish

Push this repository to GitHub, import it in Vercel, choose the Next.js preset, and connect the production branch. Vercel will deploy future pushes according to that project's Git settings. Use a Vercel Preview before enabling real orders. Add Supabase configuration for a production datastore.

The included campaign and product photos are reference content for the design and seeded catalog. Sources include [campaign](https://images.unsplash.com/photo-1515886657613-9f3515b0c78f), [streetwear](https://images.unsplash.com/photo-1529139574466-a303027c1d8b), [Levi's jacket](https://levi.in/products/mens-solid-regular-fit-denim-jacket-248690163), [Levi's jeans](https://levi.in/products/mens-511-blue-slim-fit-mid-rise-jeans-004ay0002), and [Nike footwear](https://www.nike.com/t/air-force-1-07-mens-shoes-DZejrQoC/CW2288-111).

The department navigation takes inspiration from the [Uniqlo India catalog](https://www.uniqlo.com/in/en/). The [campaign film](https://www.pexels.com/video/street-fashion-photoshoot-in-urban-london-34013116/) is by Airam Dato-on on Pexels. Additional photo previews are from Pexels [shirt](https://www.pexels.com/photo/14156552/), [skirt](https://www.pexels.com/photo/18589814/), [trousers](https://www.pexels.com/photo/9489467/), [cargo pants](https://www.pexels.com/photo/20384982/), [kids' tee](https://www.pexels.com/photo/26385112/), [baby bodysuit](https://www.pexels.com/photo/7973641/) and its [detail](https://www.pexels.com/photo/7973646/), [sandals](https://www.pexels.com/photo/8528926/), and [belt](https://www.pexels.com/photo/35392733/). Preview items are excluded from POS stock and checkout.
