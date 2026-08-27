const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const cheerio = require('cheerio');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

let serviceAccount;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  try {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  } catch (e) {
    console.error("Failed to parse FIREBASE_SERVICE_ACCOUNT. Must be valid JSON.");
    process.exit(1);
  }
} else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
  serviceAccount = {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
  };
} else {
  console.error("Firebase credentials are not set. Exiting.");
  process.exit(1); 
}

if (getApps().length === 0) {
  initializeApp({
    credential: cert(serviceAccount)
  });
}

const db = getFirestore();

async function fetchWithRetry(url, options = {}, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        timeout: 15000 // Increase timeout to 15 seconds
      });
      return response;
    } catch (error) {
      if (attempt === maxRetries) throw error;
      const delay = Math.pow(2, attempt) * 1000; // Exponential backoff: 2s, 4s, 8s
      console.log(`Attempt ${attempt} failed. Retrying in ${delay}ms...`);
      await new Promise(res => setTimeout(res, delay));
    }
  }
}

const puppeteer = require('puppeteer');

async function scrapeIPOWatch() {
  console.log("Fetching InvestorGain GMP data...");
  const ipos = [];

  let browser;
  try {
    browser = await puppeteer.launch({ headless: "new", args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0');
    await page.goto('https://investorgain.com/report/live-ipo-gmp/331/', { waitUntil: 'networkidle0', timeout: 45000 });
    await page.waitForSelector('table tbody tr td', { timeout: 15000 }).catch(e => {});

    const content = await page.content();
    const $ = cheerio.load(content);
    await browser.close();

    $('table tbody tr').each((index, element) => {
      const tds = $(element).find('td');
      if (tds.length < 10) return;

      const nameAnchor = tds.eq(0).find('a');
      const name = nameAnchor.text().trim();
      if (!name) return;
      const issuerLink = nameAnchor.attr('href') ? 'https://investorgain.com' + nameAnchor.attr('href') : null;

      const isSme = tds.eq(0).text().toLowerCase().includes('sme');
      const type = isSme ? 'sme' : 'mainboard';

      let gmpText = tds.eq(1).find('b').first().text().trim();
      if (gmpText && !gmpText.includes('₹') && gmpText !== '--' && gmpText !== '') gmpText = '₹' + gmpText;
      else if (gmpText === '--' || !gmpText) gmpText = 'N/A';

      const priceBand = tds.eq(4).text().trim() || 'N/A';
      
      let issueSizeStr = tds.eq(5).text().trim();
      const issueSize = issueSizeStr ? parseFloat(issueSizeStr.replace(/[^0-9.]/g, '')) : null;
      
      const lotSize = tds.eq(6).text().trim();
      let minInvestment = null;
      if (priceBand && priceBand !== 'N/A' && lotSize) {
         const maxPriceMatch = priceBand.match(/to\s*₹?([\d.]+)/i) || priceBand.match(/([\d.]+)$/);
         const numLotSize = parseInt(lotSize.replace(/[^0-9]/g, ''), 10);
         if (maxPriceMatch && !isNaN(numLotSize)) {
            const maxPrice = parseFloat(maxPriceMatch[1]);
            minInvestment = `₹${(maxPrice * numLotSize).toLocaleString('en-IN')}`;
         }
      }

      const openDate = tds.eq(7).text().replace(/GMP.*$/i, '').trim();
      const closeDate = tds.eq(8).text().replace(/GMP.*$/i, '').trim();
      const listingDate = tds.eq(10).text().replace(/GMP.*$/i, '').trim();

      // Status logic
      let status = 'upcoming';
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const currentYear = today.getFullYear();
      const openD = new Date(`${openDate} ${currentYear}`);
      const closeD = new Date(`${closeDate} ${currentYear}`);

      if (!isNaN(closeD) && closeD < today) status = 'closed';
      else if (!isNaN(openD) && !isNaN(closeD) && openD <= today && closeD >= today) status = 'active';

      const idSuffix = isSme ? '-sme' : '';

      ipos.push({
        id: name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase() + idSuffix,
        name: isSme ? name + ' (SME)' : name,
        priceBand,
        lotSize,
        minInvestment,
        openDate,
        closeDate,
        listingDate,
        gmp: gmpText,
        status,
        sourceLink: issuerLink,
        issueSize,
        peRatio: null,
        ronw: null,
        debtToEquity: null,
        revenueGrowth: null,
        profitGrowth: null
      });
    });
    
    console.log(`Scraped ${ipos.length} IPOs from InvestorGain.`);

    let closedCount = 0;
    for (let i = 0; i < ipos.length; i++) {
      const ipo = ipos[i];
      if (ipo.status === 'closed') closedCount++;
      
      const shouldFetch = ipo.status === 'active' || ipo.status === 'upcoming' || (ipo.status === 'closed' && closedCount <= 10);
      
      if (shouldFetch && ipo.sourceLink) {
        try {
          const detailsLink = ipo.sourceLink.replace('/gmp/', '/ipo/');
          console.log(`Fetching details for ${ipo.name} at ${detailsLink}...`);
          const r = await fetch(detailsLink, { headers: { 'User-Agent': 'Mozilla/5.0' } });
          const t = await r.text();
          const _$ = cheerio.load(t);
          
          let peRatio = null;
          let ronw = null;
          let debtToEquity = null;
          let revenues = [];
          let pats = [];
          
          _$('table').each((idx, table) => {
            const text = _$(table).text().toLowerCase();
            
            // KPI Table
            if (text.includes('p/e') || text.includes('pe ratio') || text.includes('ronw') || text.includes('debt/equity')) {
              _$(table).find('tr').each((j, tr) => {
                const rowText = _$(tr).text().toLowerCase();
                const cols = _$(tr).find('td, th').map((k, td) => _$(td).text().trim()).get();
                if (cols.length >= 2) {
                  if (rowText.includes('p/e')) {
                    const val = parseFloat(cols[1].replace(/[^0-9.-]/g, ''));
                    if (!isNaN(val)) peRatio = val;
                  }
                  if (rowText.includes('ronw')) {
                    const val = parseFloat(cols[1].replace(/[^0-9.-]/g, ''));
                    if (!isNaN(val)) ronw = val;
                  }
                  if (rowText.includes('debt/equity') || rowText.includes('debt / equity')) {
                    const val = parseFloat(cols[1].replace(/[^0-9.-]/g, ''));
                    if (!isNaN(val)) debtToEquity = val;
                  }
                }
              });
            }

            // Financials Table
            if (text.includes('profit after tax') || text.includes('pat')) {
              _$(table).find('tr').each((j, tr) => {
                const rowText = _$(tr).text().toLowerCase();
                const cols = _$(tr).find('td, th').map((k, td) => _$(td).text().trim()).get();
                if (cols.length > 1) {
                  if (rowText.includes('total income') || rowText.includes('revenue')) {
                    for (let c = 1; c < cols.length; c++) {
                      let v = parseFloat(cols[c].replace(/[^0-9.-]/g, ''));
                      if (!isNaN(v)) revenues.push(v);
                    }
                  }
                  if (rowText.includes('profit after tax') || (rowText.includes('pat') && !rowText.includes('margin'))) {
                    for (let c = 1; c < cols.length; c++) {
                      let v = parseFloat(cols[c].replace(/[^0-9.-]/g, ''));
                      if (!isNaN(v)) pats.push(v);
                    }
                  }
                }
              });
            }
          });

          if (revenues.length >= 2) {
            const current = revenues[0];
            const prev = revenues[1];
            if (prev !== 0) ipo.revenueGrowth = Number((((current - prev) / prev) * 100).toFixed(2));
          }
          
          if (pats.length >= 2) {
            const current = pats[0];
            const prev = pats[1];
            if (prev !== 0) ipo.profitGrowth = Number((((current - prev) / Math.abs(prev)) * 100).toFixed(2));
          }
          
          ipo.peRatio = peRatio;
          ipo.ronw = ronw;
          ipo.debtToEquity = debtToEquity;
          
          // delay to avoid rate limit
          await new Promise(res => setTimeout(res, 500));
        } catch(e) {
          console.error("Failed to fetch details for", ipo.name, e.message);
        }
      }
    }
  } catch (error) {
    console.error("Error scraping InvestorGain:", error);
    console.warn("Service unavailable. Proceeding with empty IPO list.");
    if (browser) await browser.close();
    return [];
  }

  return ipos;
}

async function updateFirestore(ipos) {
  console.log("Updating Firestore...");
  const batch = db.batch();
  const collectionRef = db.collection('market_ipos');
  
  for (const ipo of ipos) {
    const docRef = collectionRef.doc(ipo.id);
    batch.set(docRef, {
      ...ipo,
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
  }
  
  const metaRef = db.collection('market_ipos_meta').doc('metadata');
  batch.set(metaRef, {
    lastFetchedAt: new Date().toISOString(),
    status: 'success'
  });

  try {
    await batch.commit();
    console.log("Successfully updated Firestore with IPO data.");
  } catch (error) {
    console.error("Error committing to Firestore:", error);
    process.exit(1);
  }
}

async function run() {
  const ipos = await scrapeIPOWatch();
  if (ipos.length > 0) {
    await updateFirestore(ipos);
  } else {
    console.log("No IPOs scraped. Something might have changed on the website or no IPOs are currently listed.");
  }
}

run().catch((error) => {
  console.error("Fatal error in scraper:", error);
  process.exit(1);
});
