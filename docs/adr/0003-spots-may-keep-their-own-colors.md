# Spots may keep their own colors

Until now every **Source** had to take the project's theme color. Fluent Emoji (MIT) mostly cannot: its Color and Flat styles mix several hues, and only High Contrast is close to a single color. We accept it anyway, because a **Spot** is small enough to sit in a page in its original colors, the way an emoji does in text. A **Scene** fills the space around it and clashes with the theme if it cannot be recolored, so for Scenes the requirement stays.

## Considered Options

- **High Contrast only**: keeps the "always in your theme color" promise, but leaves a plain single-color set and drops the artwork people choose Fluent Emoji for.
- **Tint the multicolor styles toward the theme**: rejected. Recoloring works on one accent family, and these drawings have no single accent to replace.

## Consequences

- Lukasz Adam stays out (see ADR 0001): those are Scenes that cannot be recolored.
- Fluent Emoji does not reopen the door to UI icon sets such as Doodle Icons. A Spot supports nearby text; it is not a control in a menu or button.
- Asking for a theme color on a style that cannot take one saves the original colors and says so, rather than failing or staying silent.
