import { auth } from "../config/firebase";
import type { Investor, InvestorCommand, InvestorDetail, InvestorShare, InvestorShareTotal } from "../types/investor";

async function request<T>(query: URLSearchParams, command?: InvestorCommand & { commandId: string }): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sign in to view investor records.");
  const response = await fetch(`/.netlify/functions/investorLedger?${query}`, {
    method: command ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(command && { "Content-Type": "application/json" }) },
    ...(command && { body: JSON.stringify(command) }),
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error ?? "Couldn’t load or update the investor ledger.");
  return body as T;
}

export const listInvestorLedgers = () =>
  request<{ investors: Omit<Investor, "readerUids">[] }>(new URLSearchParams()).then(data => data.investors);

export const getInvestorLedger = (id: string) =>
  request<InvestorDetail>(new URLSearchParams({ id }));

export const getInvestorShares = (id: string) =>
  request<{ shares: InvestorShare[] }>(new URLSearchParams({ id, action: "shares" })).then(data => data.shares);

export const getInvestorShareTotals = () =>
  request<{ totals: InvestorShareTotal[] }>(new URLSearchParams({ action: "shareTotals" })).then(data => data.totals);

export const saveInvestorCommand = (command: InvestorCommand, commandId: string) =>
  request<{ id: string }>(new URLSearchParams(), { ...command, commandId });
