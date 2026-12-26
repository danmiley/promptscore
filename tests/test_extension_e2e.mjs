/**
 * Self-contained Loaded-Extension End-to-End Regression Suite
 *
 * Launches Chromium with the unpacked Chrome MV3 extension loaded from `extension/`,
 * serves a hermetic local ProseMirror chat fixture on an ephemeral localhost port,
 * and verifies all user-facing UX & feature capabilities via resilient locators:
 *   1. MV3 service worker registration & side panel load (zero console/page errors)
 *   2. Initial composer auto-sync + Refresh from active chat tab
 *   3. Proactive live typing sync (PROMPT_CHANGED) from ProseMirror composer -> side panel
 *   4. Manual prompt editing in side panel & exact scores across sample prompts
 *      (thin-request: 331 Developing, partial-task: 567 Usable, disciplined-task: 816 Disciplined)
 *   5. Artifact 1 (Credit Score): gauge, band badge, Why this score (including vague-word penalty),
 *      How to raise it (point tips + Top Tier fallback), expandable 8-dimension rubric table
 *   6. Artifact 2 (Markup): segment cards, Preserve/Refine badges, CTA switch to Golden tab
 *   7. Artifact 3 (Golden Prompt): canonical output, Copy Golden toast, Insert into Chat Composer
 *      updating the live ProseMirror DOM + re-scoring panel
 *   8. Optional screenshot capture when `E2E_SCREENSHOT_DIR` is set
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

const CHAT_FIXTURE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Hermetic Chat Fixture</title>
</head>
<body>
  <main>
    <h1>Mock Claude Chat</h1>
    <div id="composer" class="ProseMirror" contenteditable="true" role="textbox" aria-label="Chat composer"><p>${SAMPLE_PARTIAL.replace(/\n\n/g, '</p><p>')}</p></div>
  </main>
</body>
</html>`;

function startFixtureServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/' || req.url === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CHAT_FIXTURE_HTML);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}/index.html` });
    });
  });
}

async function waitForText(locator, expectedPattern, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const text = (await locator.textContent()) ?? '';
    if (expectedPattern instanceof RegExp ? expectedPattern.test(text) : text.includes(expectedPattern)) {
      return text;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  const actual = (await locator.textContent()) ?? '';
  throw new Error(`Timed out waiting for ${expectedPattern}; actual text: "${actual}"`);
}

async function main() {
  if (SCREENSHOT_DIR) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const { server, url: chatUrl } = await startFixtureServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptscore-e2e-'));
  const consoleErrors = [];
  const pageErrors = [];

  console.log(`[E2E] Fixture server: ${chatUrl}`);
  console.log(`[E2E] Loading extension: ${EXTENSION_PATH}`);

  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        '--headless=new',
        '--no-sandbox'
      ],
      viewport: { width: 420, height: 820 }
    });

    // 1. Wait for MV3 service worker
    let worker = context.serviceWorkers()[0];
    if (!worker) {
      worker = await context.waitForEvent('serviceworker', { timeout: 10000 });
    }
    const extId = new URL(worker.url()).host;
    assert.ok(extId, 'Extension ID should be present');
    console.log(`[E2E] Service worker active: ${extId}`);

    // 2. Open hermetic ProseMirror chat tab
    const chatPage = await context.newPage();
    await chatPage.setViewportSize({ width: 900, height: 700 });
    await chatPage.goto(chatUrl, { waitUntil: 'domcontentloaded' });

    // 3. Open Side Panel page
    const panel = await context.newPage();
    panel.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    panel.on('pageerror', (err) => pageErrors.push(String(err)));
    await panel.goto(`chrome-extension://${extId}/sidepanel.html`, { waitUntil: 'domcontentloaded' });

    const promptInput = panel.getByPlaceholder(/Highlight text on the page/i);
    const refreshBtn = panel.getByRole('button', { name: /Refresh/i });
    const scoreTab = panel.getByRole('tab', { name: /Credit Score/i });
    const markupTab = panel.getByRole('tab', { name: /Markup/i });
    const goldenTab = panel.getByRole('tab', { name: /Golden Prompt/i });
    const toast = panel.getByRole('status');

    // 4. Verify initial sync / refresh reads from ProseMirror composer
    await refreshBtn.click();
    await waitForText(panel.locator('body'), /567/);
    const syncedValue = await promptInput.inputValue();
    assert.ok(syncedValue.includes('Fix the flaky checkout test'), `Expected synced partial prompt, got: ${syncedValue}`);
    await waitForText(panel.locator('body'), /31 words/);
    await waitForText(panel.locator('body'), /Usable/);
    console.log('[E2E] ✓ Initial composer sync & refresh verified (567 Usable, 31 words)');

    if (SCREENSHOT_DIR) {
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, '01_score_partial.png') });
    }

    // 5. Verify Artifact 1: Why this score, How to raise it, and 8-dimension rubric accordion
    const bodyTextPartial = await panel.locator('body').textContent();
    assert.ok(bodyTextPartial.includes('Why this score'), 'Should render Why this score section');
    assert.ok(bodyTextPartial.includes('How to raise it'), 'Should render How to raise it section');
    assert.match(bodyTextPartial, /\+\d+\s*pts/, 'Should render point-bearing improvement tips');

    await panel.getByText(/View Full Structural Rubric/i).click();
    const rubricRows = await panel.locator('table tbody tr').count();
    assert.equal(rubricRows, 8, 'Rubric table should display all 8 dimensions');
    console.log('[E2E] ✓ Artifact 1 (Score, diagnostics, tips, 8-row rubric accordion) verified');

    // 6. Verify Artifact 2: Markup tab, Preserve/Refine segments, and CTA button to Golden tab
    await markupTab.click();
    assert.equal(await markupTab.getAttribute('aria-selected'), 'true');
    const markupText = await panel.locator('[role="tabpanel"]').nth(1).textContent();
    assert.ok(markupText.includes('Segment 1'), 'Markup should render Segment 1');
    assert.ok(markupText.includes('Segment 3'), 'Markup should render Segment 3');
    assert.ok(markupText.includes('Preserve'), 'Partial prompt should include Preserve badge');

    if (SCREENSHOT_DIR) {
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, '02_markup_partial.png') });
    }

    await panel.getByRole('button', { name: /View Recommended Golden Prompt/i }).click();
    assert.equal(await goldenTab.getAttribute('aria-selected'), 'true', 'CTA button should switch to Golden tab');
    console.log('[E2E] ✓ Artifact 2 (Markup segments & CTA switch to Golden) verified');

    // 7. Verify Artifact 3: Golden Prompt content, Copy button, and Insert into Chat Composer
    const goldenText = await panel.locator('pre').textContent();
    assert.ok(goldenText.includes('Fix the flaky checkout test'), 'Golden prompt should preserve original intent');
    assert.ok(goldenText.includes('Done when:'), 'Golden prompt should append missing Done when section');
    assert.ok(goldenText.includes('Verify:'), 'Golden prompt should append missing Verify section');

    if (SCREENSHOT_DIR) {
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, '03_golden_partial.png') });
    }

    await panel.getByRole('button', { name: /Copy Golden/i }).click();
    await waitForText(toast, /copied/i);

    await panel.getByRole('button', { name: /Insert into Chat Composer/i }).click();
    await waitForText(toast, /Replaced draft with Golden Prompt/i);

    const replacedComposerText = await chatPage.locator('#composer').innerText();
    assert.ok(replacedComposerText.includes('Done when:'), 'ProseMirror composer should receive Golden Prompt');
    assert.ok(replacedComposerText.includes('Verify:'), 'ProseMirror composer should contain Verify block');
    console.log('[E2E] ✓ Artifact 3 (Golden output, Copy toast, Insert into ProseMirror) verified');

    // 8. Verify live typing sync (PROMPT_CHANGED) from chat page -> side panel
    await scoreTab.click();
    await chatPage.bringToFront();
    await chatPage.evaluate((txt) => {
      const el = document.getElementById('composer');
      el.focus();
      el.innerHTML = `<p>${txt}</p>`;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, SAMPLE_THIN);

    await panel.bringToFront();
    await waitForText(panel.locator('body'), /331/, 6000);
    await waitForText(panel.locator('body'), /Developing/);
    await waitForText(panel.locator('body'), /Vague-word penalty/);
    console.log('[E2E] ✓ Live typing sync (PROMPT_CHANGED) + vague-word penalty verified (331 Developing)');

    // 9. Verify manual edit in side panel for disciplined prompt (816 Disciplined + Top Tier fallback)
    await promptInput.fill(SAMPLE_DISCIPLINED);
    await promptInput.dispatchEvent('input');
    await waitForText(panel.locator('body'), /816/);
    await waitForText(panel.locator('body'), /Disciplined/);
    await waitForText(panel.locator('body'), /Top Tier/);
    await waitForText(panel.locator('body'), /87 words/);
    console.log('[E2E] ✓ Manual edit + Disciplined prompt (816, Top Tier) verified');

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
    console.log('[E2E] SUCCESS: All extension UX & feature checks passed with zero console/page errors!');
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
