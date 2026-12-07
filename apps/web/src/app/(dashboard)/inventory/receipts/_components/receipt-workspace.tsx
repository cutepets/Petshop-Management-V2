import React from 'react';

export interface ReceiptWorkspaceProps {
  children?: React.ReactNode;
}

export function ReceiptWorkspace({ children }: ReceiptWorkspaceProps) {
  return (
    <div className="border-border bg-background-secondary shadow-xs flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border">
      {children}
    </div>
  );
}
