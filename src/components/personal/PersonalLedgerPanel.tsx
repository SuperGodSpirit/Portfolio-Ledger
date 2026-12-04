import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useStealth } from "../../context/StealthContext";
import { getActivePersonalLedgerViewers } from "../../services/userService";
import type { LedgerUser } from "../../types/user";
import PersonalLedgerSection from "./PersonalLedgerSection";

type Viewer = Pick<LedgerUser, "uid" | "name">;

export default function PersonalLedgerPanel() {
  const { ledgerUser } = useAuth();
  const { formatStealthName, isStealthMode } = useStealth();
  const [params, setParams] = useSearchParams();
  const [viewers, setViewers] = useState<Viewer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const canManage = ledgerUser?.role === "owner" || ledgerUser?.role === "manager";
  const selectedId = canManage ? params.get("viewer") : null;
  const selected = viewers?.find((viewer) => viewer.uid === selectedId);

  useEffect(() => {
    if (!canManage) return;
    let current = true;
    setFailed(false);
    void getActivePersonalLedgerViewers().then(
      (data) => { if (current) setViewers(data); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [canManage, ledgerUser?.uid, retry]);

  const chooseLedger = (uid: string) => {
    const next = new URLSearchParams(params);
    if (uid) next.set("viewer", uid);
    else next.delete("viewer");
    setParams(next, { replace: true });
  };

  return (
    <div className="space-y-5">
      {canManage && (
        <div className="max-w-sm space-y-2">
          <label className="block text-sm font-medium text-ledger-gray">
            Personal ledger for
            <select className="mt-1.5 w-full rounded-lg border border-ledger-line bg-[#151a20] px-3 py-2.5 text-white"
              value={selected?.uid ?? ""} onChange={(event) => chooseLedger(event.target.value)} disabled={!viewers}>
              <option value="">My account</option>
              {viewers?.map((viewer, index) => (
                <option key={viewer.uid} value={viewer.uid}>
                  {formatStealthName(viewer.name, index)}
                  {!isStealthMode && viewers.some((other) => other.uid !== viewer.uid && other.name === viewer.name)
                    ? ` · ${viewer.uid.slice(-6)}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          {failed ? (
            <p role="status" className="text-sm text-ledger-amber">
              Couldn’t load viewers.{" "}
              <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>Retry</button>
            </p>
          ) : !viewers && <p role="status" className="text-xs text-ledger-gray">Loading viewers…</p>}
        </div>
      )}
      {!selectedId || selected ? (
        <PersonalLedgerSection key={selected?.uid ?? ledgerUser?.uid}
          targetUserId={selected?.uid} targetUserName={selected?.name} />
      ) : viewers && (
        <p role="status" className="text-sm text-ledger-amber">
          This viewer’s ledger is unavailable.{" "}
          <button type="button" className="underline" onClick={() => chooseLedger("")}>Open my ledger</button>
        </p>
      )}
    </div>
  );
}
