/** The overall score as a dial out of 5, echoing the Talentz mark. */
export function ScoreDial({ score, className }: { score: number; className?: string }) {
  const r = 48;
  const circumference = 2 * Math.PI * r;
  const filled = (Math.min(5, Math.max(0, score)) / 5) * circumference;
  return (
    <svg viewBox="0 0 120 120" className={className} role="img" aria-label={`Overall score ${score.toFixed(2)} out of 5`}>
      <circle cx="60" cy="60" r={r} fill="none" strokeWidth="11" className="stroke-white/15 print:stroke-border" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        strokeWidth="11"
        strokeDasharray={`${filled} ${circumference}`}
        transform="rotate(-90 60 60)"
        className="stroke-[#5fa394] print:stroke-primary"
      />
      <text
        x="60"
        y="63"
        textAnchor="middle"
        className="fill-white font-serif text-[28px] font-semibold print:fill-foreground"
      >
        {score.toFixed(2)}
      </text>
      <text x="60" y="81" textAnchor="middle" className="fill-[#9fc2ba] text-[10px] print:fill-muted-foreground">
        out of 5
      </text>
    </svg>
  );
}
