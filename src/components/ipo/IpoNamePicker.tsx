import { useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { getIpoCatalog, type CatalogIpo } from "../../services/ipoCatalogService";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSelect?: (ipo: CatalogIpo) => void;
  inputClass: string;
  labelClass: string;
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const searchKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const formatClose = (value: string) => day.format(new Date(`${value}T00:00:00Z`));
const priceBand = ({ priceMin, priceMax }: CatalogIpo) => {
  if (priceMin === null) return priceMax === null ? null : money.format(priceMax);
  if (priceMax === null || priceMin === priceMax) return money.format(priceMin);
  return `${money.format(priceMin)}–${money.format(priceMax)}`;
};

export default function IpoNamePicker({ value, onChange, onSelect, inputClass, labelClass }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<CatalogIpo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [selected, setSelected] = useState<CatalogIpo | null>(null);
  const matches = rows?.filter((ipo) => searchKey(ipo.name).includes(searchKey(value))).slice(0, 10) ?? [];
  const listId = `${id}-options`;

  const showOptions = () => {
    if (!onSelect) return;
    setOpen(true);
    if (rows === null) {
      setFailed(false);
      void getIpoCatalog().then(setRows, () => setFailed(true));
    }
  };
  const closeOptions = () => {
    setOpen(false);
    setHighlight(-1);
  };
  const choose = (ipo: CatalogIpo) => {
    setSelected(ipo);
    closeOptions();
    onSelect?.(ipo);
  };
  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!onSelect || event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      event.preventDefault();
      closeOptions();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) showOptions();
      const next = event.key === "ArrowDown" ? Math.min(highlight + 1, matches.length - 1) : Math.max(highlight - 1, 0);
      setHighlight(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && open && matches[highlight]) {
      event.preventDefault();
      choose(matches[highlight]);
    }
  };

  return (
    <div className="min-w-0" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) closeOptions(); }}>
      <label htmlFor={id} className={labelClass}>IPO Name</label>
      <div className="relative">
        <input ref={input} id={id} type="text" required value={value}
          className={`${inputClass}${onSelect ? " pr-11" : ""}`}
          placeholder={onSelect ? "Search IPOs or enter a name" : undefined}
          role={onSelect ? "combobox" : undefined} aria-autocomplete={onSelect ? "list" : undefined}
          aria-expanded={onSelect ? open : undefined} aria-controls={open ? listId : undefined}
          aria-activedescendant={open && matches[highlight] ? `${listId}-${highlight}` : undefined}
          autoComplete="off" onFocus={showOptions} onKeyDown={handleKey}
          onChange={(event) => {
            setSelected(null);
            setHighlight(-1);
            onChange(event.target.value);
            if (!open) showOptions();
          }} />
        {onSelect && (
          <button type="button" aria-label={open ? "Close IPO suggestions" : "Show IPO suggestions"}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-ledger-gray"
            onMouseDown={(event) => event.preventDefault()} onClick={() => {
              if (open) closeOptions();
              else { input.current?.focus(); showOptions(); }
            }}>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-1.5 rounded-lg border border-ledger-line bg-[#151d25]">
          <ul id={listId} role="listbox" aria-label="IPO suggestions" className="max-h-56 overflow-y-auto overscroll-contain">
            {matches.map((ipo, index) => (
              <li key={ipo.id} id={`${listId}-${index}`} role="option" aria-selected={index === highlight}
                className={`cursor-pointer border-b border-ledger-line/50 px-3 py-2.5 last:border-0 hover:bg-white/5 ${index === highlight ? "bg-white/10" : ""}`}
                onMouseDown={(event) => event.preventDefault()} onClick={() => choose(ipo)}>
                <span className="block text-sm font-medium text-white">{ipo.name}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ledger-gray">
                  {ipo.closeDate && <span>Closes {formatClose(ipo.closeDate)}</span>}
                  {priceBand(ipo) && <span>{priceBand(ipo)}</span>}
                  {ipo.lotSize && <span>{ipo.lotSize} shares per lot</span>}
                </span>
              </li>
            ))}
          </ul>
          {!matches.length && (
            <p role="status" className="px-3 py-2.5 text-xs text-ledger-gray">
              {failed ? "IPO catalog unavailable. Enter the name manually."
                : rows === null ? "Loading IPOs…" : "No matches. You can enter the name manually."}
            </p>
          )}
        </div>
      )}
      {selected && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ledger-gray">
          {selected.closeDate && <span>Apply by {formatClose(selected.closeDate)}</span>}
          {priceBand(selected) && <span>{priceBand(selected)}</span>}
          {selected.lotSize && <span>{selected.lotSize} shares per lot</span>}
          {selected.gmp !== null && <span>GMP (unofficial) {money.format(selected.gmp)}{" "}
            <a className="text-ledger-blue underline" href="https://investorgain.com/report/live-ipo-gmp/331/" target="_blank" rel="noreferrer">InvestorGain</a>
          </span>}
          {selected.listingGainPercent !== null && <span>Listing-day gain {selected.listingGainPercent > 0 ? "+" : ""}{selected.listingGainPercent}%</span>}
        </div>
      )}
      {onSelect && (
        <p className="mt-1.5 text-xs text-ledger-gray">
          Search from Jan 2026 or type a name manually.{" "}
          <a href="https://theipolist.in/ipo-data" target="_blank" rel="noreferrer" className="text-ledger-blue underline">
            The IPO List (theipolist.in)
          </a>
        </p>
      )}
    </div>
  );
}
