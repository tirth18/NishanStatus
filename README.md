# Nishan Status Society Billing Software

**નિશાન સ્ટેટસ (રાણીપ) સર્વીસ કો.ઓ.હા.સો.લી — New Ranip, Ahmedabad**

A **Zero-Database, Direct-Access, Vercel-Ready** Society Maintenance & Water Billing web application built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS**.

- **No Database Required** (no PostgreSQL, no Neon/Supabase, no Prisma setup)
- **No Login Gate / No `.env` Variables Required** — open the URL and start billing immediately
- **Previous Month PDF Reading Auto-Fetch** — upload last month's receipt PDF to automatically fill every flat's previous water meter readings (including dual-meter flats **B-502** and **B-503**!)
- **Auto-Saved in Your Browser** (`localStorage`) + one-click **Full Backup / Restore (`.json`)**
- **Excel (`.xlsx`) with live formulas**, **UTF-8 BOM CSV (Gujarati-safe)**, and **Gujarati PDF Receipts** (`html2canvas` + `jsPDF`)

---

## Monthly Workflow (Zero Database)

1. Open the app — goes straight to the **Master Billing Dashboard** with Nishan Status Society's units (Blocks A, B, C, and Shop Nishan) pre-loaded.
2. Click **"Upload Prev. PDF"** (from the Dashboard, Billing Grid, or **Upload PDF / Excel** page) and select last month's receipt PDF:
   - Every PDF downloaded from this software **automatically embeds exact closing water meter readings** (including dual-meter flats B-502 & B-503).
   - Also extracts readings from text inside external text-based PDFs.
   - Preview & edit any reading if needed, then either **Update existing month's Previous Readings** or **Create new month with these readings**.
3. Open **Monthly Billing** and enter the current month's readings (`Enter` / `ArrowDown` moves quickly down the column). Blank readings safely show `"Pending"` (`₹0` water) instead of negative values.
4. Click **Approvals & Lock** to validate, lock the block, and assign sequential receipt numbers.
5. Open **Invoices & Receipts** to print (1 or 2 per A4 page), download crisp **Gujarati PDF receipts** (which embed this month's closing readings for next month!), or share summaries on WhatsApp.
6. Optional: click **Download Backup (.json)** in the sidebar anytime to keep a copy on Google Drive / WhatsApp or move your data to another PC.

---

## Run Locally (Windows PowerShell)

```powershell
cd "E:\Nishan Status Billing software"
npm install
npm run dev
```

Open `http://localhost:3000` — **no `.env` file, no database, no login screen**.

---

## Deploy to Vercel (2 Minutes — Zero Database, Zero Env Vars)

1. Push this folder to a GitHub repository.
2. Go to https://vercel.com → **Add New → Project** → select your repository.
3. Click **Deploy** (do **NOT** add any database or environment variables — none are needed!).

---

## Verification Commands

```powershell
npx tsc --noEmit
npm test
npm run build
```
