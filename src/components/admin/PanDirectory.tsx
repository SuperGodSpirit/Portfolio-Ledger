import { useEffect, useState, type FormEvent } from "react";
import { getPanCards, getPanDetails, savePanDetails } from "../../services/panDirectoryService";
import type { PanDetails, PanSummary } from "../../types/panDirectory";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import Spinner from "../ui/Spinner";

const blank: PanDetails = { alias: "", pan: "", email: "", phone: "", broker: "" };
const inputClass = "mt-1 w-full rounded border border-ledger-line bg-ledger-ink px-3 py-2 text-white";

type Editor = { id: string; edit: boolean; details: PanDetails };

export default function PanDirectory() {
  const [cards, setCards] = useState<PanSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [showPan, setShowPan] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void getPanCards().then(
      data => { if (active) setCards(data); },
      failure => { if (active) setError(failure.message); },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  const editCard = async (id: string) => {
    setOpening(true);
    setError("");
    setFormError("");
    setShowPan(false);
    setCopyStatus("");
    try {
      const details = await getPanDetails(id);
      setEditor({ id, edit: true, details });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t open this PAN record.");
    } finally {
      setOpening(false);
    }
  };

  const update = (field: keyof PanDetails, value: string) => {
    if (field === "pan") setCopyStatus("");
    setEditor(current => current && { ...current, details: { ...current.details, [field]: value } });
  };
  const copyPan = async () => {
    if (!editor?.edit || !/^[A-Z]{5}\d{4}[A-Z]$/.test(editor.details.pan)) return;
    try {
      await navigator.clipboard.writeText(editor.details.pan);
      setCopyStatus("PAN copied.");
    } catch {
      setCopyStatus("Clipboard unavailable. Show the PAN to copy it manually.");
    }
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor || saving) return;
    setSaving(true);
    setFormError("");
    try {
      await savePanDetails(editor.id, editor.edit, editor.details);
      setEditor(undefined);
      setRevision(value => value + 1);
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : "Couldn’t save this PAN record.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">PAN cards</h2>
        <Button type="button" disabled={opening || loading}
          onClick={() => { setFormError(""); setEditor({ id: crypto.randomUUID(), edit: false, details: blank }); }}>
          Add PAN
        </Button>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {loading ? <Spinner label="Loading PAN cards" /> : cards.length === 0 && !error ? (
        <p className="text-sm text-ledger-gray">No PAN cards saved.</p>
      ) : (
        <ul className="divide-y divide-ledger-line">
          {cards.map(card => (
            <li key={card.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="break-words font-medium text-white">{card.alias}</p>
                <p className="text-sm text-ledger-gray"><span className="font-mono">{card.maskedPan}</span>
                  {card.broker && <> · {card.broker}</>}
                </p>
              </div>
              <Button type="button" variant="secondary" disabled={opening}
                aria-label={`View or edit PAN for ${card.alias}`} onClick={() => void editCard(card.id)}>View / edit</Button>
            </li>
          ))}
        </ul>
      )}
      {editor && <Modal title={editor.edit ? "PAN details" : "Add PAN"} isOpen closeDisabled={saving}
        onClose={() => setEditor(undefined)}>
        <form className="space-y-3" autoComplete="off" onSubmit={save}>
          <fieldset disabled={saving} className="space-y-3">
            <label className="block text-sm">Alias
              <input className={inputClass} required maxLength={80} value={editor.details.alias} onChange={e => update("alias", e.target.value)} />
            </label>
            <label className="block text-sm">PAN number
              <input className={`${inputClass} font-mono`} type={editor.edit && !showPan ? "password" : "text"}
                required maxLength={10} autoComplete="off" autoCapitalize="characters"
                spellCheck={false} value={editor.details.pan} onChange={e => update("pan", e.target.value.toUpperCase())} />
            </label>
            {editor.edit && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" onClick={() => setShowPan(visible => !visible)}>
                  {showPan ? "Hide PAN" : "Show PAN"}
                </Button>
                <Button type="button" variant="secondary" onClick={() => void copyPan()}
                  disabled={!/^[A-Z]{5}\d{4}[A-Z]$/.test(editor.details.pan)}>Copy PAN</Button>
                <span role="status" className="text-sm text-ledger-gray">{copyStatus}</span>
              </div>
            )}
            <label className="block text-sm">Email (optional)
              <input className={inputClass} type="email" maxLength={254} value={editor.details.email} onChange={e => update("email", e.target.value)} />
            </label>
            <label className="block text-sm">Phone (optional)
              <input className={inputClass} type="tel" maxLength={32} value={editor.details.phone} onChange={e => update("phone", e.target.value)} />
            </label>
            <label className="block text-sm">Broker or app (optional)
              <input className={inputClass} maxLength={80} list="pan-brokers" value={editor.details.broker} onChange={e => update("broker", e.target.value)} />
              <datalist id="pan-brokers"><option value="Groww" /><option value="Angel One" /></datalist>
            </label>
          </fieldset>
          {formError && <p className="text-sm text-red-400" role="alert">{formError}</p>}
          <Button type="submit" isLoading={saving}>Save PAN</Button>
        </form>
      </Modal>}
    </section>
  );
}
