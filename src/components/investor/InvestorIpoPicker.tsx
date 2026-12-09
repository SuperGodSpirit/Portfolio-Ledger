import { useId, useLayoutEffect, useRef, useState } from "react";
import { formatInvestorDay } from "../../utils/investorMoney";

export type IpoChoice = { name: string; id?: string; sortDate: string; deadline?: string; lotCost?: number };

export default function InvestorIpoPicker({ choices, value, onChange, inputClass }: {
  choices: IpoChoice[];
  value: string;
  onChange: (value: string) => void;
  inputClass: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const activeRow = useRef<HTMLButtonElement>(null);
  const rows = choices.filter(choice => choice.name.toLowerCase().includes(value.trim().toLowerCase()));

  useLayoutEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (choice: IpoChoice) => {
    onChange(choice.name);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setOpen(false);
        setActive(-1);
      }
    }}>
      <label className="block text-sm">IPO name
        <input className={inputClass} required maxLength={100} value={value} role="combobox"
          aria-autocomplete="list" aria-expanded={open} aria-controls={open ? listId : undefined}
          aria-activedescendant={open && rows[active] ? `${listId}-${active}` : undefined}
          autoComplete="off" placeholder="Search current or past IPOs"
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={event => { onChange(event.target.value); setOpen(true); setActive(-1); }}
          onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive(index => event.key === "ArrowDown" ? Math.min(index + 1, rows.length - 1) : Math.max(index - 1, 0));
            } else if (event.key === "Enter" && open && rows[active]) {
              event.preventDefault();
              choose(rows[active]);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }} />
      </label>
      {open && (
        <div id={listId} role="listbox" aria-label="IPO suggestions"
          className="mt-1 max-h-[12.5rem] overflow-y-auto overscroll-contain rounded border border-ledger-line bg-ledger-ink">
          {rows.map((choice, index) => (
            <button key={choice.name} ref={index === active ? activeRow : undefined}
              id={`${listId}-${index}`} type="button" role="option" tabIndex={-1} aria-selected={index === active}
              className={`flex h-10 w-full items-center justify-between gap-2 border-b border-ledger-line px-2 text-left text-sm hover:bg-white/10 ${index === active ? "bg-white/10" : ""}`}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(choice)}>
              <span className="truncate">{choice.name}</span>
              {choice.deadline && <span className="shrink-0 text-xs text-ledger-gray">{formatInvestorDay(choice.deadline)}</span>}
            </button>
          ))}
          {rows.length === 0 && <p className="p-2 text-sm text-ledger-gray">No matching IPOs.</p>}
        </div>
      )}
    </div>
  );
}
