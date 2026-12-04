import { useEffect, useState, type FormEvent } from "react";
import { DISPLAY_NAME_MAX_LENGTH, updateDisplayName } from "../../services/userService";
import Button from "../ui/Button";

type DisplayNameFormProps = {
  uid: string;
  currentName: string;
  onSaved?: (name: string) => void;
};

export default function DisplayNameForm({ uid, currentName, onSaved }: DisplayNameFormProps) {
  const [name, setName] = useState(currentName);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => setName(currentName), [currentName]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !name.trim() || name.trim() === currentName) return;
    setSaving(true);
    setFeedback(null);
    try {
      const savedName = await updateDisplayName(uid, name);
      setName(savedName);
      setFeedback({ error: false, text: "Display name saved." });
      onSaved?.(savedName);
    } catch {
      setFeedback({ error: true, text: "Couldn’t save the display name. Try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={save}>
      <label className="block text-sm font-medium text-ledger-label">
        Display name
        <input
          className="mt-2 min-h-12 w-full rounded border border-ledger-line bg-ledger-input px-4 text-white outline-none focus:border-ledger-green"
          value={name}
          onChange={event => { setName(event.target.value); setFeedback(null); }}
          autoComplete="name"
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          disabled={saving}
          required
        />
      </label>
      <Button type="submit" variant="secondary" disabled={saving || !name.trim() || name.trim() === currentName}>
        {saving ? "Saving…" : "Save name"}
      </Button>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-ledger-error-text" : "text-sm text-ledger-green"}>
          {feedback.text}
        </p>
      )}
    </form>
  );
}
