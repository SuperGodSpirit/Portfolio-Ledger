import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useStealth } from "../../context/StealthContext";
import { getPersonalLedgerAccounts } from "../../services/userService";
import type { LedgerUser } from "../../types/user";
import PersonalLedgerSection from "./PersonalLedgerSection";

type LedgerAccount = Pick<LedgerUser, "uid" | "name">;

export default function PersonalLedgerPanel() {
  const { ledgerUser } = useAuth();
  const { formatStealthName, isStealthMode } = useStealth();
  const [params, setParams] = useSearchParams();
  const [accounts, setAccounts] = useState<LedgerAccount[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const canManage = ledgerUser?.status === "active" &&
    (ledgerUser.role === "owner" || ledgerUser.role === "manager");
  const requestedId = params.get("viewer");
  const selectedId = canManage && requestedId !== ledgerUser?.uid ? requestedId : null;
  const selected = accounts?.find((account) => account.uid === selectedId);

  useEffect(() => {
    if (!canManage) return;
    let current = true;
    setAccounts(null);
    setFailed(false);
    void getPersonalLedgerAccounts().then(
      (data) => { if (current) setAccounts(data.filter((account) => account.uid !== ledgerUser?.uid)); },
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
              value={selected?.uid ?? ""} onChange={(event) => chooseLedger(event.target.value)} disabled={!accounts}>
              <option value="">My account</option>
              {accounts?.map((account, index) => (
                <option key={account.uid} value={account.uid}>
                  {formatStealthName(account.name, index)}
                  {!isStealthMode && accounts.some((other) => other.uid !== account.uid && other.name === account.name)
                    ? ` · ${account.uid.slice(-6)}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          {failed ? (
            <p role="status" className="text-sm text-ledger-amber">
              Couldn’t load accounts.{" "}
              <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>Retry</button>
            </p>
          ) : !accounts && <p role="status" className="text-xs text-ledger-gray">Loading accounts…</p>}
        </div>
      )}
      {!selectedId || selected ? (
        <PersonalLedgerSection key={selected?.uid ?? ledgerUser?.uid}
          targetUserId={selected?.uid} targetUserName={selected?.name} />
      ) : accounts && (
        <p role="status" className="text-sm text-ledger-amber">
          This account’s ledger is unavailable.{" "}
          <button type="button" className="underline" onClick={() => chooseLedger("")}>Open my ledger</button>
        </p>
      )}
    </div>
  );
}
