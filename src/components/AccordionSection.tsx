import React from 'react';
import { ChevronDown } from 'lucide-react';

interface AccordionSectionProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export const AccordionSection: React.FC<AccordionSectionProps> = ({
  title,
  isOpen,
  onToggle,
  children,
}) => {
  return (
    <section className="border-b border-white/8">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-white/[0.03] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#e59a3c]"
      >
        <span className="text-[13px] font-semibold text-[#eef1f6] tracking-wide whitespace-nowrap truncate">
          {title}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#8c96a6] shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#e59a3c]' : ''
          }`}
        />
      </button>
      {isOpen && <div className="px-4 pb-4 pt-1 space-y-3.5">{children}</div>}
    </section>
  );
};
