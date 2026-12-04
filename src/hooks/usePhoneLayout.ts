import { useSyncExternalStore } from "react";

const phoneQuery = "(width < 640px)";

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(phoneQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const getSnapshot = () => window.matchMedia(phoneQuery).matches;

export const usePhoneLayout = () => useSyncExternalStore(subscribe, getSnapshot, () => false);
