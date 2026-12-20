# Feature 04 — UI/UX Polish

> Related: `context/architecture.md` §2 (roles and visibility rule), §3 (requirements). Builds on Features 02–03.
> Depends on: Feature 03 merged and green.
> Note: this is done **outside the 2-hour time box**. Note that in the README's "What I'd do with more time / done after the time box" section.

## Goal

Turn the working-but-plain app into a calm, clean and clear product. Someone opening the dashboard should understand within 2 seconds which rooms are free now and when the rest free up, and booking a room should feel quick and safe.

**This is a frontend-only, presentation-only change.** No API, business rule or backend change of any kind.

## Principles

1. **Status first:** free/occupied is the most important information on the screen and should be the most visually prominent.
2. **Never rely on color alone:** every status has text and an icon too (accessibility).
3. **Every async action has visible feedback:** loading, success, failure.
4. **Calm UI:** one accent color, generous whitespace, few borders, no visual noise.
5. **Consistency:** built from a small set of shared components and design tokens, not one-off styles.

## Design system (no UI library)

Implement as CSS custom properties in `styles.scss`, and use only these tokens in component styles.

- **Colors**
  - Neutrals: background `#F7F8FA`, surface `#FFFFFF`, border `#E4E7EC`, text `#101828`, muted text `#667085`.
  - Accent (actions and links): `#4F46E5`, hover `#4338CA`.
  - Status free: `#12B76A` on `#ECFDF3`. Status occupied: `#F04438` on `#FEF3F2`. Warning/info: `#F79009` on `#FFFAEB`.
  - Every text/background pair must meet WCAG AA contrast (4.5:1 for body text).
- **Typography:** the system font stack (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`). Sizes 12 / 14 / 16 / 20 / 24 / 32. Weights 400 / 500 / 600. Times use `font-variant-numeric: tabular-nums`.
- **Spacing scale:** 4 / 8 / 12 / 16 / 24 / 32 / 48 px.
- **Radius:** 8px (controls), 12px (cards), 999px (pills).
- **Shadow:** one subtle elevation for cards and one for dialogs.
- **Motion:** 150–200ms ease-out transitions on hover, focus and dialog open. Respect `prefers-reduced-motion`.

## Shared components (`frontend/src/app/shared/`)

| Component | Purpose |
|---|---|
| `ButtonComponent` | Variants: primary / secondary / danger / ghost. Sizes sm / md. A `loading` input shows a spinner and disables the button |
| `StatusPillComponent` | Free / Occupied, with icon and text |
| `DialogComponent` | Built on the native `<dialog>` element: focus trap, Esc to close, returns focus to the trigger, backdrop click to close (except while submitting) |
| `ConfirmDialogService` | Replaces every `window.confirm`. Title, message, confirm button with variant (danger for cancel) |
| `ToastService` + `ToastHostComponent` | Success / error / info, auto-dismiss after 4s, stacked bottom-right (bottom-center on mobile), container has `aria-live="polite"` |
| `EmptyStateComponent` | Icon, title, one-line hint, optional action |
| `SkeletonComponent` | Loading placeholders that match the final layout |

Icons: inline SVGs in a small `icons` folder. No icon library.

## Screens

### 1. App shell
- Sticky top bar: the product name ("Meeting Rooms") on the left; navigation (Dashboard, My bookings) with a clear active state in the middle or on the left; on the right, a user chip (initial avatar and email), a **"Manager" badge** for the manager, and Log out.
- Max content width ~1200px, centered.
- On mobile (< 640px), the navigation collapses into a compact row under the title (no hamburger needed).

### 2. Login
- A centered card: title, one-line subtitle, labeled email input, full-width primary button with a loading state.
- Inline error under the input for an unknown email (not a toast).
- **Demo accounts panel** below the card: the four seeded emails as clickable chips that fill the input. Only rendered when `environment.production` is false.
- Autofocus on the email input. Enter submits.

### 3. Dashboard
- **Header row:** "Today, Sunday 20 December" (Asia/Jerusalem), a summary "3 of 4 rooms free now", and a subtle "Updated HH:MM:SS" indicator (with a warning dot and "Couldn't refresh" text when the last poll failed).
- **Room cards** in a responsive grid (1 column on mobile, 2 on tablet, 3–4 on desktop):
  - Room name, and a `StatusPill` (prominent).
  - Subtitle: "Free until 14:00" / "Free for the rest of the day" / "Occupied until 11:30".
  - **Day timeline bar:** a horizontal strip from 07:00 to 21:00 (widen it automatically if a booking falls outside), with booked segments as blocks, the user's own bookings in the accent color, others in neutral gray, and a thin "now" marker line that moves with the existing minute tick. Hovering or focusing a segment shows its time range (and booker email and company for the manager). Bookings crossing midnight are clipped to the day.
  - Below the bar: a compact list of today's remaining bookings (time range, a "You" badge for your own, and booker details plus a **Cancel** ghost-danger button for the manager on bookings that haven't started).
  - A primary **Book** button on the card.
- States: skeleton cards while loading for the first time; full-page error with Retry if the first load fails; polling refreshes stay silent (no skeleton flashes).
- An occupied card gets a subtle tinted border, a free one stays neutral. Status remains readable without color.

### 4. Booking dialog
- Title "Book Room B". Fields: date (min = today), start time, end time. Labeled inputs, `step="900"` on time inputs as a **UI convenience only** (not a business rule).
- **Smart defaults:** start = the next quarter hour from now (Asia/Jerusalem), end = start + 1h. If that slot overlaps a known booking in the room, still prefill it. The server decides.
- **Live duration hint:** "1h 30m". It turns into an inline error when over 4h ("Maximum is 4 hours").
- **Inline validation** under the fields (end after start, not in the past, ≤ 4h). The submit button is disabled while the form is invalid or submitting.
- **Conflict hint:** if the chosen range overlaps a booking already known on the client, show a warning "Looks like this overlaps an existing booking" without blocking submit.
- Submit → button loading state. Success → close the dialog and show the toast "Room B booked · 10:00–11:30". `409` → an inline error at the top of the dialog, keeping the values. Network error → an inline error with a **Retry** button (the same idempotency key, preserving Feature 02 behavior).
- Keyboard: the first field is focused on open, Enter submits, Esc closes.

### 5. My bookings
- Tabs or a segmented control: **Upcoming** | **Past and cancelled**, with counts.
- Booking rows as cards: room name, a date line ("Mon, 21 Dec"), a time range, and a status badge. Cancelled rows are muted, with "Cancelled" or "Cancelled by space manager".
- A **Cancel** button (secondary, danger) on cancellable rows → `ConfirmDialog` ("Cancel your booking of Room B on Mon 21 Dec, 10:00–11:30?") → toast on success. An inline message on 400.
- Empty states: "No upcoming bookings" with a "Book a room" action linking to the dashboard; "Nothing here yet" for past.
- Upcoming is sorted ascending (soonest first), past descending. This is display only; the API order stays as is.

### 6. Global feedback
- All success and failure messages for actions go through toasts, except validation and conflict errors that belong next to a field or inside a dialog.
- A 401 redirect to login shows the toast "Your session expired, please log in again".

## Accessibility checklist

- [ ] Every input has a visible `<label>`. Errors are linked via `aria-describedby`.
- [ ] Visible focus ring on every interactive element (`:focus-visible`, a 2px accent outline).
- [ ] The whole app is usable with the keyboard only (tab order, dialogs, timeline segments focusable).
- [ ] Status is conveyed with text and an icon, not color alone. The timeline segments have accessible labels.
- [ ] Toasts are announced (`aria-live`). Dialogs use `aria-labelledby`.
- [ ] Contrast is AA for all text.
- [ ] `prefers-reduced-motion` disables the transitions.

## Constraints

- **No backend changes.** No API, DTO or shape changes. If a UI idea needs data the API doesn't provide, drop the idea and mention it in the report.
- **No new dependencies** (no Angular Material, Tailwind, icon packs or date libraries). If something truly can't be done without one, stop and ask.
- **Preserve all behavior from Features 02–03:** idempotency key lifecycle, retry with the same key, polling rules (no overlap, pause when hidden, silent refresh), minute-aligned `now`, the privacy rule.
- Use Angular control flow (`@if`, `@for` with `track`), signals, standalone components and `OnPush` change detection for new components.
- No inline styles. Component SCSS uses tokens only, with no hardcoded colors or pixel values outside the scale.
- Every existing test still passes. Add component tests only where you add logic (duration formatting, timeline segment positioning, default start time rounding).

## Out of scope

Dark mode, internationalization or RTL, drag-to-book on the timeline, viewing other days (unless it already exists from the Feature 02 stretch, in which case just style it), animations beyond the motion spec.

## Acceptance criteria

- [ ] Within 2 seconds of opening the dashboard, it's obvious which rooms are free now (verify on a 360px-wide mobile view and on desktop).
- [ ] The timeline's "now" marker and the statuses update on the minute tick without a reload.
- [ ] Booking flow: open dialog → smart defaults → book → toast. A 409 shows an inline error, and the values are kept.
- [ ] No `window.confirm` or `alert` remains anywhere.
- [ ] Loading, empty and error states exist for the dashboard and My bookings.
- [ ] The manager sees booker details and cancel buttons. A member sees neither (re-verify the privacy rule visually).
- [ ] The accessibility checklist passes (spot-check with keyboard only and the browser's accessibility/Lighthouse panel, aiming for 90+ on accessibility).
- [ ] `build`, `lint` and all tests pass. No new dependencies, no backend diff.

## Deliverable report

Use the format from `context/ai-workflow.md` §3, plus before/after screenshots of the login, dashboard (member and manager), booking dialog, and My bookings, on desktop and mobile widths.
