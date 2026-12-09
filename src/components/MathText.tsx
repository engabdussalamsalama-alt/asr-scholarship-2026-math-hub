import React from 'react';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders Bengali math prose with clean stacked vertical fractions (e.g. ১/২, ৩/২০, ১ ১/২)
 * while preserving ordinary text and dates like ০০:০০.
 */
export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  // Match mixed fractions like "১ ১/২" or simple fractions like "৩/২০" (avoid matching URLs or dates)
  const tokenRegex = /([০-৯0-9]+\s+[০-৯0-9]+\/[০-৯0-9]+|[০-৯0-9]+\/[০-৯0-9]+)/g;
  const parts = text.split(tokenRegex);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (!part) return null;
        const mixed = part.match(/^([০-৯0-9]+)\s+([০-৯0-9]+)\/([০-৯0-9]+)$/);
        if (mixed) {
          return (
            <span key={idx} className="inline-flex items-center gap-0.5 align-middle font-semibold">
              <span>{mixed[1]}</span>
              <span className="math-frac">
                <span className="math-frac-num">{mixed[2]}</span>
                <span className="math-frac-den">{mixed[3]}</span>
              </span>
            </span>
          );
        }
        const simple = part.match(/^([০-৯0-9]+)\/([০-৯0-9]+)$/);
        if (simple) {
          return (
            <span key={idx} className="math-frac">
              <span className="math-frac-num">{simple[1]}</span>
              <span className="math-frac-den">{simple[2]}</span>
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};
