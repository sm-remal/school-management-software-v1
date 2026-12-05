"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type TemporaryPasswordNoticeProps = Readonly<{
  userName: string;
  password: string;
  onDismiss: () => void;
}>;

// Shows a temporary password exactly once. It is never stored by the browser
// app; after dismissing, a new one can only be created by another reset.
const TemporaryPasswordNotice = ({ userName, password, onDismiss }: TemporaryPasswordNoticeProps) => {
  const [copied, setCopied] = useState(false);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-3 border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
      <p className="font-semibold">Temporary password for {userName}</p>
      <p className="font-mono text-lg tracking-wider select-all">{password}</p>
      <ul className="list-disc space-y-1 pl-5 text-xs">
        <li>Give it to the person directly (not in a group chat). It is shown only now.</li>
        <li>They must choose their own password at the first sign-in.</li>
      </ul>
      <div className="flex gap-2">
        <Button onClick={() => void copy()} size="sm" type="button" variant="outline">
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button onClick={onDismiss} size="sm" type="button">
          I have given it
        </Button>
      </div>
    </div>
  );
};

export { TemporaryPasswordNotice };
