import React from 'react';

interface StatusTagProps {
  label: string;
  colorClass: string;
}

export function StatusTag({ label, colorClass }: StatusTagProps) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${colorClass}`}
    >
      {label}
    </span>
  );
}
