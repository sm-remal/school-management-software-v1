"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { CardSummary } from "../types/id-card.types";
import { MAX_PRINT } from "../types/id-card.types";

// Pieces shared by the student and staff tabs.

const CardStatus = ({ card }: Readonly<{ card: CardSummary | null }>) =>
  card ? (
    <>
      <span className="font-medium">{card.cardNo}</span>
      {card.isDuplicate ? <span className="ml-1 text-xs text-amber-700">Duplicate</span> : null}
      <span className="block text-xs text-muted-foreground">
        {card.printCount === 0 ? "Not printed yet" : `Printed ${card.printCount} time(s)`}
      </span>
    </>
  ) : (
    <span className="text-muted-foreground">No card yet</span>
  );

const PhotoFlag = ({ hasPhoto }: Readonly<{ hasPhoto: boolean }>) =>
  hasPhoto ? <span>Yes</span> : <span className="font-medium text-amber-700">No photo</span>;

// Which rows are ticked; cleared when the list changes.
const useSelection = () => {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setAll = (ids: readonly string[], on: boolean) => setSelected(on ? new Set(ids) : new Set());
  return { selected, toggle, setAll, clear: () => setSelected(new Set()) };
};

const PrintBar = ({
  count,
  total,
  missingPhotos,
  busy,
  canPrint,
  onPrint,
}: Readonly<{
  count: number;
  total: number;
  missingPhotos: number;
  busy: boolean;
  canPrint: boolean;
  onPrint: () => void;
}>) => (
  <div className="flex flex-wrap items-center gap-3">
    {canPrint ? (
      <Button disabled={busy || count === 0 || count > MAX_PRINT} onClick={onPrint} type="button">
        {busy ? "Preparing…" : `Print ${count} card(s)`}
      </Button>
    ) : null}
    <span className="text-sm text-muted-foreground">
      {count} of {total} selected
      {count > MAX_PRINT ? `. Print at most ${MAX_PRINT} at a time.` : ""}
      {missingPhotos > 0 ? ` · ${missingPhotos} without a photo` : ""}
    </span>
  </div>
);

export { CardStatus, PhotoFlag, PrintBar, useSelection };
