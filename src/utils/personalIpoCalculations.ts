import type { PersonalIpoRecord } from "../types/personal-ipo";

export const getPersonalIpoAllottedShares = (
  ipo: Pick<PersonalIpoRecord, "applications" | "allottedCount" | "lotSize">
): number => {
  const lots = ipo.applications.length
    ? ipo.applications.reduce((total, application) =>
        total + (application.isAllotted ? application.allottedLots ?? 1 : 0), 0)
    : ipo.allottedCount;

  return lots * ipo.lotSize;
};

export const isRealizedPersonalIpo = (ipo: PersonalIpoRecord): boolean =>
  ipo.status === "closed" &&
  typeof ipo.sellingPricePerShare === "number" &&
  Number.isFinite(ipo.sellingPricePerShare) &&
  ipo.sellingPricePerShare > 0 &&
  getPersonalIpoAllottedShares(ipo) > 0;
