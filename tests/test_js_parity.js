/**
 * Contract Test: Validate exact mathematical, golden-prompt, and segment-annotation
 * parity between Python implementation (src/promptscore) and JavaScript implementation
 * (extension/engine/grader.js).
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const { compileRubric, gradePrompt, improvedPrompt, annotateSegments } = require('../extension/engine/grader');
const { RUBRIC_DATA } = require('../extension/engine/rubric_data');

const REPO_ROOT = path.resolve(__dirname, '..');
const compiledRubric = compileRubric(RUBRIC_DATA);

const sampleFiles = [
  'thin-request.md',
  'partial-task.md',
  'disciplined-task.md',
  'multi-part-unchecked.md'
];

const QUALITY_EPSILON = 1e-9;
let allPassed = true;

for (const sampleFile of sampleFiles) {
  const filePath = path.join(REPO_ROOT, 'sample-prompts', sampleFile);
  const text = fs.readFileSync(filePath, 'utf-8');

  // 1. Run Python grader to get ground truth as JSON
  const pyCmd = `uv run python -c "
import json
from pathlib import Path
from promptscore.rubric import load_rubric
from promptscore.grading import grade_prompt, improved_prompt, annotate_segments
root = Path('${REPO_ROOT}')
rubric = load_rubric(root / 'prompt-templates' / 'rubric.toml')
text = (root / 'sample-prompts' / '${sampleFile}').read_text(encoding='utf-8')
grade = grade_prompt(text, rubric)
ideal = improved_prompt(text, grade, rubric)
notes = annotate_segments(text, grade, rubric)
payload = {
    'score': grade.score,
    'band_title': grade.band_title,
    'word_count': grade.word_count,
    'quality': grade.quality,
    'ideal': ideal,
    'segments': [{'index': n.index, 'text': n.text, 'suggestion': n.suggestion} for n in notes],
}
print(json.dumps(payload))
"`;

  const py = JSON.parse(execSync(pyCmd, { cwd: REPO_ROOT, encoding: 'utf-8' }).trim());

  // 2. Run JS grader
  const jsGrade = gradePrompt(text, compiledRubric);
  const jsIdeal = improvedPrompt(text, jsGrade, compiledRubric);
  const jsNotes = annotateSegments(text, jsGrade, compiledRubric);

  const scoreMatch = jsGrade.score === py.score;
  const bandMatch = jsGrade.band_title === py.band_title;
  const wordsMatch = jsGrade.word_count === py.word_count;
  const qualityDiff = Math.abs(jsGrade.quality - py.quality);
  const qualityMatch = qualityDiff < QUALITY_EPSILON;
  const idealMatch = jsIdeal === py.ideal;
  const segmentsMatch = JSON.stringify(jsNotes) === JSON.stringify(py.segments);

  console.log(`[PARITY TEST] ${sampleFile}:`);
  console.log(`  Score:    JS=${jsGrade.score} | Py=${py.score} -> ${scoreMatch ? '✓ PASS' : '✕ FAIL'}`);
  console.log(`  Band:     JS=${jsGrade.band_title} | Py=${py.band_title} -> ${bandMatch ? '✓ PASS' : '✕ FAIL'}`);
  console.log(`  Words:    JS=${jsGrade.word_count} | Py=${py.word_count} -> ${wordsMatch ? '✓ PASS' : '✕ FAIL'}`);
  console.log(`  Quality:  JS=${jsGrade.quality.toFixed(12)} | Py=${py.quality.toFixed(12)} (diff=${qualityDiff.toExponential(2)}) -> ${qualityMatch ? '✓ PASS' : '✕ FAIL'}`);
  console.log(`  Ideal:    ExactMatch=${idealMatch} (JS=${jsIdeal.length} chars | Py=${py.ideal.length} chars) -> ${idealMatch ? '✓ PASS' : '✕ FAIL'}`);
  console.log(`  Segments: ExactMatch=${segmentsMatch} (${jsNotes.length} blocks) -> ${segmentsMatch ? '✓ PASS' : '✕ FAIL'}\n`);

  if (!scoreMatch || !bandMatch || !wordsMatch || !qualityMatch || !idealMatch || !segmentsMatch) {
    allPassed = false;
  }
}

if (!allPassed) {
  console.error('FAILED: Mathematical/structural parity mismatch detected!');
  process.exit(1);
} else {
  console.log('SUCCESS: All sample prompts achieved exact parity (score, band, words, quality<1e-9, ideal, segments) with Python engine!');
}
