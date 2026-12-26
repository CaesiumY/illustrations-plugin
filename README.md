# illustrations

**English** | [한국어](README.ko.md)

Ask your coding agent for artwork, pick from a preview, and get an SVG saved into
your project, in your own theme color where the artwork allows it. Every built-in source has an open license
that allows commercial use.

```
> find an illustration for the empty cart

  (opens a preview of 6 candidates, drawn in your --primary color)
  Which one? I'd save it to public/illustrations/.

> number 2

Saved public/illustrations/woman-shopping-cart.svg
Recolored to #e11d48 (73 places)
```

It also does small pictures for cards and headings, *"put a rocket on this feature
card"*, and hand-drawn marks, *"put a hand-drawn arrow next to the CTA"*.

> **Coming from `undraw`?** This is the same plugin, renamed in 1.0.0. It no
> longer searches or downloads from unDraw, because
> [unDraw's license does not allow that](#what-happened-to-undraw). Uninstall
> `undraw` and install `illustrations`.

## Install

**Claude Code**

```bash
/plugin marketplace add CaesiumY/illustrations-plugin
```

Then `/plugin install illustrations@illustrations-plugin`.

**Gemini CLI**

```bash
gemini extensions install https://github.com/CaesiumY/illustrations-plugin
```

**Codex, Cursor, Copilot, VS Code, Kiro**: point your host's plugin installer at
this repository. It ships an [Agent Plugins 1.0](https://agent-plugins.org)
manifest.

**Any other host that reads SKILL.md**: clone the repository and symlink the
folders in `skills/` to where your agent looks for skills. Link rather than copy:
the skills use the script in `scripts/`.

You need Node 18 or later. There are no dependencies and no build step.

## What you can ask for

| You say | Skill |
|---|---|
| "find an illustration for the login page" | `find-illustration` |
| "we need art for the 404 page" | `find-illustration` |
| "put a small picture on each feature card" | `find-illustration` |
| "replace this 🚀 with a picture" | `find-illustration` |
| "recolor this SVG to our brand color" | `find-illustration` |
| "add a hand-drawn arrow pointing at the CTA" | `hand-drawn-marks` |
| "circle the recommended plan" | `hand-drawn-marks` |

Requests in Korean work too. The agent shows you candidates and confirms the
location and color before it writes anything.

## Sources

| Source | Artwork | Style | License |
|---|---|---|---|
| [Flowbite Illustrations](https://flowbite.com/illustrations/) | 53 scenes, 52 with a dark version | Soft gradients in one hue | [MIT](https://github.com/themesberg/flowbite-illustrations/blob/main/LICENSE) |
| [Open Doodles](https://www.opendoodles.com/) by Pablo Stanley | 33 scenes | Black ink with one accent | [CC0](https://www.opendoodles.com/about) |
| [Highlights](https://www.highlights.design/) by outdraw.design | 117 marks | Highlighter brush strokes | [CC0](https://www.highlights.design/) |
| [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft | 1,595 spots (small pictures of one thing) | Flat, rounded 3D look, or one ink | [MIT](https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE) |

Fluent Emoji keep their own colors, except in the one-ink style, which takes your theme
color. Skin tones are not included: people and hands come in the default yellow.

The plugin contains names, search terms and URLs, not the artwork. The file you
choose is fetched when you choose it, and refused if it no longer matches the hash
recorded here.

## Licensing

The code in this repository is MIT. Search terms for Fluent Emoji come from Microsoft
and Unicode, under the [notices here](THIRD_PARTY_NOTICES.md). The artwork keeps its own license, and each
saved SVG names it in a comment at the top of the file.

- **Flowbite** is MIT, which asks you to keep the copyright notice. That comment is
  the notice, so leave it in. If you sell or distribute a template, theme or UI
  kit, Flowbite's site also asks for a visible link to its illustrations page.
- **Fluent Emoji** is MIT too, so leave its comment in as well.
- **Open Doodles and Highlights** are CC0. Nothing is required of you.

This is our reading of the licenses as of December 2026, not legal advice.

### What happened to unDraw

[unDraw's license](https://undraw.co/license) lets you use its artwork in your
projects, commercially and without credit. What it does not allow is a tool like
the earlier versions of this one. The restriction

> "extends to automated and non-automated ways to link, embed, scrape, search or
> download the assets"

without consent. Its Handcrafts library has similar terms.

unDraw still covers far more subjects than the sources above. When nothing here
fits, the agent gives you a link to unDraw's own search page. You choose and
download there, and the agent recolors the file and places it in your code. The
reasoning is in [ADR 0001](docs/adr/0001-only-sources-that-permit-automation.md).

## Using the CLI directly

```bash
node scripts/illustrations.mjs search "empty cart" --kind scene
node scripts/illustrations.mjs preview flowbite/woman-shopping-cart open-doodles/unboxing --color "#e11d48"
node scripts/illustrations.mjs get flowbite/woman-shopping-cart --out public/illustrations --color "#e11d48"
node scripts/illustrations.mjs get fluent/rocket --out public/illustrations --style mono --color "#e11d48"
node scripts/illustrations.mjs recolor hero.svg --color "#e11d48" --from "#6c63ff"
```

`--color` takes the value as your stylesheet declares it: `#3b82f6`, shadcn/ui's
bare `214 92% 58%`, `hsl()`, `rgb()`, `oklch()` or `oklab()`. It is written to the
SVG as hex, without alpha.

`--style` picks the look of a spot: `flat` (the default), `color` or `mono`. Only
`mono` takes `--color`.

Marks and `mono` spots saved without `--color` use `currentColor`. They follow the text color when
inlined, and render black in an `<img>` or CSS background.

Exit codes: `0` success, `1` usage error, `2` network error, `3` no match or a
file that is not what was expected, `4` could not write the file.

## Development

```bash
node scripts/illustrations.test.mjs
node scripts/illustrations.test.mjs --online
```

The second also fetches every catalogued file and checks its hash and colors. GitHub
runs the first on every pull request, and the second every week, because some of the
artwork sits on servers we do not control. To
add artwork, add an entry to `scripts/catalog.json`: `hash` is the first 32 hex
digits of the file's SHA-256. The Fluent Emoji entries are generated by
`scripts/build-fluent.mjs`, so change that instead. A new source must pass the test in
[ADR 0001](docs/adr/0001-only-sources-that-permit-automation.md).
