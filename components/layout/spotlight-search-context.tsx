"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type SpotlightSearchContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
};

const SpotlightSearchContext = createContext<SpotlightSearchContextValue | null>(
  null
);

export function SpotlightSearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((current) => !current), []);

  const value = useMemo(
    () => ({ open, setOpen, toggle }),
    [open, toggle]
  );

  return (
    <SpotlightSearchContext.Provider value={value}>
      {children}
    </SpotlightSearchContext.Provider>
  );
}

export function useSpotlightSearch() {
  const ctx = useContext(SpotlightSearchContext);
  if (!ctx) {
    throw new Error("useSpotlightSearch must be used within SpotlightSearchProvider");
  }
  return ctx;
}

export function useSpotlightSearchOptional() {
  return useContext(SpotlightSearchContext);
}