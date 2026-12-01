# Suggestions screen overrides

Use the global rules in `../MASTER.md` plus these screen-specific decisions.

- The map is a primary tool. Keep its current large presentation; do not shorten it to make the list fit above the fold.
- Keep map controls and a short map hint inside the map bounds, positioned so they do not cover selected markers or the user's route.
- Put category filters immediately after the map. Render each chip as one horizontal icon-and-label row. Keep the collection horizontally scrollable when it cannot fit; do not leave a tall blank spacer between map, filters, and results.
- Keep each venue card compact and scannable: venue name/category and distance first, per-member ETA and vote state next, then a compact action row.
- Let the list scroll naturally below the large map. Do not compress map and list into competing fixed-height panels.
- Selection should be visible both on the map and in its venue card. Keep route feedback tied to the selected venue.
- Use a venue's category for its marker icon. Use a stable assignment so repeated renders do not reshuffle icons.
