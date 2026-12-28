import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

import { ECO_TRANSITIONS, ecoStaggerItemVariants } from "../../shared/motion/tokens";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: "default" | "emerald" | "amber" | "red";
}

const TONE_MAP = {
  default: "border-[#123D2C]/10 bg-[#F0F5F1] text-[#17251D]",
  emerald: "border-[#16865B]/20 bg-[#E8F5EE] text-[#16865B]",
  amber: "border-[#D99A24]/25 bg-[#D99A24]/10 text-[#D99A24]",
  red: "border-[#D94F4F]/25 bg-[#D94F4F]/10 text-[#D94F4F]",
};

export function StatCard({ label, value, hint, icon: Icon, tone = "default" }: StatCardProps) {
  return (
    <motion.div
      variants={ecoStaggerItemVariants}
      whileHover={{ y: -2 }}
      transition={ECO_TRANSITIONS.fast}
      className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs transition-[border-color,box-shadow] hover:border-[#16865B]/25 hover:shadow-sm sm:p-5"
    >
      <div className="flex items-start justify-between gap-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">{label}</p>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border sm:h-9 sm:w-9 ${TONE_MAP[tone]}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <p className="font-display mt-2.5 text-xl font-bold tracking-tight text-[#17251D] sm:mt-3 sm:text-2xl">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-[#66756B]">{hint}</p>}
    </motion.div>
  );
}
