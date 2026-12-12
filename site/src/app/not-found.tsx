import { Button, Heading, HStack, Text, VStack } from "@angleos/ui";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { Header } from "@/components/header";
import { asset } from "@/lib/content";

export const metadata: Metadata = {
  title: "Page not found: Angle Filmkit",
};

// Plain `<a href={asset("/")}>` (not `next/link`) so navigating from 404 to `/` performs a full-document navigation
// that triggers `@angleos/ui/transitions/cross-document.css` and respects SITE_BASE_PATH.
export default function NotFound() {
  return (
    <VStack className="min-h-dvh">
      <Header home={false} />
      <VStack as="main" id="main" grow className="shell justify-center py-20 sm:py-28">
        <VStack gap="lg" align="start" className="max-w-[36rem]">
          <Heading
            level={1}
            className="display text-[clamp(2.25rem,8vw,4rem)] leading-[1.04] tracking-[-0.035em]"
          >
            Page not found
          </Heading>
          <Text tone="muted" className="lead text-[17px] leading-[1.6] sm:text-[19px]">
            There is no page at this address. Angle Filmkit&apos;s examples, workflow and install
            commands are on the home page.
          </Text>
          <Button asChild className="mt-2 h-10 rounded-full px-5 text-[14px] font-semibold">
            <a href={asset("/")}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Go to the home page
            </a>
          </Button>
        </VStack>
      </VStack>
      <VStack as="footer" className="border-t border-line">
        <HStack className="shell py-6">
          <Text tone="muted" className="text-[13px] leading-relaxed">
            © 2026 Angle. Angle and the Angle logo are trademarks of Angle. Filmkit&apos;s code is
            MIT-licensed.
          </Text>
        </HStack>
      </VStack>
    </VStack>
  );
}
