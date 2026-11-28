# Wanisa Quotations, Invoices & Receipts

A small quotation, invoice and receipt generator for **Wanisa Renovations**. It runs completely in the
browser: no server, no account, no cost. Client details never leave the device.

## What it does

- Company letterhead on every invoice: logo, name, address, phone/WhatsApp,
  email, website (and SSM number when filled in).
- Client: full name, phone, email, address.
- Services: the 7 Wanisa services, plus **Other** to type any custom service.
  Each line has details (optional), quantity and price in RM.
- **Download PDF** creates an A4 invoice, for example
  `Invoice-WR-INV-2026-0001-Nur-Aisyah-binti-Ahmad.pdf`. **Preview** opens it first.
- **Quotation, invoice or receipt:** a switch at the top. Each has its own wording and its own
  number series, counting up automatically:

  | | Quotation | Invoice | Receipt |
  |---|---|---|---|
  | Number | `WR-QUO-2026-0001` | `WR-INV-2026-0001` | `WR-RCP-2026-0001` |
  | Customer box | PREPARED FOR | CUSTOMER DETAILS | RECEIVED FROM |
  | Total | TOTAL QUOTED | TOTAL | TOTAL PAID |
  | Third fact | Valid until (date + 30 days) | Payment method | Payment method |
  | Bottom | Terms + customer acceptance box (name, signature, date) | Payment method: Cash | Payment received in full by cash. |

  The last choice is remembered. All next numbers, the quotation validity (days) and the
  quotation terms can be changed in Company details.
- **Quotation → invoice → receipt:** switching type keeps the customer, the items and the
  notes; only the number moves to that type's series. So when a customer accepts a
  quotation, click **Invoice** and download; after payment, click **Receipt**.
- **My price list:** your own jobs and materials with your usual price, details and unit
  (for example *Floor tiling (labour), RM 6.50 / sq ft*). They appear under
  **My price list** in every Service dropdown and fill in the line for you. Add them with
  the **Price list** button, or choose **Other** on a line and press
  **Save to my price list**. **Export / Import** moves the list to another device as a
  small `.json` file.
- **Unit** per line (pcs, point, sq ft, m², lot, job, day…), printed next to the quantity.
- **No records:** client details are never saved, on the device or online. They exist
  only in the open form and in the PDF you download. Closing or reloading a filled-in
  form asks for confirmation first.

## How to use it

1. Open `index.html` (double-click on a laptop, or the hosted link on a phone).
2. The first time, click **Company details** and fill in the full address,
   SSM number and (optional) bank details. They are saved on that
   device and printed on every invoice.
3. Fill in the client and services; the total is calculated as you type.
4. Click **Download PDF**, then send the PDF to the client on WhatsApp or email.
5. **New invoice** clears the form and moves to the next number.

The only things the browser remembers are the company details, the number
counters and your price list (localStorage). Old versions also kept the last form as a draft; that is
deleted automatically when the page opens.

Company details, counters and the price list are stored per device and browser. If
you use it on two devices, set the details on both, check the numbers, and use the
price list Export / Import to copy your prices across.

## Free hosting (to use it on a phone)

The whole folder is static files, so any free static host works:

- **Netlify Drop:** open app.netlify.com/drop and drag this folder onto the page.
- **Cloudflare Pages:** Create project → Direct upload → this folder.
- **GitHub Pages:** push this folder to a public repository and turn on Pages.
  It contains no secrets; client data is never stored in it.

The page tells search engines not to list it (`noindex`).

## Files

| File | Purpose |
|---|---|
| `index.html` | the form |
| `css/style.css` | layout, Wanisa colours |
| `js/app.js` | form logic, totals, numbering, price list, PDF layout |
| `js/logo.js` | the logo, embedded so the PDF also works when opened from a file |
| `vendor/` | jsPDF 4.2.1 + jsPDF-AutoTable 5.0.9 (MIT licence) |

## Limits

- The PDF fonts cover Latin letters (with accents). Names in Chinese, Tamil or
  Jawi script cannot be printed; the form warns before creating the PDF.
- Invoices are not stored as a history: keep the PDFs (for example in a
  Google Drive folder) as your record.
