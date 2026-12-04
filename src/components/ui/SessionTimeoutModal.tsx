import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Button from "./Button";
import { usePhoneLayout } from "../../hooks/usePhoneLayout";
import PhoneSheet from "../phone/PhoneSheet";

type SessionTimeoutModalProps = {
  isOpen: boolean;
  onStayLoggedIn: () => void;
  onLogoutNow: () => void;
};

const SessionTimeoutModal = ({ isOpen, onStayLoggedIn, onLogoutNow }: SessionTimeoutModalProps) => {
  const [countdown, setCountdown] = useState(60);
  const isPhone = usePhoneLayout();
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (isPhone || !isOpen || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isOpen, isPhone]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (isOpen) {
      setCountdown(60); // Reset to 60 whenever opened
      timer = setInterval(() => {
        setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const notice = (
    <>
      <p className="mb-6 text-sm text-[#8793a3]">
          You have been inactive and will be signed out in <strong className="text-ledger-green">{countdown} seconds</strong>.
      </p>

      <div className="flex flex-col gap-3">
        <Button variant="primary" onClick={onStayLoggedIn} className="w-full justify-center">
          Stay Logged In
        </Button>
        <Button variant="secondary" onClick={onLogoutNow} className="w-full justify-center">
          Logout Now
        </Button>
      </div>
    </>
  );

  if (isPhone) {
    return <PhoneSheet title="Session Expiring" isOpen onClose={onStayLoggedIn}>{notice}</PhoneSheet>;
  }

  return (
    <dialog ref={ref} aria-labelledby={titleId}
      className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-black/60 text-inherit backdrop-blur-sm backdrop:bg-transparent max-xl:p-4"
      onCancel={(event) => {
        event.preventDefault();
        onStayLoggedIn();
      }}>
      <div className="w-full max-w-sm max-xl:max-h-full max-xl:overflow-y-auto rounded border border-ledger-line bg-ledger-panel p-6 shadow-2xl">
        <h2 id={titleId} className="text-xl font-semibold text-white mb-2">Session Expiring</h2>
        {notice}
      </div>
    </dialog>
  );
};

export default SessionTimeoutModal;
