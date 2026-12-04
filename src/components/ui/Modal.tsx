import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { usePhoneLayout } from "../../hooks/usePhoneLayout";
import PhoneSheet from "../phone/PhoneSheet";

type ModalProps = {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  children: ReactNode;
  maxWidth?: string;
};

const Modal = ({ title, isOpen, onClose, closeDisabled = false, children, maxWidth = "max-w-md" }: ModalProps) => {
  const isPhone = usePhoneLayout();
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (isPhone || !isOpen || !dialog) return;
    dialog.showModal();
    return () => {
      dialog.close();
    };
  }, [isOpen, isPhone]);

  if (!isOpen) {
    return null;
  }

  if (isPhone) {
    return (
      <PhoneSheet title={title} isOpen={isOpen} onClose={onClose} closeDisabled={closeDisabled}>
        {children}
      </PhoneSheet>
    );
  }

  return (
    <dialog
      ref={ref}
      className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center overflow-hidden bg-black/70 px-4 text-inherit backdrop:bg-transparent"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onClick={(event) => { if (!closeDisabled && event.target === event.currentTarget) onClose(); }}
    >
      <div 
        className={`relative w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded border border-ledger-line bg-ledger-panel p-6 shadow-ledger max-sm:p-4 max-xl:min-w-0 max-xl:max-h-[90dvh] max-xl:overscroll-contain max-xl:[overflow-wrap:anywhere]`}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold text-white">
            {title}
          </h2>
          <button
            type="button"
            className="max-xl:shrink-0 text-ledger-muted hover:text-red-400 transition-colors disabled:opacity-60"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Close modal"
          >
            <X size={28} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};

export default Modal;
