import { Eye, EyeOff } from "lucide-react";
import { useStealth } from "../../context/StealthContext";

export default function StealthModeButton({ label = "Privacy mode" }: { label?: string }) {
  const { isStealthMode, toggleStealthMode } = useStealth();

  return (
    <button
      type="button"
      onClick={toggleStealthMode}
      aria-pressed={isStealthMode}
      aria-label={label}
      title="Toggle screen-sharing privacy mode"
      className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
        isStealthMode
          ? "border-amber-500/40 bg-amber-500/10 text-ledger-amber"
          : "border-white/10 bg-white/5 text-ledger-gray hover:border-white/20 hover:text-white"
      }`}
    >
      {isStealthMode ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
      <span>{label}</span>
      <span aria-hidden="true">{isStealthMode ? "On" : "Off"}</span>
    </button>
  );
}
