import { HStack, Text, VStack } from "@angleos/ui";
import { Lockup } from "@/components/lockup";
import { asset } from "@/lib/content";

const NAV = [
  ["#examples", "Examples"],
  ["#how", "How it works"],
  ["#agents", "Agents"],
  ["#kit", "The kit"],
] as const;

// Sticky site header shared by `/` and `/404` so cross-document view transitions keep it still
// (`data-page-transition="header"` → `view-transition-name: page-header`) while the page fades under it.
export function Header({ home = true }: { home?: boolean }) {
  const prefix = home ? "" : asset("/");
  return (
    <VStack as="header" data-page-transition="header" className="site-header">
      <HStack
        as="nav"
        aria-label="Main"
        gap={{ base: "md", sm: "lg" }}
        className="shell h-14 sm:h-16"
      >
        <a
          href={home ? "#top" : asset("/")}
          className="min-w-0 text-[16px] min-[380px]:text-[19px] sm:text-[22px]"
          aria-label="Angle Filmkit, home"
        >
          <Lockup />
        </a>
        <HStack
          as="ul"
          className="ml-auto hidden gap-7 whitespace-nowrap text-[14px] text-muted-foreground lg:flex"
        >
          {NAV.map(([href, label]) => (
            <Text as="li" key={href} className="text-[14px]">
              <a className="nav-link" href={`${prefix}${href}`}>
                {label}
              </a>
            </Text>
          ))}
        </HStack>
        <a href={`${prefix}#install`} className="btn-pear ml-auto shrink-0 lg:ml-0">
          Install
        </a>
      </HStack>
    </VStack>
  );
}
