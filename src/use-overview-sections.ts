import { useState, type SyntheticEvent } from "react";

// 两个区域各自开合，随各自的对照名单保留到下次载入场景。
export function useOverviewSections() {
  const [rackOpen, setRackOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  return {
    racks: {
      open: rackOpen,
      onToggle: (event: SyntheticEvent<HTMLDetailsElement>) =>
        setRackOpen(event.currentTarget.open),
    },
    filters: {
      open: filtersOpen,
      onToggle: (event: SyntheticEvent<HTMLDetailsElement>) =>
        setFiltersOpen(event.currentTarget.open),
    },
    reset() {
      setRackOpen(false);
      setFiltersOpen(false);
    },
  };
}

export type OverviewSections = ReturnType<typeof useOverviewSections>;
