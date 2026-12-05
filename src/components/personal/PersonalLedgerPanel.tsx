import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useStealth } from "../../context/StealthContext";
import { getActivePersonalLedgerMembers, type PersonalLedgerMember } from "../../services/userService";
import PersonalLedgerSection from "./PersonalLedgerSection";

export default function PersonalLedgerPanel() {
  const { ledgerUser } = useAuth();
  const { formatStealthName, isStealthMode } = useStealth();
  const [params, setParams] = useSearchParams();
  const [members, setMembers] = useState<PersonalLedgerMember[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const canManage = ledgerUser?.role === "owner" || ledgerUser?.role === "manager";
  const includeOwners = ledgerUser?.role === "manager";
  const selectableMembers = members?.filter((member) => includeOwners || member.role === "viewer");
  const selectedId = canManage ? params.get("viewer") : null;
  const selected = selectableMembers?.find((member) => member.uid === selectedId);

  useEffect(() => {
    if (!canManage) return;
    let current = true;
    setFailed(false);
    void getActivePersonalLedgerMembers(includeOwners).then(
      (data) => { if (current) setMembers(data); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [canManage, includeOwners, ledgerUser?.uid, retry]);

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
              value={selected?.uid ?? ""} onChange={(event) => chooseLedger(event.target.value)} disabled={!selectableMembers}>
              <option value="">My account</option>
              {selectableMembers?.map((member, index) => (
                <option key={member.uid} value={member.uid}>
                  {formatStealthName(member.name, index)}
                  {member.role === "owner" ? " · Owner (view only)" : ""}
                  {!isStealthMode && selectableMembers.some((other) => other.uid !== member.uid && other.name === member.name)
                    ? ` · ${member.uid.slice(-6)}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          {failed ? (
            <p role="status" className="text-sm text-ledger-amber">
              Couldn’t load personal ledgers.{" "}
              <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>Retry</button>
            </p>
          ) : !selectableMembers && <p role="status" className="text-xs text-ledger-gray">Loading personal ledgers…</p>}
        </div>
      )}
      {!selectedId || selected ? (
        <PersonalLedgerSection key={selected?.uid ?? ledgerUser?.uid}
          targetUserId={selected?.uid} targetUserName={selected?.name} readOnly={selected?.role === "owner"} />
      ) : selectableMembers && (
        <p role="status" className="text-sm text-ledger-amber">
          This personal ledger is unavailable.{" "}
          <button type="button" className="underline" onClick={() => chooseLedger("")}>Open my ledger</button>
        </p>
      )}
    </div>
  );
}
