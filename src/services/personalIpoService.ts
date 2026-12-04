import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../config/firebase";
import type { PersonalIpoFormValues, PersonalIpoRecord } from "../types/personal-ipo";
import type { LedgerUser } from "../types/user";
import { createAuditLog } from "./auditService";
import { getPersonalIpoAllottedShares, isRealizedPersonalIpo } from "../utils/personalIpoCalculations";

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
  user: LedgerUser
): Promise<void> => {
  const docRef = doc(db, "personal_ipos", id);
  await updateDoc(docRef, {
    ...values,
    updatedAt: serverTimestamp(),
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
    ["Gross gains and losses from recorded sales"],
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
    "Selling Price (₹)",
    "Total Blocked (₹)",
    "Cost of Allotted Shares (₹)",
    "Total Sale Proceeds (₹)",
    "Gain / Loss (₹)",
    "Shares Sold",
  ];
  sheet.getRow(headerRowIndex).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: headerRowIndex }];

  let totalBlocked = 0;
  let totalCostOfAllotted = 0;
  let totalProceeds = 0;
  let totalProfit = 0;
  let totalSharesSold = 0;

  ipos.filter(isRealizedPersonalIpo).forEach((ipo) => {
    const allottedShares = getPersonalIpoAllottedShares(ipo);
    const costOfAllotted = allottedShares * (ipo.pricePerShare || 0);
    const saleProceeds = ipo.totalProceeds ?? (allottedShares * (ipo.sellingPricePerShare || 0));
    const profit = saleProceeds - costOfAllotted;

    totalBlocked += ipo.totalBlockedAmount || 0;
    totalCostOfAllotted += costOfAllotted;
    totalProceeds += saleProceeds;
    totalProfit += profit;
    totalSharesSold += allottedShares;

    sheet.addRow([
      ipo.ipoName,
      ipo.category.toUpperCase(),
      ipo.applicationsCount,
      ipo.allottedCount,
      ipo.pricePerShare,
      ipo.sellingPricePerShare,
      ipo.totalBlockedAmount,
      costOfAllotted,
      saleProceeds,
      profit,
      allottedShares,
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
  ]);
  summaryRow.font = { bold: true };

  // Format currency columns
  [5, 6, 7, 8, 9, 10].forEach((colIdx) => {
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
