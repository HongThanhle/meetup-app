# Meetup App — UI/UX design system

This project is a React Native / Expo app for making a plan with friends, sharing locations, finding a place to meet, and voting. Apply these rules to screens and components. This is a native mobile app, not a marketing landing page.

## Product direction

- Make the main flow obvious: create or join a group → share location → compare suggestions → vote or finalize a place.
- Keep the visual personality warm, lively, and social while keeping the existing forest-green and coral palette. Do not replace it with a new high-contrast palette.
- Use clear information hierarchy and useful content density. Prefer reorganizing layout over adding decoration or copy.
- Keep the map large enough to inspect routes and markers. Reduce clutter around it without reducing its map area.
- Use stable vector icons from the app's existing `@expo/vector-icons` setup. Use emoji only as optional group identity or venue-category accents, never as navigation/system icons.

## Existing tokens are the source of truth

Use `frontend/src/theme/theme.js`; do not duplicate or redefine these values in screens.

| Role | Existing token |
|---|---|
| Background | `colors.background` (`#F6F7F2`) |
| Surface | `colors.surface` (`#FFFFFF`) |
| Main text | `colors.textPrimary` (`#18312C`) |
| Secondary text | `colors.textSecondary` (`#536A63`) |
| Primary action | `colors.primary` (`#146356`) |
| Accent | `colors.accent` (`#E76F51`) |
| Border | `colors.border` (`#D8E4DD`) |
| Spacing | `spacing.xs` through `spacing.xl`, on a 4/8 point rhythm |
| Corners | `radius.sm`, `radius.md`, `radius.lg`, `radius.pill` |
| Type | `typography.title`, `subtitle`, `body`, `button`, `label` |

Use `colors.primarySoft`, `accentSoft`, `sunshineSoft`, and `skySoft` for restrained group or state variation. Color must not be the only way to communicate a state.

## Screen and component rules

- One clear primary action per screen or card. Keep secondary actions visually quieter.
- Put each group's name, status, next action, and members in a predictable hierarchy. Keep cards compact; avoid repeating the same information in multiple rows.
- Keep filter chips on one line when they fit; wrap the chip collection before shrinking text. Keep icon and label side by side.
- Place details that belong together close together. Use the theme spacing scale; avoid large unexplained vertical gaps.
- Venue cards should prioritize name, category, distance/ETA, vote state, and the main vote action. Keep actions in a compact footer rather than a tall action rail.
- Preserve full venue names and useful status text; use line limits only where the full value remains available in the detail view.
- Keep fixed actions clear of the device gesture area and ensure scroll content can pass above them.
- Use existing group accent colors consistently; avoid assigning random icon or color variations on each render.

## Native interaction and accessibility

- Give every icon-only control a meaningful `accessibilityLabel`; define role and hint where useful.
- Keep important touch targets at least 44–48 dp, or extend small visible controls with `hitSlop`.
- Provide visible loading, success, empty, and error states near the related content.
- Respect `AccessibilityInfo.isReduceMotionEnabled()` for nonessential animations. Use motion to explain entry, selection, or confirmation; avoid decorative motion that competes with the map or primary action.
- Keep the screen usable with larger system text, safe areas, and Android back navigation.

## Review checklist

- Can a new user identify the next action without reading every paragraph?
- Are group status and venue voting state understandable without relying on color alone?
- Are chips and cards compact without clipping or hiding essential information?
- Is the map still large and legible when suggestions are visible?
- Are tap targets, accessibility labels, reduced motion, and safe-area insets handled?
- Does the screen reuse the theme tokens and icon family already in the app?
