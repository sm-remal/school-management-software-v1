# UI System Foundation

## Scope

Phase 3, Task 3.2 establishes shared frontend visual and accessibility conventions. It does not add authentication logic, backend API calls, dashboard navigation, or business workflows.

## Semantic design tokens

Use semantic Tailwind classes backed by `src/app/globals.css`, rather than repeating raw colors in components:

- surfaces: `bg-background`, `bg-card`, `bg-popover`
- text: `text-foreground`, `text-muted-foreground`, `text-card-foreground`
- controls: `bg-primary`, `text-primary-foreground`, `border-input`, `ring-ring`
- feedback: `text-destructive`, `bg-destructive/10`, `border-destructive/30`
- layout: `border-border`, `rounded-lg`, `shadow-sm`

The root `.dark` class switches the same semantic tokens. Theme selection and persistence are not implemented in this task.

## Typography and Bengali font plan

The current system font stack avoids a build-time Google Fonts dependency. `font-bengali` uses installed-device fallbacks for development only: Noto Sans Bengali, Hind Siliguri, SolaimanLipi, then generic sans-serif.

Before Bengali production rollout, provide or approve a licensed WOFF2 font asset. Store it in a tracked `src/app/fonts/` location, load it with `next/font/local`, test Bengali glyphs and print/PDF rendering, and document its license. Do not add external font fetches to the production build.

## Shared components

`src/components/shared` contains server-safe reusable presentation components:

- `PageHeader` for page title, description, and optional actions
- `EmptyState` for empty lists/results
- `LoadingState` for accessible loading feedback
- `ErrorState` for safe, user-facing failures
- `FormMessage` for form validation feedback

Use Shadcn controls from `src/components/ui` for buttons, inputs, dialogs, and other primitives. Keep feature-specific components inside their owning feature.

## Accessibility baseline

- Use semantic headings in order; each page has one primary `h1`.
- Associate validation text with form controls using `aria-describedby`.
- Use `role="alert"` only for errors requiring immediate announcement.
- Loading feedback uses `aria-busy` and `aria-live="polite"`.
- Preserve visible keyboard focus via the existing `outline-ring` rules.
- Use text labels or accessible names for icon-only controls.
- Do not use color alone to communicate status or validation errors.

## Responsive conventions

- Build mobile-first.
- Use `sm`, `md`, `lg`, and `xl` only when content requires a layout change.
- Page content defaults to `px-4` or `px-6`; use constrained readable widths for forms and text.
- Keep touch targets at least 32px where Shadcn defaults apply; use larger targets for primary mobile actions.
