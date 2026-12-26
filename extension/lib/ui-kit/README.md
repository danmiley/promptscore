# Extension UI Kit (`lib/ui-kit`)

A zero-build, dependency-free Vanilla ES Module UI kit designed for Manifest V3 browser side panels (360–450px wide) and popups.

## Design Guarantees
- **Zero browser-extension runtime coupling**: No extension messaging or tab APIs inside UI components.
- **Zero domain coupling**: All labels, ranges, tiers, and actions are passed as plain data props.
- **Safe DOM rendering**: All dynamic text is assigned with `textContent` and DOM nodes built via `dom.js` helpers.
- **Zero build step**: Load stylesheets directly via `<link>` and import components natively with `<script type="module">`.

---

## Quick Start in Another MV3 Extension

1. Copy the `lib/ui-kit/` directory into your extension folder.
2. Include the three layered stylesheets in your HTML `<head>` (order matters):

```html
<link rel="stylesheet" href="lib/ui-kit/styles/tokens.css">
<link rel="stylesheet" href="lib/ui-kit/styles/shell.css">
<link rel="stylesheet" href="lib/ui-kit/styles/components.css">
<!-- Optional: your extension's brand token overrides -->
<link rel="stylesheet" href="app/theme.css">
```

3. Mount a panel shell and import component factories from `lib/ui-kit/index.js`:

```html
<body class="ext-theme-dark">
  <div class="ext-panel" id="app-root"></div>
  <script type="module" src="app/sidepanel.js"></script>
</body>
```

```js
import {
  el,
  createPanelHeader,
  createTabBar,
  createScoreGaugeCard,
  createToast,
  createPanelFooter
} from '../lib/ui-kit/index.js';

const root = document.getElementById('app-root');
const header = createPanelHeader(root, {
  iconText: '◈',
  title: 'My Auditor',
  subtitle: 'Side Panel Assistant',
  statusText: 'Connected',
  statusTone: 'active'
});

const scrollBody = el('div', { className: 'ext-panel-scroll' });
const tabs = createTabBar(root, {
  panesContainer: scrollBody,
  activeTabId: 'overview',
  tabs: [{ id: 'overview', badge: '1', label: 'Overview' }]
});
root.appendChild(scrollBody);

const gauge = createScoreGaugeCard(tabs.getPane('overview'), {
  value: 84,
  min: 0,
  max: 100,
  rangeLabel: 'Range: 0 – 100',
  tierId: 'tier-4',
  bandTitle: 'Healthy',
  bandRange: '(80–100)',
  summary: 'All automated checks passed.',
  scaleSegments: [
    { id: 't1', label: 'Critical', tierId: 'tier-1', active: false },
    { id: 't2', label: 'Fair', tierId: 'tier-2', active: false },
    { id: 't3', label: 'Good', tierId: 'tier-3', active: false },
    { id: 't4', label: 'Healthy', tierId: 'tier-4', active: true }
  ]
});

createPanelFooter(root, { text: 'Offline Local Engine', statusTone: 'active' });
const toast = createToast(document.body);
toast.show('Ready');
```

---

## Theming & CSS Tokens

Dark mode is the default (`:root` and `.ext-theme-dark`). To switch to the built-in light theme, toggle `.ext-theme-light` on `<body>` or `.ext-panel`.

To rebrand for your own extension, override `--ext-*` custom properties in a stylesheet loaded after `tokens.css`:

```css
:root {
  --ext-accent: #0ea5e9;
  --ext-accent-gradient: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%);
  --ext-accent-glow: rgba(14, 165, 233, 0.35);
  --ext-tier-1: #ef4444;
  --ext-tier-2: #f59e0b;
  --ext-tier-3: #3b82f6;
  --ext-tier-4: #10b981;
}
```

Key token groups in `styles/tokens.css`:
- **Surfaces**: `--ext-bg-primary`, `--ext-bg-surface`, `--ext-bg-surface-elevated`, `--ext-bg-surface-card`, `--ext-bg-subtle`, `--ext-bg-code`
- **Borders**: `--ext-border-subtle`, `--ext-border-medium`, `--ext-border-bright`
- **Text**: `--ext-text-primary`, `--ext-text-secondary`, `--ext-text-muted`, `--ext-text-code`
- **Brand / Accent**: `--ext-accent`, `--ext-accent-gradient`, `--ext-accent-glow`, `--ext-accent-border`
- **Tiers (1–4)**: `--ext-tier-1`..`--ext-tier-4`, `--ext-tier-*-bg`, `--ext-tier-*-border`
- **Typography & Radii**: `--ext-font-sans`, `--ext-font-mono`, `--ext-radius-sm|md|lg|full`

---

## Component API Summary

Every component factory accepts `(container, props)` and returns a controller with `{ el, update(nextProps), destroy() }` (plus specialized methods where noted).

| Export | Signature | Key Props | Extra Methods |
| :--- | :--- | :--- | :--- |
| `createPanelHeader` | `(container, props)` | `iconText`, `title`, `subtitle`, `statusText`, `statusTone` (`'active'\|'idle'\|'warning'`) | — |
| `createSourceInputBar` | `(container, props)` | `label`, `metricText`, `refreshLabel`, `refreshTitle`, `placeholder`, `value`, `rows`, `onInput`, `onRefresh` | `setValue`, `getValue`, `isFocused`, `setMetricText` |
| `createTabBar` | `(container, props)` | `tabs: [{ id, badge, label, buttonId?, paneId? }]`, `activeTabId`, `panesContainer`, `onTabChange` | `panesRoot`, `setActiveTab`, `getActiveTab`, `getPane` |
| `createScoreGaugeCard` | `(container, props)` | `value`, `min`, `max`, `rangeLabel`, `tierId` (`'tier-1'..'tier-4'`), `bandTitle`, `bandRange`, `summary`, `scaleSegments` | — |
| `createDiagnosticList` | `(container, props)` | `icon`, `title`, `items: [{ kind: 'deficit'\|'credit', heading, detail, bullet? }]`, `emptyText` | — |
| `createTipCardList` | `(container, props)` | `icon`, `title`, `items: [{ badge, title, detail }]`, `emptyText` | — |
| `createDataTableAccordion` | `(container, props)` | `summary`, `columns`, `rows`, `open` | — |
| `createAnnotatedSegmentList` | `(container, props)` | `leadBadge`, `leadSub`, `leadText`, `segments: [{ index, kind: 'keep'\|'gap', tagLabel, text, suggestionLabel?, suggestion }]`, `footerAction` | — |
| `createCodePreviewBox` | `(container, props)` | `headerTag`, `headerPill`, `headerDescription`, `formatBadge`, `copyLabel`, `text`, `primaryAction`, `onCopy` | — |
| `createToast` | `(container, options?)` | `id`, `testId` | `show(message, durationMs = 2600)`, `hide()` |
| `createPanelFooter` | `(container, props)` | `text`, `statusTone` (`'active'\|'idle'`) | — |

### DOM Helpers (`components/dom.js`)
- `el(tag, attrs, ...children)`: Safe HTML element factory.
- `createSvgEl(tag, attrs, ...children)`: Safe SVG element factory.
- `clear(node)`: Removes all child nodes cleanly.
- `setText(node, value)`: Assigns `textContent` safely.
