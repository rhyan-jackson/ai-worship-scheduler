import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-page-container
      className={cn(
        "mx-auto flex w-full max-w-5xl flex-col px-4 pb-10 lg:px-6",
        className,
      )}
    >
      {children}
    </div>
  );
}
