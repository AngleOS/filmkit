import { Heading, Text, VStack } from "@angleos/ui";
import type { ReactNode } from "react";

// A section as a beat of a brief: its number, its timecode on the page's reel, a slate kicker, the title and the
// content. Padding steps up with the screen: 64 px on a phone, 96 on a tablet, 128 on a desktop.
export function Beat({
  id,
  n,
  tc,
  kicker,
  title,
  children,
  className,
}: {
  id: string;
  n: string;
  tc: string;
  kicker: string;
  title: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <VStack
      as="section"
      id={id}
      aria-labelledby={`${id}-title`}
      className={`beat-section scroll-mt-14 py-16 sm:scroll-mt-16 sm:py-24 lg:py-32 ${className ?? ""}`}
    >
      <VStack className="shell">
        <Text as="p" className="kicker mb-4 text-[12px] sm:mb-5">
          <Text as="span" className="text-[12px] text-pear">
            {n}
          </Text>
          <Text as="span" aria-hidden="true" className="h-px w-8 bg-line" />
          <Text as="span" className="text-[12px]">
            {kicker}
          </Text>
          <Text
            as="span"
            aria-hidden="true"
            className="ml-auto hidden text-[12px] tabular-nums sm:inline"
          >
            {tc}
          </Text>
        </Text>
        <Heading
          level={2}
          id={`${id}-title`}
          className="display mb-10 max-w-[18ch] text-[clamp(2.1rem,8.6vw,4.25rem)] leading-[1.02] tracking-[-0.035em] sm:mb-12"
        >
          {title}
        </Heading>
        {children}
      </VStack>
    </VStack>
  );
}
