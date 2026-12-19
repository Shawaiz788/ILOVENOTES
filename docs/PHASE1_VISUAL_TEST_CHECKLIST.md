# Phase 1 Responsive Visual & Device Test Checklist — "I Love Notes"

Verify each viewport below on real devices or simulators/emulators and capture screenshots under `docs/screenshots/phase1/` before tagging the Phase 1 release.

## 1. Breakpoint Matrix (`ui/responsive/useLayout.ts`)

| Form Factor | Viewport (dp/pt) | Breakpoint | Library Sidebar | Library Grid Columns | Editor Toolbar | Thumbnails Panel |
|---|---|---|---|---|---|---|
| **Small Phone** (e.g. Pixel 4a / iPhone SE) | `360 × 640` | `compact` | Collapsible Drawer | `2` | Bottom thumb-zone bar + upward popover | Slide-up modal sheet |
| **Large Phone** (e.g. iPhone 16 Pro Max / S24 Ultra) | `430 × 932` | `compact` | Collapsible Drawer | `2` | Bottom thumb-zone bar + upward popover | Slide-up modal sheet |
| **Phone Landscape** | `844 × 390` | `expanded` / compact height | Sidebar / Drawer | `3–4` | Floating top pill | Side panel |
| **iPad mini (Portrait)** | `744 × 1133` | `medium` | Collapsible Drawer | `4` | Floating top pill + downward popover | Left collapsible side panel (`188dp`) |
| **iPad Pro 13" (Portrait)** | `1032 × 1376` | `expanded` | Persistent Sidebar (`256dp`) | `4` | Floating top pill | Left collapsible side panel (`224dp`) |
| **iPad Pro 13" (Landscape)** | `1376 × 1032` | `expanded` | Persistent Sidebar (`280dp`) | `5–6` | Floating top pill | Left collapsible side panel (`224dp`) |
| **Android Tablet (Landscape)** (e.g. Galaxy Tab S9) | `1280 × 800` | `expanded` | Persistent Sidebar (`280dp`) | `5` | Floating top pill | Left collapsible side panel (`224dp`) |
| **iPad Split View / Slide Over** | `420 × 1024` | `compact` (`isSplitView: true`) | Collapsible Drawer | `2` | Bottom thumb-zone bar | Slide-up modal sheet |

## 2. Visual & Ergonomic Verification Checklist

- [ ] **Small Phone (360dp)**: No horizontal overflow on top bar, search bar, notebook titles, or bottom toolbar; all buttons meet >=44×44pt tap target; "+ New Note" FAB stays above bottom home indicator.
- [ ] **Large Phone (430dp)**: Dynamic island / notch safe area respected; bottom pen popover never collides with top header or status bar.
- [ ] **iPad mini**: Rotating portrait <-> landscape dynamically transitions between drawer and persistent sidebar without layout flicker or lost ink.
- [ ] **iPad Pro 13"**: Persistent sidebar stays visible; hover highlight appears when moving trackpad/mouse pointer over notebook cards and sidebar rows; Apple Pencil auto-enables palm rejection while fingers pan/zoom smoothly.
- [ ] **Android Tablet (S Pen)**: S Pen pressure modulates Fountain & Brush ink width; resting palm does not draw stray marks once Stylus Only or Auto-Detect triggers; Android system navigation bar insets respected.
- [ ] **Landscape**: Canvas centers and scales page cleanly; page stepper & zoom pill never overlap the floating toolbar.
- [ ] **Split View / Multi-Window**: Dragging iPad Split View divider or Android multi-window handle from >840dp down to <600dp transitions seamlessly from persistent sidebar + top toolbar to drawer + bottom toolbar without dropping unsaved strokes.
- [ ] **Dark Mode & Dark Paper**: Switching Settings -> Theme (`Light` / `Dark` / `System`) and Paper Tone (`Crisp White` / `Warm Cream` / `Dark Paper`) maintains AA+ text contrast across all screens.
