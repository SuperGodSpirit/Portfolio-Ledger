const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

let serviceAccount;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
} else {
  serviceAccount = {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
  };
}

if (getApps().length === 0) {
  initializeApp({ credential: cert(serviceAccount) });
}

const db = getFirestore();

async function checkProfitability() {
  const snapshot = await db.collection('market_ipos').get();
  let ipos = [];

  snapshot.forEach(doc => {
    const data = doc.data();
    if (data.status !== 'active') return; // Only active (open for application today)

    let gmpVal = 0;
    if (data.gmp && data.gmp !== 'N/A' && data.gmp !== '-') {
      const match = data.gmp.match(/(-?\d+(\.\d+)?)/);
      if (match) gmpVal = parseFloat(match[0]);
    }

    let lotSize = null;
    if (data.lotSize) {
      const numLot = parseInt(data.lotSize.replace(/[^0-9]/g, ''), 10);
      if (!isNaN(numLot)) lotSize = numLot;
    }

    let minInvestment = null;
    if (data.minInvestment && typeof data.minInvestment === 'string') {
        minInvestment = parseFloat(data.minInvestment.replace(/[^0-9.]/g, ''));
    } else if (data.priceBand && lotSize) {
        const maxPriceMatch = data.priceBand.match(/to\s*₹?([\d.]+)/i) || data.priceBand.match(/([\d.]+)$/);
        if (maxPriceMatch) {
            minInvestment = parseFloat(maxPriceMatch[1]) * lotSize;
        }
    }

    if (lotSize && gmpVal && minInvestment) {
      const expectedProfit = gmpVal * lotSize;
      ipos.push({
        name: data.name,
        minInvestment,
        expectedProfit,
        gmp: data.gmp,
        lotSize,
        status: data.status
      });
    }
  });

  ipos.sort((a, b) => b.expectedProfit - a.expectedProfit);
  console.log("--- TOP PROFITABLE OVERALL ---");
  ipos.slice(0, 3).forEach(ipo => console.log(`${ipo.name}: Profit ₹${ipo.expectedProfit.toLocaleString('en-IN')} (Investment: ₹${ipo.minInvestment.toLocaleString('en-IN')})`));

  console.log("\n--- TOP PROFITABLE <= 16k INR ---");
  const under16k = ipos.filter(i => i.minInvestment <= 16000);
  under16k.slice(0, 3).forEach(ipo => console.log(`${ipo.name}: Profit ₹${ipo.expectedProfit.toLocaleString('en-IN')} (Investment: ₹${ipo.minInvestment.toLocaleString('en-IN')})`));
}

checkProfitability().catch(console.error);
