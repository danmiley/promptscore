# Extension UI Kit (`lib/ui-kit`)

A zero-build, dependency-free Vanilla ES Module UI kit designed for Manifest V3 browser side panels (360–450px wide) and popups.

## Design Guarantees
- **Zero browser-extension runtime coupling**: No extension messaging or tab APIs inside UI components.
- **Zero domain coupling**: All labels, ranges, tiers, and actions are passed as plain data props.
- **Safe DOM rendering**: All dynamic text is assigned with `textContent` and DOM nodes built via `dom.js` helpers.
- **Zero build step**: Load stylesheets directly via `<link>` and import components natively with `<script type="module">`.
- **Clean optional-control removal**: Scoped `[hidden]` rules collapse hidden kit controls to zero layout boxes and remove them from keyboard tab order without affecting unrelated host elements.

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

> **Note on `shell.css`:** `styles/shell.css` applies a document-level box-sizing/margin reset and sets `body { height: 100vh; overflow: hidden; }` for dedicated side panels and popups. If you are embedding individual widgets inside an existing scrollable page or popup, omit `shell.css` and load only `tokens.css` and `components.css`.

3. Mount a panel shell and import component factories from `lib/ui-kit/index.js` (omit `.ext-theme-dark` on `<body>`—dark mode is the default on `:root`):

```html
<body>
  <div class="ext-panel" id="app-root"></div>
  <script type="module" src="app/sidepanel.js"></script>
</body>
```

*(If your app renders `.ext-panel` inside an outer wrapper element like `<div id="app-root">`, add `class="ext-panel-mount"` to that wrapper so the panel fills 100% of viewport height and pins the footer cleanly to the bottom edge.)*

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

Dark mode is the default on `:root`. To switch to the built-in light theme, toggle `.ext-theme-light` on `<body>` or `.ext-panel`.

Override `--ext-*` custom properties in a stylesheet loaded after `tokens.css`. Brand accent tokens (`--ext-accent`, `--ext-accent-gradient`) set on `:root` inherit cleanly across **both** dark and light themes; add a `.ext-theme-light` block when you want light-specific tier or accent values:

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

/* Optional light-theme-specific overrides */
.ext-theme-light {
  --ext-accent: #0284c7;
  --ext-tier-4: #059669;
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

## Component Lifecycle & API Summary

All **11** component factories share the common lifecycle contract:
- `{ el, destroy() }` — mounts into `container` and removes all owned nodes and event listeners on `destroy()`.

They divide into two concrete interface groups:
1. **Updatable widgets (10 factories)**: accept `(container, props)` and additionally expose `update(nextProps)`.
2. **Imperative notification controller (`createToast`)**: accepts `(container, options?)` and exposes `show(message, durationMs = 2600)` and `hide()` (no `update()` method).

| Export | Kind | Key Props / Options | Extra Methods |
| :--- | :--- | :--- | :--- |
| `createPanelHeader` | Updatable widget | `iconText`, `title`, `subtitle`, `statusText`, `statusTone` (`'active'\|'idle'\|'warning'`) | `update` |
| `createSourceInputBar` | Updatable widget | `label`, `metricText`, `refreshLabel`, `refreshTitle`, `placeholder`, `value`, `rows`, `onInput`, `onRefresh` | `update`, `setValue`, `getValue`, `isFocused`, `setMetricText` |
| `createTabBar` | Updatable widget | `tabs: [{ id, badge, label, buttonId?, paneId? }]`, `activeTabId`, `panesContainer`, `onTabChange` | `update`, `panesRoot`, `setActiveTab`, `navigateTo`, `getActiveTab`, `getPane` |
| `createScoreGaugeCard` | Updatable widget | `value`, `min`, `max`, `rangeLabel`, `tierId` (`'tier-1'..'tier-4'`), `bandTitle`, `bandRange`, `summary`, `scaleSegments` | `update` |
| `createDiagnosticList` | Updatable widget | `icon`, `title`, `items: [{ kind: 'deficit'\|'credit', heading, detail, bullet? }]`, `emptyText` | `update` |
| `createTipCardList` | Updatable widget | `icon`, `title`, `items: [{ badge, title, detail }]`, `emptyText` | `update` |
| `createDataTableAccordion` | Updatable widget | `summary`, `columns`, `rows`, `open` | `update` |
| `createAnnotatedSegmentList` | Updatable widget | `leadBadge`, `leadSub`, `leadText`, `segments: [{ index, kind: 'keep'\|'gap', tagLabel, text, suggestionLabel?, suggestion }]`, `footerAction` | `update` |
| `createCodePreviewBox` | Updatable widget | `headerTag`, `headerPill`, `headerDescription`, `formatBadge`, `copyLabel`, `text`, `primaryAction: { icon?, label, note?, disabled?, onClick }`, `onCopy` | `update` |
| `createPanelFooter` | Updatable widget | `text`, `statusTone` (`'active'\|'idle'`) | `update` |
| `createToast` | Imperative notification | `id`, `testId` | `show(message, durationMs = 2600)`, `hide()` |

### DOM Helpers (`components/dom.js`)
- `el(tag, attrs, ...children)`: Safe HTML element factory.
- `createSvgEl(tag, attrs, ...children)`: Safe SVG element factory.
- `clear(node)`: Removes all child nodes cleanly.
- `setText(node, value)`: Assigns `textContent` safely.
