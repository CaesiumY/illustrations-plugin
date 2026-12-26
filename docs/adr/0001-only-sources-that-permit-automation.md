# Only sources whose license permits automation

This plugin began as a wrapper around unDraw's search and download. unDraw's license forbids automated searching and downloading, and building integrations, without consent, so in 1.0.0 we removed that and now accept a **Source** only if its license lets an agent search it, save its files and share them in a public repository: Flowbite Illustrations (MIT), Open Doodles (CC0) and Highlights (CC0). The cost is range, from thousands of unDraw scenes to 86.

## Considered Options

- **Keep the unDraw commands behind a warning**: we did this up to 0.4.0. A warning does not supply the consent the license asks for, and a private repository does not change how the file was acquired.
- **Remove every mention of unDraw**: rejected. A user may still pick and download a drawing there by hand, so the skill hands over a search link and recolors the file they bring back. The agent does not open the link, which means it cannot say whether unDraw has a match.
- **Lukasz Adam, Humaaans, Doodle Icons**: licenses allow it, but the first cannot be recolored to a theme, the second has figures without scenes, and the third is a UI icon set whose "underline" is a letter U.
- **Storyset, ManyPixels, Blush, DrawKit, Pixeltrue, Absurd Design, Streamline**: terms restrict automated download, redistribution or commercial use.

## Consequences

If unDraw grants consent, this can be reopened.
