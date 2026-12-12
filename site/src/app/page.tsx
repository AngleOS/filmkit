import { Grid, Heading, HStack, Stack, Text, VStack, Wrap } from "@angleos/ui";
import { ArrowDown, ArrowRight } from "lucide-react";
import { Beat } from "@/components/beat";
import { CopyCommand } from "@/components/copy-command";
import { FilmStill } from "@/components/film-still";
import { FormatSwitcher } from "@/components/format-switcher";
import { InstallTabs } from "@/components/install-tabs";
import { Lockup } from "@/components/lockup";
import { Viewfinder } from "@/components/viewfinder";
import {
  agentApps,
  agentPrompt,
  asset,
  examples,
  installPaths,
  kit,
  REPO_URL,
  steps,
  tools,
} from "@/lib/content";

const NAV = [
  ["#examples", "Examples"],
  ["#how", "How it works"],
  ["#agents", "Agents"],
  ["#kit", "The kit"],
] as const;

export default function Home() {
  const prompt = agentPrompt();
  const landscape = examples.filter((e) => e.id !== "hook");
  const hook = examples.find((e) => e.id === "hook");
  return (
    <>
      <VStack as="header" className="site-header">
        <HStack
          as="nav"
          aria-label="Main"
          gap={{ base: "md", sm: "lg" }}
          className="shell h-14 sm:h-16"
        >
          <a
            href="#top"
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
                <a className="nav-link" href={href}>
                  {label}
                </a>
              </Text>
            ))}
          </HStack>
          <a href="#install" className="btn-pear ml-auto shrink-0 lg:ml-0">
            Install
          </a>
        </HStack>
      </VStack>

      <VStack as="main" id="main">
        <VStack as="section" id="top" aria-labelledby="hero-title" className="hero">
          <Grid
            columns={1}
            gap={{ base: "2xl", lg: "3xl" }}
            className="shell pt-12 pb-16 sm:pt-16 sm:pb-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:pt-24 lg:pb-28"
          >
            <VStack className="min-w-0">
              <Text as="p" className="kicker mb-5 text-[12px] sm:mb-6">
                <Text as="span" aria-hidden="true" className="tick" />A brief in · every format out
              </Text>
              <Heading
                level={1}
                id="hero-title"
                className="display text-[clamp(2.75rem,11.5vw,6.6rem)] leading-[1.02] tracking-[-0.035em] lg:text-[clamp(4.5rem,7vw,6.6rem)]"
              >
                Your agent makes the{" "}
                <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                  film.
                </Text>
              </Heading>
              <Text
                tone="muted"
                className="lead mt-6 text-[17px] leading-[1.6] sm:mt-7 sm:text-[19px] sm:leading-[1.55]"
              >
                Write a brief. Your agent builds the film from scenes with taste, checks every
                format, looks at its own frames and renders it, with sound and captions. You review
                it like code.
              </Text>
              <VStack gap="md" className="mt-8 max-w-[34rem] sm:mt-9">
                <CopyCommand command="npx -y filmkit setup" label="install command" />
                <Wrap className="gap-x-6 gap-y-3 text-[15px]">
                  <a href="#install" className="link-arrow">
                    Or paste one prompt into your agent
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </a>
                  <a href={REPO_URL} className="link-arrow text-muted-foreground">
                    GitHub
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </a>
                </Wrap>
              </VStack>
            </VStack>
            <VStack className="rise min-w-0 lg:pt-12">
              <FormatSwitcher />
            </VStack>
          </Grid>
        </VStack>

        <Beat
          id="examples"
          n="01"
          tc="00:00:08:00"
          kicker="Examples"
          title={
            <>
              Made with the kit.{" "}
              <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                Every frame.
              </Text>
            </>
          }
        >
          <Viewfinder label="Teaser · 16:9 · 7 s" className="mb-14 sm:mb-16">
            <FilmStill
              poster={asset("/media/teaser.webp")}
              posterVariants={[
                { src: asset("/media/teaser-480.webp"), width: 480 },
                { src: asset("/media/teaser.webp"), width: 960 },
              ]}
              sizes="(min-width: 1200px) 1136px, calc(100vw - 40px)"
              width={960}
              height={540}
              loop={asset("/media/teaser.mp4")}
              ratio="16 / 9"
              label="Angle Filmkit's teaser: the Angle Filmkit lockup, 'Your agent makes the film.', and four format frames, 16:9, 1:1, 4:5 and 9:16, over the brand lines."
            />
          </Viewfinder>
          <Grid
            columns={1}
            className="gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_270px] lg:items-start"
          >
            <Grid as="ul" columns={{ base: 1, sm: 2 }} className="gap-x-8 gap-y-11">
              {landscape.map((e) => (
                <VStack as="li" key={e.id} className="min-w-0">
                  <ExampleFilm {...e} />
                </VStack>
              ))}
              <VStack as="li" className="min-w-0">
                <a href="#install" className="your-film group">
                  <Text
                    as="span"
                    className="display text-[clamp(1.6rem,6vw,2.1rem)] leading-[1.02] tracking-[-0.035em] text-ink"
                  >
                    Your film{" "}
                    <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                      here.
                    </Text>
                  </Text>
                  <Text
                    as="span"
                    tone="muted"
                    className="inline-flex items-center justify-center gap-2 text-[15px] transition-colors group-hover:text-pear"
                  >
                    Paste one prompt into your agent
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Text>
                </a>
              </VStack>
            </Grid>
            {hook && (
              <VStack className="examples-vertical">
                <ExampleFilm {...hook} />
              </VStack>
            )}
          </Grid>
          <Text tone="muted" className="footnote mt-12 text-[12px] tracking-[0.08em]">
            Example data. Each film is a few dozen lines of HTML.
          </Text>
        </Beat>

        <Beat
          id="how"
          n="02"
          tc="00:00:20:00"
          kicker="How it works"
          title={
            <>
              A brief in.{" "}
              <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                A film out.
              </Text>
            </>
          }
          className="bg-night-2"
        >
          <Grid
            as="ol"
            columns={{ base: 1, sm: 2, lg: 3 }}
            className="gap-px overflow-hidden rounded-[8px] border border-line bg-line"
          >
            {steps.map((s, i) => (
              <VStack as="li" key={s.title} gap="sm" className="bg-night-2 p-6 sm:p-7">
                <HStack
                  justify="between"
                  className="font-mono text-[12px] tracking-[0.14em] text-muted-foreground"
                >
                  <Text as="span" className="text-[12px] text-pear">
                    {String(i + 1).padStart(2, "0")}
                  </Text>
                  <Text as="span" aria-hidden="true" className="text-[12px] tabular-nums">
                    {s.tc}
                  </Text>
                </HStack>
                <Heading
                  level={3}
                  className="text-[21px] font-semibold tracking-[-0.02em] text-ink sm:text-[22px]"
                >
                  {s.title}
                </Heading>
                <Text tone="muted" className="body-sm text-[15px] leading-[1.65]">
                  {s.body}
                </Text>
              </VStack>
            ))}
          </Grid>
          <Text
            tone="muted"
            className="body mt-8 max-w-[48rem] text-[16px] leading-[1.65] sm:text-[17px]"
          >
            It's the workflow that made Angle's launch film, eight feature clips and three vertical
            hooks, written down as a skill your agent follows:{" "}
            <code className="font-mono text-[0.92em] text-ink">skills/filmkit/SKILL.md</code>.
          </Text>
        </Beat>

        <Beat
          id="agents"
          n="03"
          tc="00:00:32:00"
          kicker="Built for agents"
          title={
            <>
              Your agent drives.{" "}
              <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                It sees its own frames.
              </Text>
            </>
          }
        >
          <Grid
            columns={1}
            gap={{ base: "2xl", lg: "3xl" }}
            className="lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
          >
            <VStack className="min-w-0">
              <Text
                tone="muted"
                className="body mb-7 max-w-[38rem] text-[16px] leading-[1.65] sm:text-[17px]"
              >
                Filmkit is an MCP server, a CLI and a skill. Snapshots and contact sheets come back
                as images, so the model looks at what it made, catches the caption that collides in
                9:16, and fixes it before you see it.
              </Text>
              <Grid
                as="dl"
                columns={1}
                className="gap-px overflow-hidden rounded-[8px] border border-line bg-line min-[480px]:grid-cols-2"
              >
                {tools.map(([name, what]) => (
                  <VStack key={name} gap="2xs" className="bg-night px-5 py-4">
                    <Text as="dt" className="font-mono text-[14px] text-pear">
                      {name}
                    </Text>
                    <Text as="dd" tone="muted" className="text-[15px]">
                      {what}
                    </Text>
                  </VStack>
                ))}
              </Grid>
            </VStack>
            <VStack className="min-w-0">
              <Heading
                level={3}
                className="kicker mb-5 text-[12px] font-normal tracking-[0.16em] text-muted-foreground"
              >
                Set up for you in
              </Heading>
              <Wrap as="ul" gap="xs">
                {agentApps.map((a) => (
                  <Text as="li" key={a} className="chip text-[14px]">
                    {a}
                  </Text>
                ))}
              </Wrap>
              <Text tone="muted" className="body-sm mt-6 text-[15px] leading-[1.65]">
                <code className="font-mono text-ink">filmkit setup</code> finds the agent tools on
                your machine and registers the server and skill in each, keeping a backup of every
                config. Undo it with <code className="font-mono text-ink">--remove</code>.
              </Text>
            </VStack>
          </Grid>
        </Beat>

        <Beat
          id="kit"
          n="04"
          tc="00:00:40:00"
          kicker="The kit"
          title={
            <>
              Taste,{" "}
              <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                built in.
              </Text>
            </>
          }
          className="bg-night-2"
        >
          <Grid
            as="ul"
            columns={{ base: 1, sm: 2, lg: 3 }}
            className="gap-x-10 gap-y-10 sm:gap-y-12"
          >
            {kit.map((k) => (
              <VStack as="li" key={k.title} className="kit-item">
                <Heading
                  level={3}
                  className="mb-2.5 text-[19px] font-semibold tracking-[-0.02em] text-ink sm:text-[20px]"
                >
                  {k.title}
                </Heading>
                <Text tone="muted" className="body-sm text-[15px] leading-[1.65]">
                  {k.body}
                </Text>
              </VStack>
            ))}
          </Grid>
        </Beat>

        <Beat
          id="install"
          n="05"
          tc="00:00:48:00"
          kicker="Install"
          title={
            <>
              One line.{" "}
              <Text as="span" className="text-[1em] leading-[inherit] text-pear">
                Or one prompt.
              </Text>
            </>
          }
        >
          <InstallTabs paths={installPaths(prompt)} />
          <Text tone="muted" className="body-sm mt-10 text-[15px] leading-[1.65]">
            Needs Node 20+ and ffmpeg, and the installer handles both. Questions and source on{" "}
            <a className="text-link" href={REPO_URL}>
              GitHub
            </a>
            .
          </Text>
        </Beat>
      </VStack>

      <VStack as="footer" className="border-t border-line">
        <VStack className="shell gap-10 py-16 sm:py-20">
          <Text as="p" className="kicker text-[12px]">
            <Text as="span" className="text-[12px] text-pear">
              06
            </Text>
            <Text as="span" aria-hidden="true" className="h-px w-8 bg-line" />
            <Text as="span" className="text-[12px]">
              End card
            </Text>
            <Text
              as="span"
              aria-hidden="true"
              className="ml-auto hidden text-[12px] tabular-nums sm:inline"
            >
              00:00:56:00
            </Text>
          </Text>
          <Text className="display max-w-[14ch] text-[clamp(2.4rem,9vw,4.6rem)] leading-[1.02] tracking-[-0.035em] text-ink">
            Brief in.{" "}
            <Text as="span" className="text-[1em] leading-[inherit] text-pear">
              Film out.
            </Text>
          </Text>
          <Stack
            direction={{ base: "column", sm: "row" }}
            gap="xl"
            className="sm:items-end sm:justify-between"
          >
            <VStack gap="sm">
              <Text as="span" className="text-[20px] min-[380px]:text-[24px] sm:text-[26px]">
                <Lockup />
              </Text>
              <Text as="span" tone="muted" className="text-[14px]">
                Made by Angle: private AI on open models.
              </Text>
            </VStack>
            <Wrap as="ul" className="gap-x-6 gap-y-3 text-[14px] text-muted-foreground">
              <Text as="li" className="text-[14px]">
                <a className="nav-link" href={REPO_URL}>
                  GitHub
                </a>
              </Text>
              <Text as="li" className="text-[14px]">
                <a className="nav-link" href={`${REPO_URL}/blob/master/LICENSE`}>
                  MIT licence
                </a>
              </Text>
            </Wrap>
          </Stack>
          <Text tone="muted" className="border-t border-line pt-6 text-[13px] leading-relaxed">
            © 2026 Angle. Angle and the Angle logo are trademarks of Angle. Filmkit's code is
            MIT-licensed.
          </Text>
        </VStack>
      </VStack>
    </>
  );
}

function ExampleFilm({
  id,
  title,
  note,
  label,
  ratio,
}: {
  id: string;
  title: string;
  note: string;
  label: string;
  ratio: string;
}) {
  const vertical = ratio === "9 / 16";
  const width = vertical ? 540 : 960;
  const height = vertical ? 960 : 540;
  const smallWidth = vertical ? 280 : 480;
  return (
    <VStack as="figure" gap="md">
      <Viewfinder>
        <FilmStill
          poster={asset(`/media/${id}.webp`)}
          posterVariants={[
            { src: asset(`/media/${id}-${smallWidth}.webp`), width: smallWidth },
            { src: asset(`/media/${id}.webp`), width },
          ]}
          sizes={
            vertical
              ? "(min-width: 1024px) 270px, 280px"
              : "(min-width: 1024px) 397px, (min-width: 640px) 46vw, calc(100vw - 40px)"
          }
          width={width}
          height={height}
          loop={asset(`/media/${id}.mp4`)}
          ratio={ratio}
          label={label}
        />
      </Viewfinder>
      <Text as="figcaption" className="text-[15px] leading-relaxed">
        <Text as="span" className="text-[15px] font-semibold text-ink">
          {title}
        </Text>
        <Text as="span" tone="muted" className="text-[15px]">
          {" "}
          · {note}
        </Text>
      </Text>
    </VStack>
  );
}
