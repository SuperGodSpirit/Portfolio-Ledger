import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Timestamp,
} from "firebase/firestore";
import { db } from "../config/firebase";
import type { PersonalIpoFormValues, PersonalIpoRecord } from "../types/personal-ipo";
import type { LedgerUser } from "../types/user";
import { createAuditLog } from "./auditService";
import { getPersonalIpoSales, isRealizedPersonalIpo, summarizePersonalIpoSales } from "../utils/personalIpoCalculations";

const mapPersonalIpoDocument = (docId: string, data: any): PersonalIpoRecord => ({
  id: docId,
  userId: data.userId || "",
  userName: data.userName || "",
  userEmail: data.userEmail || "",
  ipoName: data.ipoName || "",
  marketIpoId: data.marketIpoId,
  category: data.category || "retail",
  applicationsCount: data.applicationsCount || 1,
  applications: data.applications || [],
  lotSize: data.lotSize || 1,
  pricePerShare: data.pricePerShare || 0,
  amountPerApplication: data.amountPerApplication || 0,
  totalBlockedAmount: data.totalBlockedAmount || 0,
  allotmentDate: data.allotmentDate || "",
  listingDate: data.listingDate || "",
  status: data.status || "applied",
  allottedCount: data.allottedCount || 0,
  sellingPricePerShare: data.sellingPricePerShare ?? null,
  totalProceeds: data.totalProceeds ?? null,
  sales: data.sales,
  netProfit: data.netProfit || 0,
  notes: data.notes || "",
  createdAt: data.createdAt || null,
  updatedAt: data.updatedAt || null,
});

export const createPersonalIpo = async (
  values: PersonalIpoFormValues,
  user: LedgerUser
): Promise<string> => {
  const docRef = await addDoc(collection(db, "personal_ipos"), {
    ...values,
    userId: user.uid,
    userName: user.name,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await createAuditLog({
    eventType: "personal_ipo" as any,
    entityType: "personal_ipo",
    entityId: docRef.id,
    userUid: user.uid,
    userName: user.name,
    description: `Recorded personal IPO: ${values.ipoName} (${values.applicationsCount} Demats)`,
  });

  return docRef.id;
};

export const updatePersonalIpo = async (
  id: string,
  values: Partial<PersonalIpoFormValues>,
  user: LedgerUser,
  expectedUpdatedAt: Timestamp | null,
): Promise<void> => {
  const docRef = doc(db, "personal_ipos", id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(docRef);
    if (!snapshot.exists()) throw new Error("This IPO record was removed. Reopen the ledger to refresh.");
    const current = snapshot.get("updatedAt") as Timestamp | undefined;
    const unchanged = current ? expectedUpdatedAt != null && current.isEqual(expectedUpdatedAt) : expectedUpdatedAt == null;
    if (!unchanged) throw new Error("This IPO changed while you were editing. Reopen the ledger and try again.");
    transaction.update(docRef, { ...values, updatedAt: serverTimestamp() });
  });

  await createAuditLog({
    eventType: "personal_ipo" as any,
    entityType: "personal_ipo",
    entityId: id,
    userUid: user.uid,
    userName: user.name,
    description: `Updated personal IPO: ${values.ipoName || "Record"} (Status: ${values.status || "updated"})`,
  });
};

export const deletePersonalIpo = async (
  id: string,
  user: LedgerUser,
  ipoName: string
): Promise<void> => {
  const docRef = doc(db, "personal_ipos", id);
  await deleteDoc(docRef);

  await createAuditLog({
    eventType: "personal_ipo" as any,
    entityType: "personal_ipo",
    entityId: id,
    userUid: user.uid,
    userName: user.name,
    description: `Deleted personal IPO application: ${ipoName}`,
  });
};

export const getPersonalIposForUser = async (userId: string): Promise<PersonalIpoRecord[]> => {
  const q = query(
    collection(db, "personal_ipos"),
    where("userId", "==", userId)
  );

  const snapshot = await getDocs(q);
  const items = snapshot.docs.map((d) => mapPersonalIpoDocument(d.id, d.data()));

  // Sort by allotment date or createdAt descending
  return items.sort((a, b) => {
    const timeA = a.createdAt ? (typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : (a.createdAt as any).seconds * 1000) : 0;
    const timeB = b.createdAt ? (typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : (b.createdAt as any).seconds * 1000) : 0;
    return timeB - timeA;
  });
};

export const getAllPersonalIposForOwner = async (): Promise<PersonalIpoRecord[]> => {
  const q = query(collection(db, "personal_ipos"));
  const snapshot = await getDocs(q);
  const items = snapshot.docs.map((d) => mapPersonalIpoDocument(d.id, d.data()));

  return items.sort((a, b) => {
    const timeA = a.createdAt ? (typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : (a.createdAt as any).seconds * 1000) : 0;
    const timeB = b.createdAt ? (typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : (b.createdAt as any).seconds * 1000) : 0;
    return timeB - timeA;
  });
};

export const exportPersonalRealizedGains = async (
  user: LedgerUser,
  ipos: PersonalIpoRecord[]
): Promise<void> => {
  const [{ default: ExcelJS }, { default: saveAs }] = await Promise.all([
    import("exceljs"),
    import("file-saver"),
  ]);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Portfolio Ledger";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Realized Gains");

  // Title rows
  sheet.spliceRows(
    1,
    0,
    ["Portfolio Ledger — Personal IPO Realized Gains"],
    [`Investor: ${user.name}`],
    [],
    [`Generated ${new Date().toLocaleString("en-IN")} · Portfolio Ledger v${__APP_VERSION__}`],
    ["Realized gains and losses after selling charges"],
    []
  );

  sheet.getRow(1).font = { bold: true, size: 14, color: { argb: "FF0A0D11" } };
  sheet.getRow(2).font = { bold: true, size: 11, color: { argb: "FF3B82F6" } };
  sheet.getRow(4).font = { italic: true, size: 9, color: { argb: "FF666666" } };
  sheet.getRow(5).font = { italic: true, size: 9, color: { argb: "FF666666" } };

  const headerRowIndex = 7;
  sheet.getRow(headerRowIndex).values = [
    "IPO Name",
    "Category",
    "Demats Applied",
    "Demats Allotted",
    "Issue Price (₹)",
    "Average Sale Price (₹)",
    "Total Blocked (₹)",
    "Cost of Shares Sold (₹)",
    "Gross Sale Proceeds (₹)",
    "Net Gain / Loss (₹)",
    "Shares Sold",
    "Selling Charges (₹)",
    "Net Sale Proceeds (₹)",
  ];
  sheet.getRow(headerRowIndex).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: headerRowIndex }];

  let totalBlocked = 0;
  let totalCostOfAllotted = 0;
  let totalProceeds = 0;
  let totalProfit = 0;
  let totalSharesSold = 0;
  let totalCharges = 0;
  let totalNetProceeds = 0;

  ipos.filter(isRealizedPersonalIpo).forEach((ipo) => {
    const sale = summarizePersonalIpoSales(getPersonalIpoSales(ipo), ipo.pricePerShare);

    totalBlocked += ipo.totalBlockedAmount || 0;
    totalCostOfAllotted += sale.soldCost;
    totalProceeds += sale.grossProceeds;
    totalProfit += sale.netProfit;
    totalSharesSold += sale.sharesSold;
    totalCharges += sale.charges;
    totalNetProceeds += sale.netProceeds;

    sheet.addRow([
      ipo.ipoName,
      ipo.category.toUpperCase(),
      ipo.applicationsCount,
      ipo.allottedCount,
      ipo.pricePerShare,
      sale.grossProceeds / sale.sharesSold,
      ipo.totalBlockedAmount,
      sale.soldCost,
      sale.grossProceeds,
      sale.netProfit,
      sale.sharesSold,
      sale.charges,
      sale.netProceeds,
    ]);
  });

  // Summary Row
  const summaryRow = sheet.addRow([
    "TOTAL",
    "",
    "",
    "",
    "",
    "",
    totalBlocked,
    totalCostOfAllotted,
    totalProceeds,
    totalProfit,
    totalSharesSold,
    totalCharges,
    totalNetProceeds,
  ]);
  summaryRow.font = { bold: true };

  // Format currency columns
  [5, 6, 7, 8, 9, 10, 12, 13].forEach((colIdx) => {
    sheet.getColumn(colIdx).numFmt = "[$₹-en-IN]#,##0.00;[Red]-[$₹-en-IN]#,##0.00";
    sheet.getColumn(colIdx).width = 22;
  });
  sheet.getColumn(1).width = 26;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 16;
  sheet.getColumn(4).width = 16;
  sheet.getColumn(11).width = 12;

  // Border & alternating background
  sheet.eachRow((row, rowNum) => {
    if (rowNum >= headerRowIndex) {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FFDDDDDD" } },
          left: { style: "thin", color: { argb: "FFDDDDDD" } },
          bottom: { style: "thin", color: { argb: "FFDDDDDD" } },
          right: { style: "thin", color: { argb: "FFDDDDDD" } },
        };
      });
      if (rowNum > headerRowIndex && rowNum % 2 === 0) {
        row.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF9FAFB" },
        };
      }
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, `Personal_IPO_Realized_Gains_${user.name.replace(/\s+/g, "_")}.xlsx`);
};
