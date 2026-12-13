---
name: "UstadAI — Industrial Control Room"
description: "A calm, trustworthy, bilingual (English/Urdu) industrial maintenance design system for Pakistani factory floors, built for rapid status recognition on laptops and mobile devices."
---

## Overview

**UstadAI (استاد)** is an AI maintenance engineer web application built for Pakistani factories across textile, cement, and pharmaceutical manufacturing. Its users—floor technicians, maintenance supervisors, and plant managers—work in high-noise, variable-lighting environments where clarity, speed, and trust matter more than visual flair.

The aesthetic is a **calm, modern industrial control room**: warm paper-tinted surfaces (`#F5F3EC`) reduce harsh glare on factory-floor laptops and phones, crisp white cards (`#FFFFFF`) isolate telemetry and work orders, and deep ink (`#10231F`) anchors legibility. Primary teal (`#0F766E`) signals interactive control and focus, while amber (`#F2A93B`) highlights attention without alarm fatigue. The system is deliberately **not playful** and **not dark-neon**—every surface, border, and status indicator prioritizes calm precision and immediate comprehension.

## Colors

The palette pairs warm industrial neutrals with a grounded teal primary and strict semantic status colors. Status indicators **must never rely on color alone**—every Healthy, Watch, or Critical state is always paired with a leading icon or dot indicator and an explicit text label.

- **Ink & Paper:** `#10231F` (`ink`) serves as primary text and dark control-room surfaces; `#F5F3EC` (`paper`) is the warm, low-glare page background; `#FFFFFF` (`surface`) elevates cards and modals.
- **Primary Teal:** `#0F766E` (`primary`) for primary actions, active tabs, and teal focus rings, with `#0B5F58` (`primary-hover`) for hover states and `#CDE7E2` (`primary-soft`) for subtle active fills and selected chips.
- **Accent Amber:** `#F2A93B` (`accent`) reserved sparingly for AI insight highlights and priority markers, paired with dark ink (`#10231F`) text for contrast.
- **Semantic Status:** Healthy green (`#2E7D32` on `#E8F5E9`), Watch amber (`#B26A00` on `#FFF4E0`), and Critical red (`#C2362B` on `#FDECEA`).
- **Borders:** Soft 1px borders (`#E1DDD1`) separate cards and table rows cleanly without heavy visual noise.

```yaml
colors:
  ink: "#10231F"
  on-ink: "#F5F3EC"
  paper: "#F5F3EC"
  on-paper: "#10231F"
  surface: "#FFFFFF"
  on-surface: "#10231F"
  on-surface-muted: "#4F625D"
  surface-subtle: "#EDEAE0"
  border: "#E1DDD1"
  outline: "#677A76"
  primary: "#0F766E"
  on-primary: "#FFFFFF"
  primary-hover: "#0B5F58"
  primary-soft: "#CDE7E2"
  on-primary-soft: "#10231F"
  accent: "#F2A93B"
  on-accent: "#10231F"
  healthy: "#2E7D32"
  on-healthy: "#FFFFFF"
  healthy-bg: "#E8F5E9"
  on-healthy-bg: "#1B5E20"
  watch: "#B26A00"
  watch-bg: "#FFF4E0"
  on-watch-bg: "#693C00"
  critical: "#C2362B"
  on-critical: "#FFFFFF"
  critical-bg: "#FDECEA"
  on-critical-bg: "#900E0C"
```

## Typography

UstadAI pairs geometric technical headings with highly legible UI body copy and native Urdu script support:

- **Headings (`Space Grotesk`, 600–700):** Clean, structured geometry for machine names, card headers, and KPI figures.
- **Body & Controls (`Inter`, 400/500/600):** High x-height and open counters for dense maintenance tables, checklists, and forms on both laptops and mobile phones.
- **Urdu Support (`Noto Nastaliq Urdu`):** Applied to Urdu work-order instructions, technician notes, and bilingual labels with a generous `1.9` line height and `dir="rtl"` right-to-left layout containers so Nastaliq ascenders and descenders never clip.
- **Tabular Figures:** All KPIs, sensor readings, timestamps, and table columns use `tabular-nums` (`fontFeature: "tnum"`) so numbers align vertically and never jitter when live telemetry updates.

```yaml
typography:
  display-lg:
    fontFamily: "Space Grotesk"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
    fontFeature: "tnum"
  display-lg-mobile:
    fontFamily: "Space Grotesk"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.3px
    fontFeature: "tnum"
  kpi-value:
    fontFamily: "Space Grotesk"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.4px
    fontFeature: "tnum"
  headline-lg:
    fontFamily: "Space Grotesk"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Space Grotesk"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: "Space Grotesk"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 19px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
  urdu-lg:
    fontFamily: "Noto Nastaliq Urdu"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.9
  urdu-md:
    fontFamily: "Noto Nastaliq Urdu"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.9
```

## Layout & Spacing

The layout uses a **12-column fluid grid** on desktop (max container width `1360px` with `24px` page margins and `24px` column gutters) that collapses cleanly to a **4-column fluid grid** on mobile (`16px` margins and `16px` gutters) so floor technicians can inspect machines one-handed on a phone.

All spacing adheres strictly to an **8px grid** (`4px` half-step permitted only for tight icon-to-label gaps or badge padding). Interactive controls (buttons, inputs, selects, segmented tabs) maintain a **minimum 40px height** (`44px` preferred on mobile) for reliable touch targets on the factory floor.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 64px
```

## Elevation & Depth

Hierarchy is established primarily through **surface contrast and crisp 1px borders (`#E1DDD1`)**, keeping the interface calm and flat rather than floating. White cards (`#FFFFFF`) sit cleanly on the warm paper canvas (`#F5F3EC`).

Subtle ambient shadows are reserved for elevated overlays—such as modal dialogs, dropdown menus, and toast notifications—using a low-opacity ink-tinted shadow (`0 8px 24px -4px rgba(16, 35, 31, 0.12)`). All interactive elements display a **visible 2px teal focus ring (`#0F766E`)** with a `2px` offset on keyboard focus (`focus-visible`) to ensure WCAG AA accessibility.

## Shapes

Corner radii sit within a disciplined **12px–16px** range for cards, modals, and containers, giving the control room an approachable yet engineered feel without looking toy-like. Inputs, buttons, and segmented tabs use `12px` (`md`), while larger dashboard cards and dialogs use `16px` (`lg`). Status badges and filter chips use `full` (`9999px`) pills to remain visually distinct from rectangular action buttons.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is brisk, deterministic, and functional—never decorative or bouncy. Button presses, tab switches, and badge updates settle within `120ms` so controls feel immediate. Drawers, modals, and toasts enter smoothly over `220ms` with a decelerating curve and exit in `150ms`. All transitions respect `prefers-reduced-motion: reduce`, and no element loops or pulses continuously unless actively indicating a live skeleton loading state.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, direct, and respectful—like an experienced senior plant engineer (*Ustad*). Avoid exclamation marks, slang, or gamified praise.
- **Capitalisation:** Sentence case for all headings, buttons, table headers, and status labels (e.g., `"Create work order"`, `"Bearing temperature"`).
- **Action Labels:** Use clear verb-object phrases (`"Acknowledge alert"`, `"Assign technician"`, `"Export shift log"`) rather than vague `"OK"` or `"Submit"`.
- **Empty & Error States:** State what is missing in plain language and provide one clear next action (e.g., `"No active alerts on Line 3. View resolved logs or adjust filters."`).
- **Numbers & Units:** Always include SI or plant units (`°C`, `mm/s`, `bar`, `kW`, `RPM`) with a space or thin space, and format timestamps in 24-hour or clear local shift notation (`14:35 PKT`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Select** → `@components/select.html` — `select-native`, `select-custom`
- **Skeleton** → `@components/skeleton.html` — `skeleton-text`, `skeleton-card`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Toast** → `@components/toast.html` — `toast-success`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
