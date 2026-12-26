# PromptScore — Chrome Side Panel Extension (`v0.2.0`) ✦

An offline, privacy-first Chrome Side Panel extension that evaluates your AI prompts on a 300–850 credit score scale, provides interactive structural markup, and generates canonical Golden Prompts directly beside Claude, ChatGPT, and other AI chat interfaces.

---

## 🎯 Goals

Most AI prompts fail silently due to vague adjectives, missing finish lines, and unstated verification checks. PromptScore brings instant, offline structural grading directly into your chat workflow:
- **Instant Feedback**: Scores any prompt in `< 2ms` with zero external calls or LLM costs.
- **Visual Diagnostics**: Identifies which phrases carry weight and which create ambiguity.
- **One-Click Golden Fix**: Rewrites the prompt to superprompt best practices and injects it straight into your chat composer.
- **100% Privacy**: Evaluates completely in-memory on your machine. Your prompts never leave your browser.

---

## ✨ The Three Core Artifacts

1. **📊 Bold Credit Score (300–850 FICO-Style Scale)**:
   - Animated radial gauge illustrating prompt maturity.
   - 4-Tier Bands: `Developing` (300–499), `Usable` (500–649), `Strong` (650–749), `Disciplined` (750–850).
   - "Why this score" checklist and points-bearing tips (`+90 pts: Add an observable finish line`).
   - Transparent 8-characteristic rubric accordion.

2. **📝 Interactive Prompt Markup**:
   - Paragraph/block parsing with `Preserve` (green) and `Refine` (amber) tags.
   - Actionable inline suggestions to eliminate vague words and add pass/fail checks.

3. **🏆 Canonical Golden Prompt**:
   - Idealized rewrite adhering to superprompt discipline (`Done when:`, `Constraints:`, `Output:`, `Verify:`).
   - **One-Click "⚡ Insert into Chat Composer"**: Directly replaces your draft in Claude (`div.ProseMirror`) or ChatGPT (`#prompt-textarea`).
   - One-click clipboard copy.

---

## 🚀 Step-by-Step Installation Instructions

> **No build steps, no Python, no Node.js, and no API keys required.** The extension is completely self-contained using native ES Modules.

1. **Clone or Download the Repository**:
   ```bash
   git clone https://github.com/your-username/promptscore.git
   ```

2. **Open Chrome Extensions**:
   - Open Google Chrome and navigate to `chrome://extensions`.

3. **Turn On Developer Mode**:
   - Toggle **Developer mode** ON in the top-right corner.

4. **Load the Extension**:
   - Click **Load unpacked** and select the **`extension`** folder:
     ```
     /path/to/promptscore/extension
     ```

5. **Pin & Launch**:
   - Pin **PromptScore** in the Chrome toolbar, open [Claude](https://claude.ai) or [ChatGPT](https://chatgpt.com), and click the PromptScore icon to open the Side Panel.

---

## 🧱 Modular Architecture (`v0.2.0`)

`extension/` is organized into four strict layers with zero build dependencies:

- `engine/`: Pure deterministic JS rubric grader (`grader.js`, `rubric_data.js`, `rubric.json`) with verified 100% parity to `src/promptscore/`.
- `model/`: Pure view-model projection (`assessment-model.js`) with zero DOM or Chrome API dependencies.
- `lib/ui-kit/`: Reusable, domain-agnostic Chrome Extension UX Kit (11 DOM-safe ES-module components + `--ext-*` dark/light CSS tokens). See [lib/ui-kit/README.md](lib/ui-kit/README.md).
- `lib/bridge/` + `content_script.js`: Reusable MV3 Side Panel ↔ Active Tab bridge (`protocol.js`, `tab-bridge.js`) and structured page composer adapter.
- `app/` + `sidepanel.html`: Thin PromptScore composition root (`sidepanel.js`, `sidepanel-view.js`, `promptscore.css`).

For architectural diagrams, boundary invariants, and reuse guides, see [docs/EXTENSION_ARCHITECTURE.md](../docs/EXTENSION_ARCHITECTURE.md).

---

## 🛠 For Developers: Testing & Recompiling the Rubric

### Prerequisites (Developers Only — End Users Need None)
- **Python 3.12 + [`uv`](https://docs.astral.sh/uv/)**: `uv sync`
- **Node.js 20+ (verified on Node 26.15.0)**: `npm ci`
- **Playwright Chromium**: `npx playwright install chromium`

### Commands

```bash
# Recompile prompt-templates/rubric.toml -> extension/engine/rubric.{json,js}
python3 scripts/export_rubric_json.py

# Run all JavaScript parity, unit, and loaded-extension Chromium E2E checks
npm run test:all

# Or run individual lanes:
npm run test:parity   # Python <-> JS exact parity (score, band, words, quality<1e-9, ideal, segments)
npm run test:unit     # Model + TabBridge Node unit tests
npm run test:e2e      # Self-contained Chromium MV3 extension & UI-kit E2E suite
```
