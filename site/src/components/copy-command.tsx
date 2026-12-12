"use client";

import { CopyButton, HStack, Text } from "@angleos/ui";

// A command to paste, with a copy button that announces when it copied.
export function CopyCommand({
  command,
  label,
  multiline = false,
}: {
  command: string;
  label: string;
  multiline?: boolean;
}) {
  return (
    <HStack
      gap="sm"
      align="start"
      className="cmd group relative rounded-[8px] border border-line bg-night-2 py-2 pr-2 pl-4"
    >
      {!multiline && (
        <Text
          as="span"
          aria-hidden="true"
          className="select-none py-1.5 font-mono text-[13px] leading-6 text-pear sm:text-[14px]"
        >
          $
        </Text>
      )}
      <code
        className={`min-w-0 flex-1 py-1.5 font-mono text-[13px] leading-6 text-ink [overflow-wrap:anywhere] sm:text-[14px] ${multiline ? "max-h-80 overflow-auto whitespace-pre-wrap" : "sm:overflow-x-auto sm:whitespace-nowrap"}`}
      >
        {command}
      </code>
      <CopyButton
        text={command}
        label={`Copy ${label}`}
        className="size-11 shrink-0 rounded-[4px] border-0 text-muted-foreground hover:bg-line hover:text-foreground dark:hover:bg-line"
      />
    </HStack>
  );
}
