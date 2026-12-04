import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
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
  useEffect(() => {
    if (isPhone) return;
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={closeDisabled ? undefined : onClose}
    >
      <div 
        className={`relative w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded border border-ledger-line bg-ledger-panel p-6 shadow-ledger max-sm:p-4 max-xl:min-w-0 max-xl:max-h-[90dvh] max-xl:overscroll-contain max-xl:[overflow-wrap:anywhere]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id="modal-title" className="text-lg font-semibold text-white">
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
    </div>
  );
};

export default Modal;
