import { Eye, EyeOff } from "lucide-react";
import { useStealth } from "../../context/StealthContext";

export default function StealthModeButton() {
  const { isStealthMode, toggleStealthMode } = useStealth();

  return (
    <button
      type="button"
      onClick={toggleStealthMode}
      aria-pressed={isStealthMode}
      aria-label="Stealth mode"
      title="Toggle screen-sharing privacy mode"
      className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
        isStealthMode
          ? "border-amber-500/40 bg-amber-500/10 text-ledger-amber"
          : "border-white/10 bg-white/5 text-ledger-gray hover:border-white/20 hover:text-white"
      }`}
    >
      {isStealthMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      <span>Stealth Mode: {isStealthMode ? "ON" : "OFF"}</span>
    </button>
  );
}
