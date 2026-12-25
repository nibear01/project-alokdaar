# Alokdaar brand mark

![concepts](logo-concepts.png)

**Chosen: A · "Prodip book"** — a lamp flame (আলো, *light*) rising from an open book (education):
"Every deserving student, lit up by your support." Concepts B (diya) and C (monogram) are kept in
`logo-concepts.png` for reference only.

| File | Use |
|---|---|
| `alokdaar-mark.svg` | the mark on its own (64×64, scales to any size) |
| `client/public/favicon.svg` | browser tab icon (same artwork) |
| `client/src/common/components/BrandMark.jsx` | the mark as a React component — `<BrandMark size={40} />`, `onDark` on forest backgrounds |
| `client/src/common/components/ui.jsx` → `Logo` | mark + "Alokdaar" wordmark, used in every header, the footer, login, wizard and receipt |
| `src/concepts.html` | source of the concepts sheet (render to PNG with a browser screenshot) |

**Colours** (same tokens as the app): forest `#1F2A22` tile · amber `#F0B429` flame · cream `#FFF4D6`
inner flame · sage `#A9C89A` / `#E3EEDB` pages.

**Rules:** keep the tile square with rounded corners (radius = ¼ of the size); don't recolour the flame;
minimum size 16 px; leave at least ¼ of the mark's width as clear space around the lockup.

## Icons

UI icons live in `client/src/common/components/Icon.jsx` (24×24 stroke icons, no library):
`<Icon name="graduation" />`. Every sidebar entry has one (`NAV_ICONS` in `common/layouts/AppShell.jsx`);
`<IconBadge name="…" tone="good|warn|bad|info|dark" />` and `StatCard icon="…"` give the round tinted
badges used on dashboards, the landing page and quick links. Add new icons to the `PATHS` map there.
