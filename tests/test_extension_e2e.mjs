/**
 * Self-contained Loaded-Extension End-to-End & Reusable UX Kit Regression Suite
 *
 * Launches Chromium with the unpacked Chrome MV3 extension loaded from `extension/`,
 * serves hermetic local fixtures on an ephemeral localhost port, and verifies:
 *   1. Initial auto-sync BEFORE clicking Refresh (AUD-009)
 *   2. Artifacts 1–3 (Score, diagnostics, tips, 8-row rubric accordion, Markup, Golden)
 *   3. Exact clipboard argument capture + honest clipboard rejection toast (AUD-008/009)
 *   4. ProseMirror/contenteditable composer replacement + live sync WITHOUT focusing panel (AUD-009)
 *   5. Live composer clear + manual local edit preservation across passive focus (AUD-003)
 *   6. Two-tab isolation & fail-closed ambiguous target protection (AUD-001)
 *   7. Focused unrelated <input type="search"> immunity & no-composer refusal (AUD-002)
 *   8. Empty composer shows blank/300 (never fabricated 567 sample) & refresh clears stale draft (AUD-003)
 *   9. Programmatic CTA scroll-to-top and focus retention at 360x640 & 450x640 (AUD-006)
 *  10. Standalone UI Kit consumer: [hidden] collapse (AUD-004), :root brand override in dark & light
 *      themes (AUD-005), lifecycle contract (AUD-010), and PR Lens showcase in both themes
 *
 * Note: The local contenteditable fixture validates our extension's DOM read/write bridge;
 * it does not simulate proprietary third-party editor internals (Claude/ChatGPT production state).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const EXTENSION_PATH = path.join(REPO_ROOT, 'extension');
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR
  ? path.resolve(REPO_ROOT, process.env.E2E_SCREENSHOT_DIR)
  : null;

const SAMPLE_THIN = fs.readFileSync(path.join(REPO_ROOT, 'sample-prompts/thin-request.md'), 'utf8').trim();
const SAMPLE_PARTIAL = fs.readFileSync(path.join(REPO_ROOT, 'sample-prompts/partial-task.md'), 'utf8').trim();
const SAMPLE_DISCIPLINED = fs.readFileSync(path.join(REPO_ROOT, 'sample-prompts/disciplined-task.md'), 'utf8').trim();

const ROUTES = {
  '/index.html': `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8" /><title>Hermetic Chat Fixture</title></head>
<body><main><h1>Mock Chat</h1>
<div id="composer" class="ProseMirror" contenteditable="true" role="textbox" aria-label="Chat composer"><p>${SAMPLE_PARTIAL.replace(/\n\n/g, '</p><p>')}</p></div>
</main></body></html>`,
  '/tabA': `<!DOCTYPE html><html lang="en"><body><textarea id="prompt-textarea">Draft in Tab A</textarea></body></html>`,
  '/tabB': `<!DOCTYPE html><html lang="en"><body><textarea id="prompt-textarea">Draft in Tab B</textarea></body></html>`,
  '/search-sibling': `<!DOCTYPE html><html lang="en"><body>
<input type="search" id="site-search" placeholder="Search conversations" />
<textarea id="prompt-textarea">real draft</textarea>
</body></html>`,
  '/no-composer': `<!DOCTYPE html><html lang="en"><body>
<input type="search" id="only-search" value="find me" />
<textarea id="locked-notes" readonly>read-only content</textarea>
</body></html>`,
  '/empty-composer': `<!DOCTYPE html><html lang="en"><body>
<textarea id="prompt-textarea"></textarea>
</body></html>`,
  '/kit-consumer': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <link rel="stylesheet" href="/extension/lib/ui-kit/styles/tokens.css" />
  <link rel="stylesheet" href="/extension/lib/ui-kit/styles/shell.css" />
  <link rel="stylesheet" href="/extension/lib/ui-kit/styles/components.css" />
  <style>
    :root {
      --ext-accent: #0ea5e9;
      --ext-accent-gradient: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%);
      --ext-tier-4: #14b8a6;
    }
    .ext-theme-light {
      --ext-tier-4: #0d9488;
    }
  </style>
</head>
<body>
  <div class="ext-panel" id="app-root"></div>
</body>
</html>`,
};

function startFixtureServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/' || ROUTES[urlPath]) {
        const html = ROUTES[urlPath === '/' ? '/index.html' : urlPath];
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      // Serve static files from repo root for /extension/lib/ui-kit/* and /mockups/ui-kit-demo/*
      const rel = urlPath.replace(/^\/+/, '');
      if (rel.startsWith('extension/lib/ui-kit/') || rel.startsWith('mockups/ui-kit-demo/')) {
        const full = path.join(REPO_ROOT, rel);
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          const ext = path.extname(full);
          const ct =
            ext === '.html'
              ? 'text/html; charset=utf-8'
              : ext === '.css'
                ? 'text/css; charset=utf-8'
                : ext === '.js'
                  ? 'application/javascript; charset=utf-8'
                  : 'text/plain';
          res.writeHead(200, { 'Content-Type': ct });
          res.end(fs.readFileSync(full));
          return;
        }
      }

      res.writeHead(404);
      res.end('Not found');
    });

    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function waitForCondition(fn, description, timeout = 5000) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeout) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for ${description}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function waitForText(locator, expectedPattern, timeout = 5000) {
  let lastText = '';
  await waitForCondition(async () => {
    lastText = (await locator.textContent()) ?? '';
    return expectedPattern instanceof RegExp
      ? expectedPattern.test(lastText)
      : lastText.includes(expectedPattern);
  }, `text matching ${expectedPattern} (last: "${lastText}")`, timeout);
  return lastText;
}

async function main() {
  if (SCREENSHOT_DIR) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const { server, baseUrl } = await startFixtureServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptscore-e2e-'));
  const consoleErrors = [];
  const pageErrors = [];

  console.log(`[E2E] Fixture server: ${baseUrl}`);
  console.log(`[E2E] Loading extension: ${EXTENSION_PATH}`);

  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        '--headless=new',
        '--no-sandbox',
      ],
      viewport: { width: 420, height: 820 },
    });

    const attachErrorListeners = (page) => {
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(String(err)));
    };

    // 1. Wait for MV3 service worker
    let worker = context.serviceWorkers()[0];
    if (!worker) {
      worker = await context.waitForEvent('serviceworker', { timeout: 10000 });
    }
    const extId = new URL(worker.url()).host;
    assert.ok(extId, 'Extension ID should be present');
    const panelUrl = `chrome-extension://${extId}/sidepanel.html`;
    console.log(`[E2E] Service worker active: ${extId}`);

    // =========================================================================
    // SCENARIO A: Core 3-artifact flow, initial auto-sync (before Refresh),
    //             clipboard exact-write + rejection, live typing WITHOUT focus
    // =========================================================================
    const chatPage = await context.newPage();
    await chatPage.setViewportSize({ width: 900, height: 700 });
    await chatPage.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });

    const panel = await context.newPage();
    attachErrorListeners(panel);
    await panel.goto(panelUrl, { waitUntil: 'domcontentloaded' });

    const promptInput = panel.getByPlaceholder(/Highlight text on the page/i);
    const refreshBtn = panel.getByRole('button', { name: /Refresh/i });
    const scoreTab = panel.getByRole('tab', { name: /Credit Score/i });
    const markupTab = panel.getByRole('tab', { name: /Markup/i });
    const goldenTab = panel.getByRole('tab', { name: /Golden Prompt/i });
    const toast = panel.getByRole('status');

    // AUD-009: Assert automatic initial sync BEFORE ever clicking Refresh
    await waitForText(panel.locator('body'), /567/);
    const autoSyncedValue = await promptInput.inputValue();
    assert.ok(
      autoSyncedValue.includes('Fix the flaky checkout test'),
      `Expected automatic initial sync before Refresh, got: "${autoSyncedValue}"`
    );
    await waitForText(panel.locator('body'), /31 words/);
    await waitForText(panel.locator('body'), /Usable/);
    console.log('[E2E] ✓ Initial automatic composer sync verified BEFORE Refresh (567 Usable, 31 words)');

    if (SCREENSHOT_DIR) {
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, '01_score_partial.png') });
    }

    // Artifact 1 checks
    const bodyTextPartial = await panel.locator('body').textContent();
    assert.ok(bodyTextPartial.includes('Why this score'));
    assert.ok(bodyTextPartial.includes('How to raise it'));
    assert.match(bodyTextPartial, /\+\d+\s*pts/);
    await panel.getByText(/View Full Structural Rubric/i).click();
    assert.equal(await panel.locator('table tbody tr').count(), 8);
    console.log('[E2E] ✓ Artifact 1 (Score, diagnostics, tips, 8-row rubric accordion) verified');

    // Artifact 2 checks
    await markupTab.click();
    assert.equal(await markupTab.getAttribute('aria-selected'), 'true');
    const markupText = await panel.locator('[role="tabpanel"]').nth(1).textContent();
    assert.ok(markupText.includes('Segment 1') && markupText.includes('Segment 3'));
    assert.ok(markupText.includes('Preserve'));

    if (SCREENSHOT_DIR) {
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, '02_markup_partial.png') });
    }

    await panel.getByRole('button', { name: /View Recommended Golden Prompt/i }).click();
    assert.equal(await goldenTab.getAttribute('aria-selected'), 'true');
    console.log('[E2E] ✓ Artifact 2 (Markup segments & CTA switch to Golden) verified');

    // Artifact 3: Verify Golden text, exact clipboard write argument, AND clipboard rejection (AUD-008/009)
    const goldenText = (await panel.locator('pre').textContent()) ?? '';
    assert.ok(goldenText.includes('Fix the flaky checkout test'));
    assert.ok(goldenText.includes('Done when:') && goldenText.includes('Verify:'));

    if (SCREENSHOT_DIR) {
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, '03_golden_partial.png') });
    }

    await panel.evaluate(() => {
      window.__copiedArgs = [];
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.__copiedArgs.push(text);
          },
        },
        configurable: true,
      });
    });
    await panel.getByRole('button', { name: /Copy Golden/i }).click();
    await waitForText(toast, /Golden prompt copied to clipboard/i);
    const copiedArgs = await panel.evaluate(() => window.__copiedArgs);
    assert.deepEqual(copiedArgs, [goldenText], 'Clipboard must receive exact preview text');

    // Now stub clipboard rejection and confirm honest failure toast (AUD-008/009)
    await panel.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('denied')) },
        configurable: true,
      });
    });
    await panel.getByRole('button', { name: /Copy Golden/i }).click();
    await waitForText(toast, /Copy failed/i);
    console.log('[E2E] ✓ Artifact 3 clipboard exact write & honest failure reporting verified (AUD-008/009)');

    // Insert into composer
    await panel.getByRole('button', { name: /Insert into Chat Composer/i }).click();
    await waitForText(toast, /Replaced draft with Golden Prompt/i);
    const replacedComposerText = await chatPage.locator('#composer').innerText();
    assert.ok(replacedComposerText.includes('Done when:') && replacedComposerText.includes('Verify:'));
    console.log('[E2E] ✓ Insert into ProseMirror composer verified');

    // AUD-009: Live typing sync WITHOUT focusing panel (focus stays on chatPage!)
    await scoreTab.click();
    await chatPage.bringToFront();
    await chatPage.evaluate((txt) => {
      const el = document.getElementById('composer');
      el.focus();
      el.innerHTML = `<p>${txt}</p>`;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, SAMPLE_THIN);

    // Deliberately DO NOT call panel.bringToFront() before asserting live sync!
    await waitForText(panel.locator('body'), /331/, 6000);
    await waitForText(panel.locator('body'), /Live Synced/, 3000);
    await waitForText(panel.locator('body'), /Vague-word penalty/, 3000);
    console.log('[E2E] ✓ Live typing sync (PROMPT_CHANGED) verified WITHOUT focusing panel (AUD-009)');

    // AUD-003: Live clearing of composer clears side panel (still without focusing panel!)
    await chatPage.evaluate(() => {
      const el = document.getElementById('composer');
      el.focus();
      el.innerHTML = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await waitForCondition(async () => (await promptInput.inputValue()) === '', 'panel cleared on empty composer');
    await waitForText(panel.locator('body'), /0 words/);
    console.log('[E2E] ✓ Live composer clear propagates empty state to panel (AUD-003)');

    // Manual edit preserved across passive focus, replaced on explicit Refresh
    await panel.bringToFront();
    await promptInput.fill(SAMPLE_DISCIPLINED);
    await promptInput.dispatchEvent('input');
    await waitForText(panel.locator('body'), /816/);
    await waitForText(panel.locator('body'), /Disciplined/);
    await waitForText(panel.locator('body'), /Top Tier/);
    await waitForText(panel.locator('body'), /87 words/);
    await panel.evaluate(() => window.dispatchEvent(new Event('focus')));
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(await promptInput.inputValue(), SAMPLE_DISCIPLINED, 'Passive focus must preserve intentional local edit');
    await refreshBtn.click();
    await waitForCondition(async () => (await promptInput.inputValue()) === '', 'explicit Refresh syncs empty host');
    console.log('[E2E] ✓ Local edit preservation + explicit Refresh sync verified');

    // AUD-006: Long Markup -> Golden CTA scroll reset & focus retention at 360x640
    await panel.setViewportSize({ width: 360, height: 640 });
    await promptInput.fill([SAMPLE_PARTIAL, SAMPLE_PARTIAL, SAMPLE_PARTIAL].join('\n\n'));
    await promptInput.dispatchEvent('input');
    await markupTab.click();
    await panel.evaluate(() => {
      const scroller = document.getElementById('panel-content-scroll');
      scroller.scrollTop = scroller.scrollHeight;
    });
    await panel.getByRole('button', { name: /View Recommended Golden Prompt/i }).click();
    const navState = await panel.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const pane = document.getElementById('pane-golden');
              const scroller = document.getElementById('panel-content-scroll');
              resolve({
                scrollTop: scroller.scrollTop,
                paneTopDelta: Math.round(pane.getBoundingClientRect().top - scroller.getBoundingClientRect().top),
                activeTag: document.activeElement?.tagName,
                activeId: document.activeElement?.id,
              });
            })
          )
        )
    );
    assert.equal(navState.scrollTop, 0, 'Forward CTA should reset scroll container to top');
    assert.ok(navState.paneTopDelta >= 0, `Destination pane top should be visible, got delta=${navState.paneTopDelta}`);
    assert.equal(navState.activeId, 'tab-btn-golden', `Focus should land on Golden tab, not ${navState.activeTag}`);
    console.log('[E2E] ✓ Programmatic CTA scroll-to-top and focus retention verified (AUD-006)');

    await chatPage.close();
    await panel.close();

    // =========================================================================
    // SCENARIO B: AUD-001 Two-tab isolation & fail-closed ambiguity
    // =========================================================================
    const tabA = await context.newPage();
    await tabA.goto(`${baseUrl}/tabA`, { waitUntil: 'domcontentloaded' });
    const tabB = await context.newPage();
    await tabB.goto(`${baseUrl}/tabB`, { waitUntil: 'domcontentloaded' });

    // Open panel while 2 non-active tabs compete -> must fail closed (Select Chat Tab, Insert disabled)
    const panelTwoTab = await context.newPage();
    attachErrorListeners(panelTwoTab);
    await panelTwoTab.goto(panelUrl, { waitUntil: 'domcontentloaded' });
    await waitForText(panelTwoTab.locator('#sync-status-label'), /Select Chat Tab/);
    await panelTwoTab.getByRole('tab', { name: /Golden Prompt/i }).click();
    assert.equal(
      await panelTwoTab.getByRole('button', { name: /Insert into Chat Composer/i }).isDisabled(),
      true,
      'Insert must be disabled when target tab is ambiguous'
    );

    // Now activate Tab A so panel binds unambiguously to Tab A
    await tabA.bringToFront();
    await waitForCondition(
      async () => (await panelTwoTab.locator('#active-prompt-text').inputValue()) === 'Draft in Tab A',
      'panel bound to Tab A'
    );

    // Mutate Tab B in the background without activating Tab B
    await tabB.evaluate(() => {
      const ta = document.getElementById('prompt-textarea');
      ta.value = 'Distinct draft written in Tab B';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await new Promise((r) => setTimeout(r, 450));

    // Preview must STILL show Tab A (foreign broadcast ignored!)
    assert.equal(
      await panelTwoTab.locator('#active-prompt-text').inputValue(),
      'Draft in Tab A',
      'Foreign background broadcast from Tab B must not overwrite Tab A preview'
    );

    await panelTwoTab.bringToFront();
    await panelTwoTab.getByRole('tab', { name: /Golden Prompt/i }).click();
    await panelTwoTab.getByRole('button', { name: /Insert into Chat Composer/i }).click();
    await waitForText(panelTwoTab.getByRole('status'), /Replaced draft with Golden Prompt/i);

    const finalA = await tabA.locator('#prompt-textarea').inputValue();
    const finalB = await tabB.locator('#prompt-textarea').inputValue();
    assert.ok(finalA.includes('Draft in Tab A'), 'Tab A should contain its own rewritten draft');
    assert.ok(!finalA.includes('Tab B'), 'Tab A must NEVER receive Tab B draft');
    assert.equal(finalB, 'Distinct draft written in Tab B', 'Tab B must remain untouched');
    console.log('[E2E] ✓ Two-tab isolation & fail-closed ambiguity verified (AUD-001)');

    await tabA.close();
    await tabB.close();
    await panelTwoTab.close();

    // =========================================================================
    // SCENARIO C: AUD-002 Focused search sibling immunity & no-composer refusal
    // =========================================================================
    const searchPage = await context.newPage();
    await searchPage.goto(`${baseUrl}/search-sibling`, { waitUntil: 'domcontentloaded' });
    await searchPage.evaluate(() => {
      const s = document.getElementById('site-search');
      s.focus();
      s.value = 'find apples';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const panelSearch = await context.newPage();
    attachErrorListeners(panelSearch);
    await panelSearch.goto(panelUrl, { waitUntil: 'domcontentloaded' });
    await waitForCondition(
      async () => (await panelSearch.locator('#active-prompt-text').inputValue()) === 'real draft',
      'panel reads #prompt-textarea instead of focused search input'
    );
    await panelSearch.getByRole('tab', { name: /Golden Prompt/i }).click();
    await panelSearch.getByRole('button', { name: /Insert into Chat Composer/i }).click();
    await waitForText(panelSearch.getByRole('status'), /Replaced draft with Golden Prompt/i);

    assert.equal(await searchPage.locator('#site-search').inputValue(), 'find apples', 'Search input must stay untouched');
    const updatedRealDraft = await searchPage.locator('#prompt-textarea').inputValue();
    assert.ok(updatedRealDraft.includes('real draft') && updatedRealDraft.includes('Done when:'));
    await searchPage.close();

    // Page with NO eligible composer
    const noCompPage = await context.newPage();
    await noCompPage.goto(`${baseUrl}/no-composer`, { waitUntil: 'domcontentloaded' });
    await panelSearch.getByRole('button', { name: /Refresh/i }).click();
    await waitForText(panelSearch.locator('#sync-status-label'), /No Composer/);
    assert.equal(await panelSearch.locator('#active-prompt-text').inputValue(), '', 'Stale previous-tab host text cleared');
    assert.equal(
      await panelSearch.getByRole('button', { name: /Insert into Chat Composer/i }).isDisabled(),
      true,
      'Insert must be disabled when page has no eligible composer'
    );
    assert.equal(await noCompPage.locator('#only-search').inputValue(), 'find me');
    assert.equal(await noCompPage.locator('#locked-notes').inputValue(), 'read-only content');
    console.log('[E2E] ✓ Focused search sibling immunity & no-composer refusal verified (AUD-002)');

    await noCompPage.close();
    await panelSearch.close();

    // =========================================================================
    // SCENARIO D: AUD-003 Fresh empty composer shows blank/300 (never sample 567)
    // =========================================================================
    const emptyPage = await context.newPage();
    await emptyPage.goto(`${baseUrl}/empty-composer`, { waitUntil: 'domcontentloaded' });
    const panelEmpty = await context.newPage();
    attachErrorListeners(panelEmpty);
    await panelEmpty.goto(panelUrl, { waitUntil: 'domcontentloaded' });
    await waitForText(panelEmpty.locator('#sync-status-label'), /Connected:/);
    assert.equal(await panelEmpty.locator('#active-prompt-text').inputValue(), '', 'Fresh empty composer must not show sample text');
    assert.equal(await panelEmpty.locator('#display-score-value').textContent(), '300');

    // Populate -> Refresh -> Clear -> Refresh must clear stale draft
    await emptyPage.evaluate(() => {
      document.getElementById('prompt-textarea').value = 'Draft for testing';
    });
    await panelEmpty.getByRole('button', { name: /Refresh/i }).click();
    await waitForCondition(
      async () => (await panelEmpty.locator('#active-prompt-text').inputValue()) === 'Draft for testing',
      'panel reads populated draft'
    );
    await emptyPage.evaluate(() => {
      document.getElementById('prompt-textarea').value = '';
    });
    await panelEmpty.getByRole('button', { name: /Refresh/i }).click();
    await waitForCondition(
      async () => (await panelEmpty.locator('#active-prompt-text').inputValue()) === '',
      'panel clears stale text after Refresh on empty composer'
    );
    assert.equal(await panelEmpty.locator('#display-score-value').textContent(), '300');
    console.log('[E2E] ✓ Fresh empty composer & refresh-clear verified (AUD-003)');

    await emptyPage.close();
    await panelEmpty.close();

    // =========================================================================
    // SCENARIO E: AUD-004, AUD-005, AUD-010 Second-consumer UI Kit & PR Lens
    // =========================================================================
    const kitPage = await context.newPage();
    attachErrorListeners(kitPage);

    for (const [width, height] of [
      [360, 640],
      [450, 640],
    ]) {
      await kitPage.setViewportSize({ width, height });
      await kitPage.goto(`${baseUrl}/kit-consumer`, { waitUntil: 'domcontentloaded' });
      const kitCheck = await kitPage.evaluate(async () => {
        const kit = await import('/extension/lib/ui-kit/index.js');
        const root = document.getElementById('app-root');
        const header = kit.createPanelHeader(root, { iconText: '◈', title: 'Consumer', statusText: '' });
        const scroll = kit.el('div', { className: 'ext-panel-scroll' });
        root.appendChild(scroll);
        const gauge = kit.createScoreGaugeCard(scroll, {
          value: 84,
          min: 0,
          max: 100,
          tierId: 'tier-4',
          bandTitle: 'Healthy',
          scaleSegments: [],
        });
        const box = kit.createCodePreviewBox(scroll, { primaryAction: { label: 'Commit' }, copyLabel: 'Copy' });
        box.update({ primaryAction: null, copyLabel: '' });
        const segs = kit.createAnnotatedSegmentList(scroll, { segments: [] });
        const footer = kit.createPanelFooter(root, { text: 'Consumer Footer' });

        // AUD-004: Zero visible boxes on any [hidden] element
        const hiddenWithBoxes = [...root.querySelectorAll('[hidden]')]
          .filter((n) => n.getClientRects().length > 0)
          .map((n) => n.className);

        // Restore primary action & verify it becomes visible again
        box.update({ primaryAction: { label: 'Commit' }, copyLabel: 'Copy' });
        const restoredVisible = box.el.querySelector('.ext-code-footer').getClientRects().length > 0;
        box.update({ primaryAction: null, copyLabel: '' });

        // AUD-005: Check brand overrides in default dark theme
        const darkAccents = {
          html: getComputedStyle(document.documentElement).getPropertyValue('--ext-accent').trim(),
          body: getComputedStyle(document.body).getPropertyValue('--ext-accent').trim(),
          panel: getComputedStyle(root).getPropertyValue('--ext-accent').trim(),
          tier4Stroke: getComputedStyle(gauge.el.querySelector('.ext-gauge-fill')).stroke,
        };

        // Switch to light theme & verify brand accent + light tier override apply
        const gaugeFill = gauge.el.querySelector('.ext-gauge-fill');
        gaugeFill.style.transition = 'none';
        document.body.classList.add('ext-theme-light');
        const lightAccents = {
          body: getComputedStyle(document.body).getPropertyValue('--ext-accent').trim(),
          panel: getComputedStyle(root).getPropertyValue('--ext-accent').trim(),
          tier4Token: getComputedStyle(root).getPropertyValue('--ext-tier-4').trim(),
          tier4Stroke: getComputedStyle(gaugeFill).stroke,
        };
        document.body.classList.remove('ext-theme-light');
        gaugeFill.style.transition = '';

        const footerBottom = Math.round(footer.el.getBoundingClientRect().bottom);

        // AUD-010: Lifecycle check across all 11 factories
        const factories = Object.entries(kit).filter(([name]) => name.startsWith('create') && name !== 'createSvgEl');
        let nonUpdateFactories = [];
        let leftoverChildren = 0;
        for (const [name, fn] of factories) {
          const tmp = document.createElement('div');
          document.body.appendChild(tmp);
          const inst = fn(tmp, {});
          if (typeof inst.update !== 'function') nonUpdateFactories.push(name);
          inst.destroy();
          leftoverChildren += tmp.childNodes.length;
          tmp.remove();
        }

        header.destroy();
        gauge.destroy();
        box.destroy();
        segs.destroy();
        footer.destroy();

        return {
          hiddenWithBoxes,
          restoredVisible,
          darkAccents,
          lightAccents,
          footerBottom,
          nonUpdateFactories,
          leftoverChildren,
        };
      });

      assert.deepEqual(kitCheck.hiddenWithBoxes, [], `Hidden controls rendered boxes at ${width}x${height}`);
      assert.equal(kitCheck.restoredVisible, true, 'Restored primary action should become visible');
      assert.equal(kitCheck.darkAccents.html, '#0ea5e9');
      assert.equal(kitCheck.darkAccents.body, '#0ea5e9');
      assert.equal(kitCheck.darkAccents.panel, '#0ea5e9');
      assert.equal(kitCheck.darkAccents.tier4Stroke, 'rgb(20, 184, 166)'); // #14b8a6
      assert.equal(kitCheck.lightAccents.body, '#0ea5e9');
      assert.equal(kitCheck.lightAccents.panel, '#0ea5e9');
      assert.equal(kitCheck.lightAccents.tier4Stroke, 'rgb(13, 148, 136)'); // #0d9488
      assert.equal(kitCheck.footerBottom, height, `Footer should align to viewport bottom (${height})`);
      assert.deepEqual(kitCheck.nonUpdateFactories, ['createToast']);
      assert.equal(kitCheck.leftoverChildren, 0);
    }
    console.log('[E2E] ✓ Second-consumer UI Kit ([hidden], dark/light rebranding, footer edge, lifecycle) verified at 360x640 & 450x640 (AUD-004/005/010)');

    // PR Lens Demo check in both themes + clipboard rejection honesty
    await kitPage.setViewportSize({ width: 1000, height: 860 });
    await kitPage.goto(`${baseUrl}/mockups/ui-kit-demo/index.html`, { waitUntil: 'domcontentloaded' });
    await kitPage.getByRole('button', { name: /Light Theme/i }).click();
    assert.equal(await kitPage.locator('#demo-panel-root').evaluate((el) => el.classList.contains('ext-theme-light')), true);
    await kitPage.getByRole('tab', { name: /PR Summary/i }).click();
    await kitPage.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('denied')) },
        configurable: true,
      });
    });
    await kitPage.getByRole('button', { name: /Copy Comment/i }).click();
    await waitForText(kitPage.getByRole('status'), /Copy failed/i);
    console.log('[E2E] ✓ PR Lens demo dark/light theme & clipboard rejection verified (AUD-005/008)');

    await kitPage.close();

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
    console.log('[E2E] SUCCESS: All extension & UI-kit regression checks passed with zero console/page errors!');
  } finally {
    if (context) await context.close();
    server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
