import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

type PhoneSheetProps = {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  children: ReactNode;
};

const PhoneSheet = ({ title, isOpen, onClose, closeDisabled = false, children }: PhoneSheetProps) => {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!isOpen || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog ref={ref} className="phone-sheet" aria-labelledby={titleId}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onClick={(event) => { if (!closeDisabled && event.target === event.currentTarget) onClose(); }}>
      <section className="phone-sheet-panel">
        <header className="phone-sheet-heading">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="phone-icon-button disabled:opacity-60" aria-label="Close"
            disabled={closeDisabled} onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="phone-sheet-content">{children}</div>
      </section>
    </dialog>
  );
};

export default PhoneSheet;
