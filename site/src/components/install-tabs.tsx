"use client";

import {
  Grid,
  HapticsProvider,
  HStack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  VStack,
} from "@angleos/ui";
import { CopyCommand } from "./copy-command";

export type InstallPath = {
  id: string;
  tab: string;
  command: string;
  notes: string[];
  multiline?: boolean;
};

// The ways in, as WAI-ARIA tabs: your agent first (it does everything), then npx, then one line per OS.
// HapticsProvider sits here (around the site's only selection control) rather than wrapping the root layout so
// tabs stay silent on phones (AngleOS/design#180) without adding a root client boundary to the entire document.
export function InstallTabs({ paths }: { paths: InstallPath[] }) {
  const firstId = paths[0]?.id ?? "";

  return (
    <HapticsProvider enabled={false}>
      <Tabs defaultValue={firstId} className="gap-6">
        <TabsList
          variant="line"
          aria-label="How to install"
          className="tab-list flex w-full max-w-none items-center justify-start gap-1 overflow-y-visible rounded-none border-b border-line p-0 group-data-horizontal/tabs:h-auto"
        >
          {paths.map((p) => (
            <TabsTrigger
              key={p.id}
              value={p.id}
              className="h-auto min-h-11 flex-none rounded-none border-0 px-[0.85rem] py-[0.7rem] text-[15px] font-medium text-muted-foreground hover:text-foreground data-active:text-foreground dark:data-active:border-transparent group-data-horizontal/tabs:after:inset-x-3 group-data-horizontal/tabs:after:bottom-[-1px]"
            >
              {p.tab}
            </TabsTrigger>
          ))}
        </TabsList>
        {paths.map((p) => (
          <TabsContent key={p.id} value={p.id} className="text-base">
            <VStack gap="md">
              <CopyCommand command={p.command} label={`${p.tab} command`} multiline={p.multiline} />
              <Grid
                as="ul"
                columns={{ base: 1, sm: 2 }}
                className="gap-x-8 gap-y-2.5 text-[15px] leading-relaxed text-muted-foreground"
              >
                {p.notes.map((n) => (
                  <HStack as="li" key={n} gap="sm" align="start">
                    <Text
                      as="span"
                      aria-hidden="true"
                      className="mt-[0.7em] h-px w-3 shrink-0 bg-pear text-[15px]"
                    />
                    <Text as="span" className="text-[15px] leading-relaxed">
                      {n}
                    </Text>
                  </HStack>
                ))}
              </Grid>
            </VStack>
          </TabsContent>
        ))}
      </Tabs>
    </HapticsProvider>
  );
}
