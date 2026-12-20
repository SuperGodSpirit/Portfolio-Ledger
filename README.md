<div align="center">
  <h1>📈 PaisaFolio</h1>
  <p><strong>A private, invite-only platform for independent Indian IPO investors.</strong></p>
  
  [![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](#)
  [![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](#)
  [![Vite](https://img.shields.io/badge/Vite-B73BFE?style=for-the-badge&logo=vite&logoColor=FFD62E)](#)
  [![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](#)
  [![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=white)](#)
  
  [![Version](https://img.shields.io/badge/Version-2.3.0-blue?style=for-the-badge)](#)
</div>

<br />

## 📖 Overview

**PaisaFolio** is a sophisticated, centralized record-keeping and mathematical utility designed to help families and private investor groups manage and track their distributed household demat accounts during Initial Public Offerings (IPOs) in the Indian stock market.

Instead of messy spreadsheets, PaisaFolio provides a secure, role-based dashboard to manage the entire IPO lifecycle: from automated market research and AI-driven forecasting to recording family allotments, calculating household profit/loss, and orchestrating complex internal financial reconciliations.

---

## ✨ Core Features

*   🔐 **Role-Based Governance:** Hierarchical access control (`Platform Admin`, `Manager`, `Viewer`) with strict data scoping so users only see portfolios they are authorized to view.
*   🤖 **AI-Powered IPO Outlooks:** Autonomous Node.js scrapers fetch live market data and pipe it into the **Google Gemini AI**, which probabilistically models Bear, Base, and Bull listing-gain scenarios.
*   📊 **Automated Ledgers & Analytics:** Instantly calculates P&L, per-member entitlements, and cross-member reconciliation. Features dense analytical dashboards with animated `CountUp` numbers and `Recharts` visual data.
*   📱 **Progressive Web App (PWA):** Fully installable on iOS, Android, and Desktop with advanced Service Worker caching and Firestore offline persistence. Works flawlessly without internet access!
*   🔔 **Push Notifications:** Native Firebase Cloud Messaging (FCM) keeps investors instantly updated on new IPOs and pending settlement requests.
*   📥 **Excel Exports:** Single-click generation of audit-ready Excel workbooks summarizing member distributions and overall portfolio health.
*   🎨 **Premium Dark Mode UI:** A gorgeous, meticulously designed dark-themed interface utilizing a custom `ledger-*` color system for a professional financial terminal aesthetic.

---

## 🛠️ Tech Stack

| Domain | Technology |
|---|---|
| **Frontend** | React 18, TypeScript, Vite |
| **Styling** | Tailwind CSS, Lucide React (Icons) |
| **Backend & DB** | Firebase Firestore, Firebase Authentication |
| **Cloud Functions** | Netlify Functions |
| **AI Integration** | Google Gemini API |
| **Data Pipelines** | Node.js, Cheerio (Web Scraping) |
| **PWA & Offline** | `vite-plugin-pwa`, FCM Service Workers |

---

## 🚀 Local Setup & Installation

### Prerequisites
* Node.js (v18+ recommended)
* NPM or Yarn
* A Firebase Project with Firestore and Auth enabled
* A Google Gemini API Key

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/supergodspirit/portfolio-ledger.git paisafolio
   cd paisafolio
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Create a `.env` file in the root directory and add your Firebase and Gemini credentials:
   ```env
   VITE_FIREBASE_API_KEY="your_api_key"
   VITE_FIREBASE_AUTH_DOMAIN="your_auth_domain"
   VITE_FIREBASE_PROJECT_ID="your_project_id"
   VITE_FIREBASE_STORAGE_BUCKET="your_storage_bucket"
   VITE_FIREBASE_MESSAGING_SENDER_ID="your_sender_id"
   VITE_FIREBASE_APP_ID="your_app_id"
   
   GEMINI_API_KEY="your_gemini_api_key"
   ```

4. **Run the development server (with Netlify Functions support):**
   ```bash
   npx netlify dev
   ```
   *(Alternatively, use `npm run dev` if you do not need backend function support).*

5. **(Optional) Run AI Scrapers Manually:**
   ```bash
   node scripts/scrape-ipos.js
   npx tsx scripts/generate-outlooks.ts
   ```

   For a read-only source check, run `node scripts/scrape-ipos.js --dry-run`, or run the
   **Scrape Market IPOs** GitHub workflow with **dry_run** enabled. No Firebase or Gemini credentials
   are needed for that check. Source-code pushes run the tests and read-only scraper, not production writes.

   The InvestorGain table is mapped by header name. GMP is optional and unavailable data is not treated
   as a zero premium. AI outlooks use fundamentals, valuation, and published subscription data without
   GMP; the legacy GMP scenario is a zero-weight compatibility field when no premium is available.
   Scheduled refreshes update Firestore twice daily only after parsing valid records.

   The separate annual archive can return HTTP 403. The job preserves saved archive IDs, dates and
   listing gains and overlays available current market quotes. An authorized compatible HTTPS archive
   feed can be configured as the GitHub Actions repository variable `IPO_ARCHIVE_URL`; do not bypass
   the source's access restrictions. A cached archive is not a confirmed fresh archive.

---

## 📄 License
This is a private, proprietary application. All rights reserved.
