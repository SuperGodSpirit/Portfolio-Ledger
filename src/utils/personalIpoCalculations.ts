import type { DematApplicationDetail, PersonalIpoRecord, PersonalIpoSale } from "../types/personal-ipo";

export const getDematApplications = (ipo: PersonalIpoRecord): DematApplicationDetail[] => {
  const applications = ipo.applications.length ? ipo.applications :
    Array.from({ length: ipo.applicationsCount }, (_, index) => ({
      id: `demat-${index + 1}`,
      label: `Demat #${index + 1}`,
      isAllotted: index < ipo.allottedCount,
    }));

  return applications.map((application: DematApplicationDetail) => ({
    ...application,
    result: application.result ?? (application.isAllotted ? "allotted" : ipo.status === "applied" ? "pending" : "not_allotted"),
    appliedLots: application.appliedLots ?? Math.max(1, application.isAllotted ? application.allottedLots ?? 1 : 1),
    allottedLots: application.isAllotted ? application.allottedLots ?? 1 : 0,
  }));
};

export const getDematAllottedShares = (application: DematApplicationDetail, lotSize: number) =>
  application.isAllotted ? (application.allottedLots ?? 1) * lotSize : 0;

export const getPersonalIpoAllottedShares = (ipo: PersonalIpoRecord) =>
  getDematApplications(ipo).reduce((total, application) => total + getDematAllottedShares(application, ipo.lotSize), 0);

export const getPersonalIpoSales = (ipo: PersonalIpoRecord): PersonalIpoSale[] => {
  if (ipo.sales) return ipo.sales;
  const pricePerShare = ipo.sellingPricePerShare;
  if (ipo.status !== "closed" || !pricePerShare || pricePerShare <= 0) return [];

  return getDematApplications(ipo).filter((application) => application.isAllotted).map((application) => ({
    id: `legacy-${application.id}`,
    dematId: application.id,
    date: "",
    shares: getDematAllottedShares(application, ipo.lotSize),
    pricePerShare,
    charges: 0,
  }));
};

export const isSaleBeforeAllotment = (saleDate: string, allotmentDate?: string) =>
  Boolean(saleDate && allotmentDate && /^\d{4}-\d{2}-\d{2}$/.test(allotmentDate) && saleDate < allotmentDate);

const toPaise = (amount: number) => Math.round(amount * 100);
export const shareValueInPaise = (price: number, shares: number) => {
  const priceInPaise = toPaise(price);
  // Keep the earlier rounding behavior for legacy prices with fractional paise.
  return priceInPaise / 100 === price ? priceInPaise * shares : toPaise(price * shares);
};

export const getPersonalIpoSaleTotalsInPaise = (sales: PersonalIpoSale[], issuePrice: number) => {
  const sharesSold = sales.reduce((total, sale) => total + sale.shares, 0);
  const proceeds = sales.reduce((total, sale) => total + shareValueInPaise(sale.pricePerShare, sale.shares), 0);
  const charges = sales.reduce((total, sale) => total + toPaise(sale.charges), 0);
  const soldCost = shareValueInPaise(issuePrice, sharesSold);
  return {
    sharesSold,
    grossProceeds: proceeds,
    charges,
    netProceeds: proceeds - charges,
    soldCost,
    netProfit: proceeds - charges - soldCost,
  };
};

export const summarizePersonalIpoSales = (sales: PersonalIpoSale[], issuePrice: number) => {
  const totals = getPersonalIpoSaleTotalsInPaise(sales, issuePrice);
  return {
    sharesSold: totals.sharesSold,
    grossProceeds: totals.grossProceeds / 100,
    charges: totals.charges / 100,
    netProceeds: totals.netProceeds / 100,
    soldCost: totals.soldCost / 100,
    netProfit: totals.netProfit / 100,
  };
};

export const isRealizedPersonalIpo = (ipo: PersonalIpoRecord) => getPersonalIpoSales(ipo).length > 0;

export const getPersonalIpoPendingAmount = (ipo: PersonalIpoRecord) =>
  getDematApplications(ipo).reduce((total, application) =>
    total + (application.result === "pending" ? (application.appliedLots ?? 1) * ipo.lotSize * ipo.pricePerShare : 0), 0);

export const getPersonalIpoStatus = (
  applications: DematApplicationDetail[],
  lotSize: number,
  sharesSold: number,
): PersonalIpoRecord["status"] => {
  if (applications.some((account) => account.result === "pending")) return "applied";
  const allottedShares = applications.reduce((total, account) => total + getDematAllottedShares(account, lotSize), 0);
  if (!allottedShares) return "not_allotted";
  return sharesSold >= allottedShares ? "closed" : "allotted";
};
