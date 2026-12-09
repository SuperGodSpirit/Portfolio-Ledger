import { auth } from "../config/firebase";
import type { PanDetails, PanSummary } from "../types/panDirectory";

async function request<T>(id?: string, body?: object): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sign in to open the PAN directory.");
  const query = new URLSearchParams(id ? { id } : undefined);
  const response = await fetch(`/.netlify/functions/panDirectory?${query}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body && { "Content-Type": "application/json" }) },
    ...(body && { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? "Couldn’t open or update the PAN directory.");
  return result as T;
}

export const getPanCards = () => request<{ cards: PanSummary[] }>().then(result => result.cards);
export const getPanDetails = (id: string) => request<{ details: PanDetails }>(id).then(result => result.details);
export const savePanDetails = (id: string, edit: boolean, details: PanDetails) => request(undefined, { ...details, id, edit });
