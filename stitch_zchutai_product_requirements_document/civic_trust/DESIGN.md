---
name: Civic Trust
colors:
  surface: '#faf8ff'
  surface-dim: '#d2d9f4'
  surface-bright: '#faf8ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f3ff'
  surface-container: '#eaedff'
  surface-container-high: '#e2e7ff'
  surface-container-highest: '#dae2fd'
  on-surface: '#131b2e'
  on-surface-variant: '#444653'
  inverse-surface: '#283044'
  inverse-on-surface: '#eef0ff'
  outline: '#757684'
  outline-variant: '#c4c5d5'
  surface-tint: '#3755c3'
  primary: '#00288e'
  on-primary: '#ffffff'
  primary-container: '#1e40af'
  on-primary-container: '#a8b8ff'
  inverse-primary: '#b8c4ff'
  secondary: '#006c4a'
  on-secondary: '#ffffff'
  secondary-container: '#82f5c1'
  on-secondary-container: '#00714e'
  tertiary: '#532a00'
  on-tertiary: '#ffffff'
  tertiary-container: '#743d00'
  on-tertiary-container: '#ffa85d'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dde1ff'
  primary-fixed-dim: '#b8c4ff'
  on-primary-fixed: '#001453'
  on-primary-fixed-variant: '#173bab'
  secondary-fixed: '#85f8c4'
  secondary-fixed-dim: '#68dba9'
  on-secondary-fixed: '#002114'
  on-secondary-fixed-variant: '#005137'
  tertiary-fixed: '#ffdcc3'
  tertiary-fixed-dim: '#ffb77d'
  on-tertiary-fixed: '#2f1500'
  on-tertiary-fixed-variant: '#6e3900'
  background: '#faf8ff'
  on-background: '#131b2e'
  surface-variant: '#dae2fd'
typography:
  headline-xl:
    fontFamily: Rubik
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Rubik
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Rubik
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Rubik
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  headline-sm:
    fontFamily: Rubik
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Rubik
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-lg-bold:
    fontFamily: Rubik
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-md:
    fontFamily: Rubik
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-md-medium:
    fontFamily: Rubik
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
  label-lg:
    fontFamily: Rubik
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 18px
  label-md:
    fontFamily: Rubik
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
  label-sm:
    fontFamily: Rubik
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.02em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system is engineered for civic empowerment and clarity in navigating complex Israeli bureaucracy. It balances the institutional gravitas of a state treasury with the seamless, encouraging agency of modern consumer fintech. The interface eliminates bureaucratic dread, replacing friction and fine print with radical transparency, actionable momentum, and financial reassurance.

### Brand Persona & Emotional Dynamics
- **Trustworthy & Authoritative:** Evokes institutional integrity, rigorous data compliance, and statutory precision without appearing cold or archaic.
- **Vibrant & Restorative:** Celebrates citizens reclaiming their rightful money through energetic emerald and mint milestones.
- **Empathetic & Direct:** Communicates clearly, minimizing jargon and cognitive strain across high-stakes government processes.

### Aesthetic Movement: Modern Institutional FinTech
A fusion of high-contrast modern functionalism and tactile clarity:
- Pure optical hierarchy tailored specifically for bidirectional, right-to-left (RTL) reading patterns.
- Soft, structural cards set over cool slate foundations, eliminating visual clutter.
- Tactile feedback loops with responsive micro-states that validate form integrity and claim progress.

## Colors

The color architecture is built around clarity and validation, balancing deep civic authority with restorative financial success markers.

### Palette Architecture
- **Primary (`#1E40AF`):** Sovereign Trust Blue. Used for core brand touchpoints, primary directional navigation, main action triggers, and active system states. Supported by deep navy foundational layers (`#0F172A` and `#1E293B`) for high-contrast typographic hierarchy.
- **Secondary (`#059669`):** Recovery Emerald. Represents claimed refunds, generated funds, verified entitlements, and approved validation indicators. Complemented by `#10B981` and `#34D399` for accent chips, status glows, and completion states.
- **Tertiary (`#D97706`):** Document Warning & Pending Action Amber. Highlights incomplete filings, missing municipal receipts, and pending review stages without generating undue panic.
- **Neutral (`#0F172A`):** Deep Slate Ink for ultra-legible typography. Paired with structural neutrals:
  - Surface base: `#F8FAFC`
  - Elevated card surface: `#FFFFFF`
  - Subtle divider and border lines: `#E2E8F0`
  - Subtle interactive fills: `#F1F5F9`

### RTL Color Mechanics
Color distribution is balanced along the RTL axis. Status markers, actionable trailing arrows, and monetary badges anchor reading habits from right to left, ensuring immediate visual scanning without split focus.

## Typography

The type system uses **Rubik**, chosen for its friendly geometric structure, high-legibility counters, open letterforms, and native bilingual harmony across Hebrew and Latin numeric sets.

### Typographic Principles for Hebrew Civic-Tech
- **RTL Baseline Rhythm:** Hebrew typography has distinct baseline-to-ascender proportions compared to Latin scripts. Line heights are maintained with ample vertical breathing space (`1.4` to `1.5` ratio) to prevent crowding of diacritics or dense word clusters.
- **Numbers & Currency Display:** Currency symbols (₪) and numerical values must use tabular figures (`font-variant-numeric: tabular-nums`) to maintain alignment in monetary tables, entitlement calculations, and refund breakdowns.
- **Weight Calibration:** Light weights are avoided entirely. Content ranges strictly between Regular (400) for digestible explanatory text, Medium (500) for metadata labels, and SemiBold/Bold (600/700) for actionable headers and claim figures.

## Layout & Spacing

The layout is built for standard mobile viewports (optimized at 390px baseline width), adhering to a fluid 4-column grid for mobile screens and scaling dynamically to safe margins on larger displays.

### Layout Mechanics
- **Grid Configuration:** 4 columns on mobile, fluid gutters (`gutter: 1rem`), and safe outer padding (`margin: 1rem`).
- **Vertical Rhythm:** 4px and 8px atomic increments enforce predictable element spacing.
- **Bottom Safe Action Area:** Core interactive buttons sit pinned within an elevated floating dock 16px above the system navigation bar, allowing one-thumb submission during multi-step claim wizards.
- **Directional Fluidity (RTL):** Start corresponds to the right margin, and end corresponds to the left. Form fields, step indicators, and progress meters flow right to left.

## Elevation & Depth

Visual hierarchy uses layered surfaces, clean white cards, crisp slate outlines, and subtle ambient shadows rather than stark, heavy drops.

### Elevation Levels
- **Level 0 (Canvas Base):** Background canvas (`#F8FAFC`). Provides a grounded, glare-free foundation.
- **Level 1 (Structural Cards & Inputs):** Pure white cards (`#FFFFFF`) with a 1px structural outline in `#E2E8F0` and an ambient diffuse shadow: `0px 2px 8px rgba(15, 23, 42, 0.04)`.
- **Level 2 (Interactive Floating Modules & Modals):** Active document viewers and interactive claim modules use `0px 8px 24px rgba(15, 23, 42, 0.08)` with a 1px border (`#E2E8F0`).
- **Level 3 (Sticky Action Bars & Toasts):** Floating sticky submission trays use `0px -4px 16px rgba(15, 23, 42, 0.06)` with a top border in `#E2E8F0`.

### Depth Philosophy
Depth guides the user through complex workflows. Form fields sit slightly indented or crisp on the card surface, while summary metric banners (e.g., total calculated refund) use subtle Emerald-tinted ambient glows (`0 4px 20px rgba(5, 150, 105, 0.12)`) to indicate validated claims.

## Shapes

The design system uses deliberate, rounded geometry to soften bureaucratic complexity and make form entry feel welcoming.

### Corner Radius Mapping
- **Cards & Enclosures:** 16px (`rounded-lg`) up to 24px (`rounded-xl`) for main claim summary cards and primary modal surfaces.
- **Interactive Controls & Buttons:** 12px for primary and secondary action triggers, balancing structure with touch-friendly comfort.
- **Status Pills, Value Tags & Chips:** Full circular radii (pill-shaped / 9999px) to distinguish dynamic status indicators from actionable inputs.
- **Input Fields:** 12px to match button geometry, creating unified vertical form stacks.

## Components

### Buttons
- **Primary Action (Sovereign Blue):** Background `#1E40AF`, text `#FFFFFF`, height 52px, border-radius 12px. Includes subtle active press micro-interactions (`transform: scale(0.98)`).
- **Secondary Action (Subtle Trust):** Background `#EFF6FF`, text `#1E40AF`, border 1px solid `#BFDBFE`.
- **Claim Recovery Action (Emerald Accent):** Used strictly for direct financial actions (e.g., "הגש תביעה להחזר" / Submit Refund Claim). Background `#059669`, text `#FFFFFF`.
- **Icon Placement:** Trailing icons appear to the left of the label in RTL layout, guiding users forward. Leading icons appear to the right.

### Input Fields & Bureaucratic Form Selectors
- **Container:** Height 52px, background `#FFFFFF`, border 1.5px solid `#E2E8F0`, border-radius 12px, font size 15px.
- **States:**
  - Focused: Border `#1E40AF`, ring `0 0 0 3px rgba(30, 64, 175, 0.1)`.
  - Error / Incomplete: Border `#DC2626`, background `#FEF2F2`.
  - Verified: Border `#10B981`, trailing checkmark icon in `#059669`.
- **Labels:** Pinned to top-right above the field with floating assistive micro-copy.

### Benefit & Entitlement Cards
- **Base:** Background `#FFFFFF`, border-radius 20px, border 1px solid `#E2E8F0`, padding 16px or 20px.
- **Header Structure:** Entitlement title right-aligned, status pill badge left-aligned.
- **Refund Metrics:** Large bold numerical highlight (`headline-lg`) paired with the NIS (₪) symbol, styled in `#059669` or `#0F172A`.

### Status Badges & Pills
- **Approved / Eligible:** Background `#ECFDF5`, text `#065F46`, border 1px solid `#A7F3D0`.
- **Pending Review:** Background `#FFFBEB`, text `#92400E`, border 1px solid `#FDE68A`.
- **Action Required / Missing Form:** Background `#FEF2F2`, text `#991B1B`, border 1px solid `#FECACA`.

### Document & Form Preview Widget
- Displays generated PDF thumbnails with a verified official watermark badge.
- Shows real-time validation checks for government requirements (e.g., Form 106, municipal arnona discounts, National Insurance approvals).
- Includes signature placement tap zones marked with subtle animated dashed borders in `#1E40AF`.