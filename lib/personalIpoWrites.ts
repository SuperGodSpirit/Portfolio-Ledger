import type {
  DematApplicationDetail,
  PersonalIpoApplicationInput,
  PersonalIpoRecord,
  PersonalIpoSale,
  PersonalIpoVersion,
} from "../src/types/personal-ipo";
import {
  getDematAllottedShares,
  getDematApplications,
  getPersonalIpoSales,
  getPersonalIpoSaleTotalsInPaise,
  getPersonalIpoStatus,
  isSaleBeforeAllotment,
  shareValueInPaise,
} from "../src/utils/personalIpoCalculations";

export class PersonalIpoWriteError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

const object = (value: unknown, keys: readonly string[]): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PersonalIpoWriteError("Invalid personal IPO request.");
  }
  if (Object.keys(value).some((key) => !keys.includes(key))) {
    throw new PersonalIpoWriteError("The request contains unsupported fields. Totals are calculated by the server.");
  }
  return value as Record<string, unknown>;
};

const id = (value: unknown) => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value) || /^__.*__$/.test(value)) {
    throw new PersonalIpoWriteError("Invalid record, Demat account, or sale ID.");
  }
  return value;
};

const text = (value: unknown, label: string, maxLength: number) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new PersonalIpoWriteError(`Enter a valid ${label}.`);
  }
  return value.trim();
};

const integer = (value: unknown, minimum: number, label: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    throw new PersonalIpoWriteError(`Enter a valid whole number for ${label}.`);
  }
  return value;
};

const isPaiseAmount = (amount: number) => {
  const paise = Math.round(amount * 100);
  return Number.isSafeInteger(paise) && paise / 100 === amount;
};

const money = (value: unknown, minimum: number, label: string, previousValue?: number): number => {
  if (typeof value !== "number" || value < minimum || !Number.isSafeInteger(Math.round(value * 100)) ||
    (value !== previousValue && !isPaiseAmount(value))) {
    throw new PersonalIpoWriteError(`Enter a valid ${label} with up to two decimal places.`);
  }
  return value;
};

const date = (value: unknown, optional: boolean, label: string) => {
  if ((value === undefined || value === "") && optional) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const day = new Date(`${value}T00:00:00.000Z`);
    if (Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value) return value;
  }
  throw new PersonalIpoWriteError(`Enter a valid ${label}.`);
};

const list = (value: unknown, label: string): unknown[] => {
  if (!Array.isArray(value)) throw new PersonalIpoWriteError(`Invalid ${label}.`);
  return value;
};

const unique = <T extends { id: string }>(items: T[], label: string) => {
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    throw new PersonalIpoWriteError(`Duplicate ${label}.`);
  }
  return items;
};

type ParsedRequest =
  | { operation: "create"; id: string; viewerId?: string; application: unknown }
  | { operation: "application"; id: string; version: PersonalIpoVersion; application: unknown }
  | { operation: "results"; id: string; version: PersonalIpoVersion; results: unknown }
  | { operation: "delete"; id: string; version: PersonalIpoVersion };

export function parsePersonalIpoWrite(body: unknown): ParsedRequest {
  const { operation } = object(body, ["operation", "id", "application", "results", "version", "viewerId"]);
  if (operation === "create") {
    const data = object(body, ["operation", "id", "application", "viewerId"]);
    return {
      operation, id: id(data.id), application: data.application,
      ...(data.viewerId !== undefined && { viewerId: id(data.viewerId) }),
    };
  }

  if (operation !== "application" && operation !== "results" && operation !== "delete") {
    throw new PersonalIpoWriteError("Unknown personal IPO update.");
  }

  const data = object(body, operation === "delete" ? ["operation", "id", "version"] : ["operation", "id", "version", operation]);
  let version: PersonalIpoVersion = null;
  if (data.version !== null) {
    const stamp = object(data.version, ["seconds", "nanoseconds"]);
    const nanoseconds = integer(stamp.nanoseconds, 0, "record version");
    if (nanoseconds >= 1e9) throw new PersonalIpoWriteError("Invalid record version.");
    version = { seconds: integer(stamp.seconds, 0, "record version"), nanoseconds };
  }
  const recordId = id(data.id);
  if (operation === "delete") return { operation, id: recordId, version };
  return operation === "application" ? { operation, id: recordId, version, application: data.application } :
    { operation, id: recordId, version, results: data.results };
}

export function readPersonalApplication(value: unknown, previous?: PersonalIpoRecord): PersonalIpoApplicationInput {
  const fields = ["ipoName", "category", "lotSize", "pricePerShare", "allotmentDate", "applications"];
  const input = object(value, previous ? fields : [...fields, "listingDate", "marketIpoId"]);
  const category = input.category;
  if (category !== "retail" && category !== "shni" && category !== "bhni" && category !== "other") {
    throw new PersonalIpoWriteError("Choose a valid IPO category.");
  }
  const applications = unique(list(input.applications, "Demat accounts").map((entry) => {
    const account = object(entry, ["id", "label", "appliedLots"]);
    return { id: id(account.id), label: text(account.label, "Demat account name", 120), appliedLots: integer(account.appliedLots, 1, "applied lots") };
  }), "Demat accounts");
  if (!applications.length) throw new PersonalIpoWriteError("Add at least one Demat account.");

  return {
    ipoName: text(input.ipoName, "IPO name", 200),
    category,
    lotSize: integer(input.lotSize, 1, "shares per lot"),
    pricePerShare: money(input.pricePerShare, 0.01, "issue price", previous?.pricePerShare),
    allotmentDate: date(input.allotmentDate, true, "allotment date"),
    applications,
    ...(input.listingDate !== undefined ? { listingDate: text(input.listingDate, "listing date", 64) } : {}),
    ...(input.marketIpoId !== undefined ? { marketIpoId: text(input.marketIpoId, "market IPO reference", 256) } : {}),
  };
}

function readResults(value: unknown, previous: PersonalIpoRecord) {
  const input = object(value, ["allotments", "sales"]);
  const previousAccounts = getDematApplications(previous);
  const byId = new Map(previousAccounts.map((account) => [account.id, account]));
  const applications = unique(list(input.allotments, "allotments").map((entry): DematApplicationDetail => {
    const row = object(entry, ["id", "result", "allottedLots"]);
    const account = byId.get(id(row.id));
    const result = row.result;
    if (!account || (result !== "pending" && result !== "allotted" && result !== "not_allotted")) {
      throw new PersonalIpoWriteError("Enter a valid result for each of this IPO’s Demat accounts.");
    }
    const allottedLots = integer(row.allottedLots, result === "allotted" ? 1 : 0, "allotted lots");
    const appliedLots = integer(account.appliedLots, 1, "applied lots");
    if (allottedLots > appliedLots || (result !== "allotted" && allottedLots !== 0)) {
      throw new PersonalIpoWriteError("Allotted lots must fit the application and its result.");
    }
    return { ...account, result, isAllotted: result === "allotted", allottedLots };
  }), "allotment results");
  if (applications.length !== previousAccounts.length) {
    throw new PersonalIpoWriteError("Enter a result for each Demat account.");
  }

  return { applications, sales: readSales(input.sales, previous) };
}

function readSales(value: unknown, previous: PersonalIpoRecord) {
  const previousSales = new Map(getPersonalIpoSales(previous).map((sale) => [sale.id, sale]));
  return unique(list(value, "sales").map((entry): PersonalIpoSale => {
    const row = object(entry, ["id", "dematId", "date", "shares", "pricePerShare", "charges"]);
    const saleId = id(row.id);
    const saved = previousSales.get(saleId);
    const dematId = id(row.dematId);
    const legacy = saved && saleId.startsWith("legacy-") && dematId === saved.dematId;
    return {
      id: saleId,
      dematId,
      date: date(row.date, Boolean(legacy && !saved.date), "sale date"),
      shares: integer(row.shares, 1, "shares sold"),
      pricePerShare: money(row.pricePerShare, 0.01, "sale price per share", legacy ? saved.pricePerShare : undefined),
      charges: money(row.charges, 0, "fees and charges"),
    };
  }), "sale IDs");
}

function calculateWrite(
  application: Omit<PersonalIpoApplicationInput, "applications">,
  applications: DematApplicationDetail[],
  sales: PersonalIpoSale[],
) {
  const { pricePerShare, lotSize } = application;
  const sharesByAccount = new Map(applications.map((account) => [
    account.id, getDematAllottedShares(account, lotSize),
  ]));
  const salesByAccount = new Map<string, number>();
  for (const sale of sales) {
    if (isSaleBeforeAllotment(sale.date, application.allotmentDate)) {
      throw new PersonalIpoWriteError("The sale date must be on or after the allotment date.");
    }
    const sold = (salesByAccount.get(sale.dematId) ?? 0) + sale.shares;
    if (!Number.isSafeInteger(sold) || sold > (sharesByAccount.get(sale.dematId) ?? 0)) {
      throw new PersonalIpoWriteError("The shares sold cannot exceed the allotment for that Demat account.");
    }
    salesByAccount.set(sale.dematId, sold);
  }
  const appliedShares = applications.reduce((total, account) => total + (account.appliedLots ?? 1) * lotSize, 0);
  const amountPerApplication = shareValueInPaise(pricePerShare, lotSize);
  const totalBlockedAmount = shareValueInPaise(pricePerShare, appliedShares);
  const summary = getPersonalIpoSaleTotalsInPaise(sales, pricePerShare);
  if (!Number.isSafeInteger(appliedShares) || !Number.isSafeInteger(summary.sharesSold) ||
    ![amountPerApplication, totalBlockedAmount, summary.grossProceeds, summary.charges,
      summary.netProceeds, summary.soldCost, summary.netProfit]
      .every((paise) => Number.isSafeInteger(paise) && Math.round(paise / 100 * 100) === paise)) {
    throw new PersonalIpoWriteError("The share quantities or totals are too large to record accurately.");
  }
  return {
    ...application,
    applications,
    applicationsCount: applications.length,
    amountPerApplication: amountPerApplication / 100,
    totalBlockedAmount: totalBlockedAmount / 100,
    status: getPersonalIpoStatus(applications, lotSize, summary.sharesSold),
    allottedCount: applications.filter((account) => account.isAllotted).length,
    sales,
    sellingPricePerShare: null,
    totalProceeds: sales.length ? summary.grossProceeds / 100 : null,
    totalSaleCharges: summary.charges / 100,
    netSaleProceeds: sales.length ? summary.netProceeds / 100 : null,
    netProfit: summary.netProfit / 100,
  };
}

export function preparePersonalApplication(input: PersonalIpoApplicationInput, previous?: PersonalIpoRecord) {
  const { applications, ...details } = input;
  const savedAccounts = previous ? getDematApplications(previous) : [];
  const savedById = new Map(savedAccounts.map((account) => [account.id, account]));
  const knownIds = new Set(applications.map((account) => account.id));
  if (savedAccounts.some((account) => !knownIds.has(account.id) && account.result !== "pending")) {
    throw new PersonalIpoWriteError("A Demat account with a recorded allotment result cannot be removed.");
  }
  const accounts = applications.map((account): DematApplicationDetail => {
    const saved = savedById.get(account.id);
    const allottedLots = integer(saved?.allottedLots ?? 0, saved?.isAllotted ? 1 : 0, "allotted lots");
    if (allottedLots > account.appliedLots) {
      throw new PersonalIpoWriteError("Applied lots must cover the existing allotment.");
    }
    return { ...account, allottedLots, isAllotted: saved?.isAllotted ?? false, result: saved?.result ?? "pending" };
  });
  const sales = previous ? readSales(getPersonalIpoSales(previous), previous) : [];
  return calculateWrite(details, accounts, sales);
}

export function preparePersonalResults(value: unknown, previous: PersonalIpoRecord) {
  const { applications, sales } = readResults(value, previous);
  const { ipoName, category, lotSize, pricePerShare, allotmentDate } = previous;
  integer(lotSize, 1, "shares per lot");
  money(pricePerShare, 0.01, "issue price", pricePerShare);
  return calculateWrite({ ipoName, category, lotSize, pricePerShare, allotmentDate: allotmentDate ?? "" }, applications, sales);
}
