import React, { createContext, useContext, useEffect, useState } from "react";
import { api } from "../api/client";
import type { GlobalFilter, MetaOptions, SampleMetadata } from "../types/api";

interface FilterContextValue {
  filter: GlobalFilter;
  setFilter: React.Dispatch<React.SetStateAction<GlobalFilter>>;
  updateFilter: (patch: Partial<GlobalFilter>) => void;
  resetFilter: () => void;
  meta: MetaOptions | null;
  sampleMeta: SampleMetadata | null;
  setSampleMeta: (m: SampleMetadata | null) => void;
}

export const DEFAULT_FILTER: GlobalFilter = {
  year_min: 2001,
  year_max: 2024,
  towns: [],
  property_categories: [],
  residential_subtypes: [],
  arms_length_only: true,
  outlier_method: "p1_p99",
  valid_price_only: true,
};

const FilterContext = createContext<FilterContextValue | null>(null);

export const FilterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [filter, setFilter] = useState<GlobalFilter>(DEFAULT_FILTER);
  const [meta, setMeta] = useState<MetaOptions | null>(null);
  const [sampleMeta, setSampleMeta] = useState<SampleMetadata | null>(null);

  useEffect(() => {
    api.getMeta().then(setMeta).catch(console.error);
  }, []);

  const updateFilter = (patch: Partial<GlobalFilter>) => {
    setFilter((prev) => ({ ...prev, ...patch }));
  };

  const resetFilter = () => setFilter(DEFAULT_FILTER);

  return (
    <FilterContext.Provider
      value={{ filter, setFilter, updateFilter, resetFilter, meta, sampleMeta, setSampleMeta }}
    >
      {children}
    </FilterContext.Provider>
  );
};

export function useGlobalFilter() {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error("useGlobalFilter must be used within FilterProvider");
  return ctx;
}
