import { Loader2 } from "lucide-react";

interface LoadingSpinnerProps {
  label?: string;
  fullScreen?: boolean;
}

export function LoadingSpinner({ label = "Loading...", fullScreen = false }: LoadingSpinnerProps) {
  const content = (
    <div className="flex flex-col items-center justify-center gap-3 py-10 text-slate-600">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-700" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-500">{label}</p>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6fbf8] px-4">
        {content}
      </div>
    );
  }

  return content;
}
