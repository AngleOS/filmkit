// The ANGLE lockup (@angleos/brand, via scripts/angle-theme.js) with FILMKIT beside it, set in Geist Mono like the
// films' hero. The logo is Angle's trademark.
import { Text } from "@angleos/ui";
import { ICON_PATHS, LOCKUP_VIEWBOX, MARK_VIEWBOX, WORD_PATHS } from "@/lib/angle-brand";

export function AngleMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={MARK_VIEWBOX} aria-hidden="true" focusable="false">
      <g fill="var(--color-pear)">
        {ICON_PATHS.map((d) => (
          <path key={d.slice(0, 24)} d={d} />
        ))}
      </g>
    </svg>
  );
}

export function Lockup({ className, product = true }: { className?: string; product?: boolean }) {
  return (
    <Text
      as="span"
      className={`inline-flex items-center gap-3 text-[1em] leading-[inherit] ${className ?? ""}`}
    >
      <svg className="h-[0.9em] w-auto" viewBox={LOCKUP_VIEWBOX} role="img" aria-label="Angle">
        <g fill="var(--color-pear)">
          {ICON_PATHS.map((d) => (
            <path key={d.slice(0, 24)} d={d} />
          ))}
        </g>
        <g fill="var(--color-ink)">
          {WORD_PATHS.map((d) => (
            <path key={d.slice(0, 24)} d={d} />
          ))}
        </g>
      </svg>
      {product && (
        <Text
          as="span"
          className="font-mono text-[0.62em] leading-[inherit] tracking-[0.32em] text-pear uppercase"
        >
          Filmkit
        </Text>
      )}
    </Text>
  );
}
