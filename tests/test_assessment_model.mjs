import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import {
  SCORE_TIERS,
  classifyBandTier,
  classifySegment,
  formatWordCount,
  buildAssessmentViewModel,
} from '../extension/model/assessment-model.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);
const grader = require('../extension/engine/grader.js');
const { RUBRIC_DATA } = require('../extension/engine/rubric_data.js');
const compiledRubric = grader.compileRubric(RUBRIC_DATA);

function readSample(filename) {
  return fs.readFileSync(path.join(REPO_ROOT, 'sample-prompts', filename), 'utf-8');
}

describe('SCORE_TIERS', () => {
  test('defines 4 ordered tiers matching v0.1.0 scale bar titles and tier IDs', () => {
    assert.equal(SCORE_TIERS.length, 4);
    assert.deepEqual(
      SCORE_TIERS.map((t) => ({
        label: t.label,
        tierId: t.tierId,
        title: t.title,
      })),
      [
        { label: 'Developing', tierId: 'tier-1', title: 'Developing: 300–499' },
        { label: 'Usable', tierId: 'tier-2', title: 'Usable: 500–649' },
        { label: 'Strong', tierId: 'tier-3', title: 'Strong: 650–749' },
        { label: 'Disciplined', tierId: 'tier-4', title: 'Disciplined: 750–850' },
      ]
    );
    assert.ok(Object.isFrozen(SCORE_TIERS));
  });
});

describe('classifyBandTier', () => {
  test('maps exact v0.1.0 score cutoffs to tier-1..tier-4', () => {
    assert.equal(classifyBandTier(300), 'tier-1');
    assert.equal(classifyBandTier(499), 'tier-1');
    assert.equal(classifyBandTier(500), 'tier-2');
    assert.equal(classifyBandTier(649), 'tier-2');
    assert.equal(classifyBandTier(650), 'tier-3');
    assert.equal(classifyBandTier(749), 'tier-3');
    assert.equal(classifyBandTier(750), 'tier-4');
    assert.equal(classifyBandTier(819), 'tier-4');
    assert.equal(classifyBandTier(820), 'tier-4');
    assert.equal(classifyBandTier(850), 'tier-4');
  });
});

describe('formatWordCount', () => {
  test('handles singular vs plural word count labels', () => {
    assert.equal(formatWordCount(0), '0 words');
    assert.equal(formatWordCount(1), '1 word');
    assert.equal(formatWordCount(2), '2 words');
    assert.equal(formatWordCount(31), '31 words');
  });
});

describe('classifySegment', () => {
  test('classifies Replace, Add, and Make suggestions as Refine/gap', () => {
    for (const suggestion of [
      'Replace better with a concrete outcome.',
      'Add a pass/fail check to each numbered step, or cut the step if it is outside the outcome.',
      'Make this finish line something a person can run: a command, an exit status, or an inspection.',
    ]) {
      const result = classifySegment({ index: 2, text: 'Example segment', suggestion });
      assert.deepEqual(result, {
        index: 2,
        kind: 'gap',
        tagLabel: 'Refine',
        text: 'Example segment',
        suggestionLabel: 'Suggestion:',
        suggestion,
      });
    }
  });

  test('classifies Keep and context suggestions as Preserve/keep', () => {
    for (const suggestion of [
      'Keep. Covers: Named outcome, Named inputs.',
      'Keep. Heading only.',
      'This is context. Keep it, and make sure the finish line says what this fact changes.',
    ]) {
      const result = classifySegment({ index: 1, text: 'Context block', suggestion });
      assert.deepEqual(result, {
        index: 1,
        kind: 'keep',
        tagLabel: 'Preserve',
        text: 'Context block',
        suggestionLabel: 'Suggestion:',
        suggestion,
      });
    }
  });
});

describe('buildAssessmentViewModel — edge cases', () => {
  test('handles empty and whitespace-only prompts cleanly', () => {
    const vm = buildAssessmentViewModel('   \n  ', compiledRubric, grader);

    assert.equal(vm.rawText, '   \n  ');
    assert.equal(vm.trimmedText, '');
    assert.equal(vm.wordCount, 0);
    assert.equal(vm.wordCountLabel, '0 words');
    assert.equal(vm.gauge.value, 300);
    assert.equal(vm.gauge.min, 300);
    assert.equal(vm.gauge.max, 850);
    assert.equal(vm.gauge.rangeLabel, 'Range: 300 – 850');
    assert.equal(vm.gauge.tierId, 'tier-1');
    assert.equal(vm.gauge.bandTitle, 'Developing');
    assert.equal(vm.gauge.bandRange, '(300–499)');
    assert.deepEqual(
      vm.gauge.scaleSegments.filter((s) => s.active).map((s) => s.label),
      ['Developing']
    );
    assert.deepEqual(vm.segments, []);
    assert.equal(vm.tips.length, 3);
    assert.equal(vm.rubricTable.rows.length, 8);
    assert.ok(vm.goldenText.length > 0);
  });

  test('formats single-word vs multi-word prompts accurately', () => {
    const oneWord = buildAssessmentViewModel('hello', compiledRubric, grader);
    assert.equal(oneWord.wordCount, 1);
    assert.equal(oneWord.wordCountLabel, '1 word');

    const twoWords = buildAssessmentViewModel('fix bug', compiledRubric, grader);
    assert.equal(twoWords.wordCount, 2);
    assert.equal(twoWords.wordCountLabel, '2 words');
  });

  test('classifies soft finish-line segment (Make ...) as Refine/gap', () => {
    const softPrompt = [
      'Fix the checkout bug in tests/test_checkout.py.',
      '',
      'Done when the cart looks correct.',
    ].join('\n');
    const vm = buildAssessmentViewModel(softPrompt, compiledRubric, grader);

    assert.equal(vm.segments.length, 2);
    assert.equal(vm.segments[0].kind, 'keep');
    assert.equal(vm.segments[0].tagLabel, 'Preserve');
    assert.equal(vm.segments[1].kind, 'gap');
    assert.equal(vm.segments[1].tagLabel, 'Refine');
    assert.ok(vm.segments[1].suggestion.startsWith('Make'));
  });

  test('activates Strong tier (tier-3) when score falls in 650–749', () => {
    const strongPrompt = [
      'Fix the empty-cart failure in tests/test_checkout.py.',
      '',
      'Done when: `pytest tests/test_checkout.py` exits 0.',
      '',
      'Constraints:',
      '- Do not change the payment provider.',
      '',
      'Return a short summary of the fix.',
    ].join('\n');
    const vm = buildAssessmentViewModel(strongPrompt, compiledRubric, grader);

    assert.ok(vm.gauge.value >= 650 && vm.gauge.value <= 749, `expected Strong score, got ${vm.gauge.value}`);
    assert.equal(vm.gauge.tierId, 'tier-3');
    assert.equal(vm.gauge.bandTitle, 'Strong');
    assert.equal(vm.gauge.bandRange, '(650–749)');
    assert.deepEqual(
      vm.gauge.scaleSegments.filter((s) => s.active).map((s) => s.label),
      ['Strong']
    );
  });

  test('produces a strictly JSON-serializable view model', () => {
    const vm = buildAssessmentViewModel(readSample('partial-task.md'), compiledRubric, grader);
    assert.deepEqual(JSON.parse(JSON.stringify(vm)), vm);
  });
});

describe('buildAssessmentViewModel — sample prompts', () => {
  test('thin-request.md: Developing tier, vague-word penalty prepended, top-3 tips cap, Refine segment', () => {
    const raw = readSample('thin-request.md');
    const vm = buildAssessmentViewModel(raw, compiledRubric, grader);

    assert.equal(vm.rawText, raw);
    assert.equal(vm.trimmedText, raw.trim());
    assert.equal(vm.wordCount, 7);
    assert.equal(vm.wordCountLabel, '7 words');

    assert.equal(vm.gauge.value, 331);
    assert.equal(vm.gauge.tierId, 'tier-1');
    assert.equal(vm.gauge.bandTitle, 'Developing');
    assert.equal(vm.gauge.bandRange, '(300–499)');
    assert.equal(vm.gauge.rangeLabel, 'Range: 300 – 850');
    assert.deepEqual(
      vm.gauge.scaleSegments.map((s) => [s.label, s.tierId, s.active]),
      [
        ['Developing', 'tier-1', true],
        ['Usable', 'tier-2', false],
        ['Strong', 'tier-3', false],
        ['Disciplined', 'tier-4', false],
      ]
    );

    // Vague-word penalty must be prepended ahead of dimension deficits
    assert.deepEqual(vm.diagnostics[0], {
      kind: 'deficit',
      heading: 'Vague-word penalty (-15%)',
      detail: 'Contains: better, professional',
    });
    assert.equal(vm.diagnostics.length, 7); // 1 vague penalty + 6 applicable deficits
    assert.equal(vm.diagnostics[1].kind, 'deficit');
    assert.equal(vm.diagnostics[1].heading, 'Named outcome (0.45)');

    // Tips capped at first 3 deficits with Math.round(weight * 5.5)
    assert.deepEqual(
      vm.tips.map((t) => ({ badge: t.badge, title: t.title })),
      [
        { badge: '+88 pts', title: 'Named outcome' },
        { badge: '+99 pts', title: 'Observable finish line' },
        { badge: '+77 pts', title: 'Boundaries' },
      ]
    );

    // Segment classified as Refine via Replace
    assert.equal(vm.segments.length, 1);
    assert.equal(vm.segments[0].index, 1);
    assert.equal(vm.segments[0].kind, 'gap');
    assert.equal(vm.segments[0].tagLabel, 'Refine');
    assert.equal(vm.segments[0].suggestionLabel, 'Suggestion:');
    assert.ok(vm.segments[0].suggestion.startsWith('Replace better, professional'));

    // Rubric table columns & rows
    assert.deepEqual(vm.rubricTable.columns, [
      'Characteristic',
      'Weight',
      'Fulfillment',
      'Status',
    ]);
    assert.equal(vm.rubricTable.rows.length, 8);
    assert.deepEqual(vm.rubricTable.rows[0].slice(0, 3), ['Named outcome', '16', '0.45']);
    assert.deepEqual(vm.rubricTable.rows[6].slice(0, 3), ['Stop conditions', '8', 'n/a']);
    assert.deepEqual(vm.rubricTable.rows[7].slice(0, 3), ['Step checks', '6', 'n/a']);
  });

  test('partial-task.md: Usable tier, deficits before credits, 2 tips, all Preserve segments', () => {
    const raw = readSample('partial-task.md');
    const vm = buildAssessmentViewModel(raw, compiledRubric, grader);

    assert.equal(vm.wordCount, 31);
    assert.equal(vm.wordCountLabel, '31 words');
    assert.equal(vm.gauge.value, 567);
    assert.equal(vm.gauge.tierId, 'tier-2');
    assert.equal(vm.gauge.bandTitle, 'Usable');
    assert.equal(vm.gauge.bandRange, '(500–649)');
    assert.deepEqual(
      vm.gauge.scaleSegments.filter((s) => s.active).map((s) => s.label),
      ['Usable']
    );

    // No vague-word penalty; 2 deficits followed by 4 credits
    assert.equal(vm.diagnostics.length, 6);
    assert.deepEqual(
      vm.diagnostics.map((d) => [d.kind, d.heading]),
      [
        ['deficit', 'Observable finish line (0.00)'],
        ['deficit', 'Reported check (0.00)'],
        ['credit', 'Named outcome'],
        ['credit', 'Boundaries'],
        ['credit', 'Output shape'],
        ['credit', 'Named inputs'],
      ]
    );

    // Only 2 deficits -> 2 tips
    assert.deepEqual(
      vm.tips.map((t) => ({ badge: t.badge, title: t.title })),
      [
        { badge: '+99 pts', title: 'Observable finish line' },
        { badge: '+77 pts', title: 'Reported check' },
      ]
    );

    // All 3 segments preserved
    assert.equal(vm.segments.length, 3);
    assert.deepEqual(
      vm.segments.map((s) => [s.index, s.kind, s.tagLabel]),
      [
        [1, 'keep', 'Preserve'],
        [2, 'keep', 'Preserve'],
        [3, 'keep', 'Preserve'],
      ]
    );
  });

  test('disciplined-task.md: Disciplined tier, zero deficits, Top Tier fallback tip', () => {
    const raw = readSample('disciplined-task.md');
    const vm = buildAssessmentViewModel(raw, compiledRubric, grader);

    assert.equal(vm.wordCount, 87);
    assert.equal(vm.wordCountLabel, '87 words');
    assert.equal(vm.gauge.value, 816);
    assert.equal(vm.gauge.tierId, 'tier-4');
    assert.equal(vm.gauge.bandTitle, 'Disciplined');
    assert.equal(vm.gauge.bandRange, '(750–819)');
    assert.deepEqual(
      vm.gauge.scaleSegments.filter((s) => s.active).map((s) => s.label),
      ['Disciplined']
    );

    // All applicable diagnostics are credits
    assert.equal(vm.diagnostics.length, 6);
    assert.ok(vm.diagnostics.every((d) => d.kind === 'credit'));

    // Single Top Tier fallback tip
    assert.deepEqual(vm.tips, [
      {
        badge: '✓ Top Tier',
        title: 'All critical characteristics satisfied',
        detail: 'Prompt is hard to misread. Ready to execute.',
      },
    ]);

    // All 5 segments preserved
    assert.equal(vm.segments.length, 5);
    assert.ok(vm.segments.every((s) => s.kind === 'keep' && s.tagLabel === 'Preserve'));

    // Rubric table shows formatted decimals for applicable dimensions and n/a for non-applicable
    assert.deepEqual(
      vm.rubricTable.rows.map((r) => [r[0], r[1], r[2]]),
      [
        ['Named outcome', '16', '0.85'],
        ['Observable finish line', '18', '1.00'],
        ['Boundaries', '14', '1.00'],
        ['Output shape', '14', '0.90'],
        ['Named inputs', '10', '0.85'],
        ['Reported check', '14', '1.00'],
        ['Stop conditions', '8', 'n/a'],
        ['Step checks', '6', 'n/a'],
      ]
    );
  });

  test('multi-part-unchecked.md: vague penalty, Step checks applicable, mixed Preserve/Refine segments', () => {
    const raw = readSample('multi-part-unchecked.md');
    const vm = buildAssessmentViewModel(raw, compiledRubric, grader);

    assert.equal(vm.wordCount, 30);
    assert.equal(vm.wordCountLabel, '30 words');
    assert.equal(vm.gauge.value, 337);
    assert.equal(vm.gauge.tierId, 'tier-1');
    assert.equal(vm.gauge.bandTitle, 'Developing');
    assert.equal(vm.gauge.bandRange, '(300–499)');

    // 1 vague penalty + 7 applicable deficits (including Step checks)
    assert.equal(vm.diagnostics.length, 8);
    assert.deepEqual(vm.diagnostics[0], {
      kind: 'deficit',
      heading: 'Vague-word penalty (-15%)',
      detail: 'Contains: nice',
    });
    assert.equal(vm.diagnostics[7].heading, 'Step checks (0.00)');

    // Still capped at 3 tips
    assert.equal(vm.tips.length, 3);

    // Step checks row is scored (0.00), Stop conditions remains n/a
    assert.deepEqual(vm.rubricTable.rows[6].slice(0, 3), ['Stop conditions', '8', 'n/a']);
    assert.deepEqual(vm.rubricTable.rows[7].slice(0, 3), ['Step checks', '6', '0.00']);

    // Mixed Preserve (context) + Refine (Add + Replace)
    assert.deepEqual(
      vm.segments.map((s) => [s.index, s.kind, s.tagLabel]),
      [
        [1, 'keep', 'Preserve'],
        [2, 'gap', 'Refine'],
        [3, 'gap', 'Refine'],
      ]
    );
    assert.ok(vm.segments[1].suggestion.startsWith('Add'));
    assert.ok(vm.segments[2].suggestion.startsWith('Replace nice'));
  });
});

describe('Module boundary invariants', () => {
  test('assessment-model.js has zero DOM, chrome.*, ui-kit, or bridge references', () => {
    const source = fs.readFileSync(
      path.join(REPO_ROOT, 'extension', 'model', 'assessment-model.js'),
      'utf-8'
    );
    assert.doesNotMatch(source, /\bdocument\b/);
    assert.doesNotMatch(source, /\bwindow\b/);
    assert.doesNotMatch(source, /\bchrome\./);
    assert.doesNotMatch(source, /lib\/ui-kit/);
    assert.doesNotMatch(source, /lib\/bridge/);
  });
});
