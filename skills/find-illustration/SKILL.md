---
name: find-illustration
description: >-
  Find an openly licensed illustration and save it into the project as an SVG, in
  the project's theme color where the artwork allows it. Use when the user wants a
  scene that fills a space: hero art, an empty state, a 404 or error page,
  onboarding, a login page (e.g. "find an illustration for the login page", "빈
  상태에 넣을 그림 찾아줘"); a small picture of one thing for a feature card or
  beside a heading (e.g. "put a rocket on this card", "카드마다 작은 그림 넣어줘",
  "이 이모지를 그림으로 바꿔줘"); when they mention Flowbite Illustrations, Open
  Doodles, Fluent Emoji or unDraw; or when they have an SVG illustration to recolor
  to their theme.
license: MIT
---

# Find an illustration

Put one of two kinds of artwork into the user's project. The place it goes decides
which:

- A **scene** fills a space and carries meaning on its own: hero art, an empty
  state, an error page.
- A **spot** is a small picture of one subject that supports the text beside it:
  a feature card, a heading, a small notice.

Neither is an icon for a menu or button; use the project's icon set there. For an
arrow, underline or circle that points at other content, use the
`hand-drawn-marks` skill.

The CLI is `scripts/illustrations.mjs` in the plugin root
(`${CLAUDE_PLUGIN_ROOT}/scripts/illustrations.mjs` in Claude Code). Elsewhere the
root is two levels above the folder this file is in: if that folder is a symlink,
resolve it first. It needs Node 18+ and is written `<cli>` below. `node <cli> --help` lists every option.

## 1. Search

```bash
node <cli> search "empty cart" --kind scene
node <cli> search "rocket" --kind spot
```

Always pass `--kind`. Search for what the picture would show, in English or Korean.
To replace an emoji in the user's code, search for the emoji itself: `search "🚀"
--kind spot`.

There are only 86 scenes, so try two or three different subjects before concluding it
has nothing: for "no results found", try `empty`, `lost`, `question`. Results
marked `partial match` missed one of your words, or matched only the start of one.

Scenes come from two sources. Keep to the look the project already uses:

- `flowbite`: soft gradients in one hue, product and commerce subjects, most
  with a version for dark backgrounds.
- `open-doodles`: loose black ink with one accent color, people and moods.

Spots are Fluent Emoji: 1,595 subjects, each in three styles chosen with `--style`.
Use one style for all the spots on a page.

| Style | Looks | Color |
|---|---|---|
| `flat` (default) | Flat shapes | Its own colors |
| `color` | Rounded, with gradients | Its own colors |
| `mono` | One ink | The project's theme color |

Start with `flat`. Choose `color` when the user asks for a 3D look, and `mono` when
they want the brand color or the project's artwork is single-color.

## 2. Show the candidates

Read the project's primary color from its stylesheet (`--primary`,
`--color-primary`, `--brand`, or a Tailwind config), following `var()` to the
real value. Then render the best 3 to 8 in that color:

```bash
node <cli> preview <id> <id> <id> --color "214 92% 58%"
```

Pass the color exactly as the stylesheet declares it: hex, bare HSL channels,
`hsl()`, `rgb()` and `oklch()` all work. Add `--dark` when the page background is
dark. `open-doodles` has no dark versions, and its black ink disappears on a dark
background, so give it a light panel or choose `flowbite` there. Spots have none
either: `--dark` shows them on a dark background, where the white details of some
`mono` spots stand out.

For spots, add the `--style`. Only `mono` takes `--color`; the preview labels the
others "Keeps its own colors", so tell the user that before they choose. If the
command reports a large file, tell them its size too.

Open the resulting HTML where the user can see it, or give them its path if you
cannot. It goes to the temp folder unless you pass `--out <file.html>`. Ask which number they want, and in the same message propose the save
directory (where the project already keeps images) and the color. Choose for them
only when they asked you to, after looking at the preview yourself.

## 3. Save

```bash
node <cli> get <id> --out public/illustrations --color "214 92% 58%"
node <cli> get fluent/rocket --out public/illustrations --style color
```

`--out` is a file when it ends in `.svg`, and a directory otherwise. Add `--dark`
for the version made for dark backgrounds; a page with both themes needs both
files. Then use the file in the code the user is working on, with `alt=""` when
the text beside it already says the same thing.

Use `flat` and `color` spots through `<img>`. The gradients of `color` spots share
ids such as `paint0_…`, so two inlined on one page can take each other's colors.
Inline a `mono` spot saved without `--color` to have it follow the text color.

Keep the `<!--! … -->` credit at the top of the file: it is the notice that the MIT
license of Flowbite and Fluent Emoji requires. When inlining into JSX, move it inside
the `<svg>` as `{/*! … */}`.

If the user is building a template, theme or UI kit to sell or distribute, tell
them that Flowbite also asks for a visible link to
https://flowbite.com/illustrations/.

## When nothing fits: unDraw

When the closest scenes only suggest the subject, offer them and unDraw together.
If the place would also work with a small picture, such as an empty state or a
notice, offer a matching spot as well. Do not stretch a spot to fill a hero.

unDraw has far more subjects, but its license forbids automated searching and
downloading without consent. The user does those two steps; you do the rest.

1. Give them one to three search links with English subject words, such as
   `https://undraw.co/search/hospital`. Hand the links over unopened, and say
   that unDraw is likely to have something rather than that it does.
2. They pick and download an SVG on the site, free and for commercial use too.
3. Recolor the file they saved, then place it in the project:

```bash
node <cli> recolor <file.svg> --color "214 92% 58%"
```

`recolor` replaces unDraw's default purple `#6c63ff`. For an SVG from anywhere
else, pass its accent with `--from`, written as the file writes it; if that color
is absent, the command lists the colors the file does have. Offer these links too whenever the user asks for
unDraw by name.
