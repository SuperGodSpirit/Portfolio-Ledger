import { createContext, useContext, useState, useEffect, ReactNode } from "react";

type StealthContextType = {
  isStealthMode: boolean;
  toggleStealthMode: () => void;
  formatStealthName: (name: string, index?: number) => string;
  formatStealthMoney: (formattedValue: string) => string;
};

const StealthContext = createContext<StealthContextType | undefined>(undefined);

export const StealthProvider = ({ children }: { children: ReactNode }) => {
  const [isStealthMode, setIsStealthMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("pl_stealth_mode") === "true";
    } catch {
      return false;
    }
  });

  const toggleStealthMode = () => {
    setIsStealthMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("pl_stealth_mode", String(next));
      } catch (e) {
        console.warn("Could not save stealth mode state", e);
      }
      return next;
    });
  };

  const formatStealthName = (name: string, index?: number): string => {
    if (!isStealthMode) return name;
    if (typeof index === "number") {
      return `Member #${index + 1}`;
    }
    // Mask name with first initial + ***
    return name.length > 1 ? `${name[0]}•••••` : "Member";
  };

  const formatStealthMoney = (formattedValue: string): string => {
    if (!isStealthMode) return formattedValue;
    return "₹••••••";
  };

  return (
    <StealthContext.Provider
      value={{
        isStealthMode,
        toggleStealthMode,
        formatStealthName,
        formatStealthMoney,
      }}
    >
      {children}
    </StealthContext.Provider>
  );
};

export const useStealth = () => {
  const context = useContext(StealthContext);
  if (!context) {
    throw new Error("useStealth must be used within a StealthProvider");
  }
  return context;
};
