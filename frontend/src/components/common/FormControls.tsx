import type { InputHTMLAttributes, SelectHTMLAttributes } from "react";

interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}

export function FormInput({ label, id, error, hint, className = "", ...props }: FormInputProps) {
  const inputId = id ?? props.name ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
        {label}
        {props.required && <span className="ml-1 text-[#16865B]">*</span>}
      </label>
      <input
        id={inputId}
        className={`min-h-[44px] w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#17251D] placeholder:text-[#94A198] transition-colors focus:outline-none focus:ring-2 focus:ring-[#16865B]/20 disabled:bg-[#F0F5F1] disabled:text-[#66756B] ${
          error
            ? "border-[#D94F4F] focus:border-[#D94F4F]"
            : "border-[#123D2C]/15 hover:border-[#123D2C]/30 focus:border-[#16865B]"
        } ${className}`}
        {...props}
      />
      {hint && !error && <p className="text-xs text-[#66756B]">{hint}</p>}
      {error && <p className="text-xs text-[#D94F4F]">{error}</p>}
    </div>
  );
}

interface SelectOption {
  value: string;
  label: string;
}

interface FormSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: SelectOption[];
  error?: string;
  hint?: string;
}

export function FormSelect({
  label,
  id,
  options,
  error,
  hint,
  className = "",
  ...props
}: FormSelectProps) {
  const selectId = id ?? props.name ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
        {label}
        {props.required && <span className="ml-1 text-[#16865B]">*</span>}
      </label>
      <select
        id={selectId}
        className={`min-h-[44px] w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#17251D] transition-colors focus:outline-none focus:ring-2 focus:ring-[#16865B]/20 ${
          error
            ? "border-[#D94F4F] focus:border-[#D94F4F]"
            : "border-[#123D2C]/15 hover:border-[#123D2C]/30 focus:border-[#16865B]"
        } ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-white text-[#17251D]">
            {opt.label}
          </option>
        ))}
      </select>
      {hint && !error && <p className="text-xs text-[#66756B]">{hint}</p>}
      {error && <p className="text-xs text-[#D94F4F]">{error}</p>}
    </div>
  );
}
