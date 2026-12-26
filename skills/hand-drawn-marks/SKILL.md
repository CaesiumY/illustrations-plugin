---
name: hand-drawn-marks
description: >-
  Add a hand-drawn mark that points at, underlines or circles other content,
  saved into the project as an SVG. Use for arrows, underlines, circles,
  highlighter strokes, checkmarks, squiggles and sparkles in a hand-drawn style
  (e.g. "add a hand-drawn arrow pointing at the CTA", "제목 밑에 손그림 밑줄
  넣어줘", "동그라미 쳐줘"), or when the user mentions unDraw Handcrafts.
license: MIT
---

# Hand-drawn marks

Put a **mark** beside something in the user's UI: a stroke that means little on
its own. For artwork that fills a space, use the `find-illustration` skill.

The CLI is `scripts/illustrations.mjs` in the plugin root
(`${CLAUDE_PLUGIN_ROOT}/scripts/illustrations.mjs` in Claude Code). Elsewhere the
root is two levels above the folder this file is in: if that folder is a symlink,
resolve it first. It needs Node 18+ and is written `<cli>` below. `node <cli> --help` lists every option.

## 1. Search

```bash
node <cli> search "arrow down curved" --kind mark
```

Name the shape, then its direction or weight, in English or Korean. The set is
Highlights: 117 brush strokes covering arrows, underlines, loops (circles drawn
around something), highlighter blocks, bursts, checks, squiggles and scattered
decoration. Direction comes from the tags, so read them: the numbers in names
like `arrow-13` carry no meaning.

An arrow in the wrong direction can be flipped or rotated in CSS.

## 2. Show the candidates

```bash
node <cli> preview <id> <id> <id> --color "214 92% 58%"
```

Pass the color the mark will have on the page, read from the project's
stylesheet: the theme's primary color to stand out, or the text color to blend in.
Add `--dark` when the page background is dark.

Open the resulting HTML where the user can see it, or give them its path if you
cannot. It goes to the temp folder unless you pass `--out <file.html>`. Ask which
number they want, and in the same message propose where it goes. Choose for them
only when they asked you to, after looking at the preview yourself.

## 3. Save

How the file will be used decides the color:

| Used as | Command | Result |
|---|---|---|
| Inline SVG | `get <id> --out <path>` | `currentColor`: follows the text color, hover and dark mode |
| `<img>` or CSS background | `get <id> --out <path> --color <color>` | Fixed color, because these cannot inherit and would render black |

For an inline mark, save to a temp folder and paste the markup into the component,
so no unused file stays in the project. It takes the text color; to make it stand
out, set `color` on the SVG to the theme's accent variable.

`--color` takes the value as the stylesheet declares it: hex, bare HSL channels,
`hsl()`, `rgb()` or `oklch()`. `--out` is a file when it ends in `.svg`, and a
directory otherwise.

## 4. Place it

The mark is decoration, so give it `aria-hidden="true"` (or `alt=""`) and
`pointer-events: none`, and position it absolutely so that adding it moves
nothing. To fit an underline to a heading of any width, set `width: 100%` with
`preserveAspectRatio="none"` and a fixed height.

When inlining into JSX, move the `<!--! … -->` credit inside the `<svg>` as
`{/*! … */}`.

Done when the mark points at or surrounds its target at both mobile and desktop
widths. Look at it rendered if you can.

## If the user asks for unDraw Handcrafts

Its license forbids automated access, so link them to
https://handcrafts.undraw.co/app to pick and download one. Hand the link over
unopened, without promising that a particular mark is there. Then place the file
they saved.
