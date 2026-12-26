/**
 * PromptScore Assessment View Model (Pure Layer)
 *
 * Transforms raw prompt text and deterministic grader outputs into a
 * JSON-serializable view model ready for any rendering surface.
 *
 * Boundary invariants:
 * - Native ES Module with JSDoc type annotations.
 * - Zero DOM access, zero extension host API calls, zero UI-kit or bridge imports.
 * - Preserves exact v0.1.0 scoring and presentation semantics.
 *
 * @module extension/model/assessment-model
 */

/**
 * @typedef {'tier-1' | 'tier-2' | 'tier-3' | 'tier-4'} TierId
 */

/**
 * @typedef {Object} ScoreTierDescriptor
 * @property {string} id
 * @property {TierId} tierId
 * @property {string} label
 * @property {number} min
 * @property {number} max
 * @property {string} title
 */

/**
 * @typedef {Object} ScaleSegmentViewModel
 * @property {string} id
 * @property {string} label
 * @property {string} title
 * @property {TierId} tierId
 * @property {boolean} active
 */

/**
 * @typedef {Object} GaugeViewModel
 * @property {number} value
 * @property {number} min
 * @property {number} max
 * @property {string} rangeLabel
 * @property {TierId} tierId
 * @property {string} bandTitle
 * @property {string} bandRange
 * @property {string} summary
 * @property {ScaleSegmentViewModel[]} scaleSegments
 */

/**
 * @typedef {Object} DiagnosticViewModel
 * @property {'deficit' | 'credit'} kind
 * @property {string} heading
 * @property {string} detail
 */

/**
 * @typedef {Object} TipViewModel
 * @property {string} badge
 * @property {string} title
 * @property {string} detail
 */

/**
 * @typedef {Object} RubricTableViewModel
 * @property {string[]} columns
 * @property {string[][]} rows
 */

/**
 * @typedef {Object} RawAnnotatedSegment
 * @property {number} index
 * @property {string} text
 * @property {string} suggestion
 */

/**
 * @typedef {Object} SegmentViewModel
 * @property {number} index
 * @property {'keep' | 'gap'} kind
 * @property {'Preserve' | 'Refine'} tagLabel
 * @property {string} text
 * @property {string} suggestionLabel
 * @property {string} suggestion
 */

/**
 * @typedef {Object} DimensionGrade
 * @property {string} id
 * @property {string} title
 * @property {number} weight
 * @property {boolean} critical
 * @property {number} order
 * @property {string} mode
 * @property {boolean} applicable
 * @property {number} fulfillment
 * @property {string[]} evidence
 * @property {string} note
 * @property {string} explanation
 * @property {string} tip
 */

/**
 * @typedef {Object} GradeResult
 * @property {number} score
 * @property {number} quality
 * @property {number} weighted_fulfillment
 * @property {number} length_factor
 * @property {number} vague_factor
 * @property {number} word_count
 * @property {string[]} vague_terms
 * @property {DimensionGrade[]} dimensions
 * @property {string} band_title
 * @property {string} band_summary
 * @property {number} band_min
 * @property {number} band_max
 * @property {string} focus
 */

/**
 * @typedef {Object} CompiledRubric
 * @property {number} score_min
 * @property {number} score_max
 * @property {{ insert_below: number }} adjustments
 * @property {RegExp} [concrete]
 */

/**
 * @typedef {Object} GraderEngine
 * @property {(raw: Object) => CompiledRubric} [compileRubric]
 * @property {(text: string, rubric: CompiledRubric) => GradeResult} gradePrompt
 * @property {(text: string, grade: GradeResult, rubric: CompiledRubric) => string} improvedPrompt
 * @property {(text: string, grade: GradeResult, rubric: CompiledRubric) => RawAnnotatedSegment[]} annotateSegments
 */

/**
 * @typedef {Object} AssessmentViewModel
 * @property {string} rawText
 * @property {string} trimmedText
 * @property {number} wordCount
 * @property {string} wordCountLabel
 * @property {GradeResult} grade
 * @property {string} goldenText
 * @property {GaugeViewModel} gauge
 * @property {DiagnosticViewModel[]} diagnostics
 * @property {TipViewModel[]} tips
 * @property {RubricTableViewModel} rubricTable
 * @property {SegmentViewModel[]} segments
 */

/**
 * Ordered descriptor array mapping PromptScore credit bands to generic UI tiers.
 *
 * @type {readonly ScoreTierDescriptor[]}
 */
export const SCORE_TIERS = Object.freeze([
  Object.freeze({
    id: 'developing',
    tierId: 'tier-1',
    label: 'Developing',
    min: 300,
    max: 499,
    title: 'Developing: 300–499',
  }),
  Object.freeze({
    id: 'usable',
    tierId: 'tier-2',
    label: 'Usable',
    min: 500,
    max: 649,
    title: 'Usable: 500–649',
  }),
  Object.freeze({
    id: 'strong',
    tierId: 'tier-3',
    label: 'Strong',
    min: 650,
    max: 749,
    title: 'Strong: 650–749',
  }),
  Object.freeze({
    id: 'disciplined',
    tierId: 'tier-4',
    label: 'Disciplined',
    min: 750,
    max: 850,
    title: 'Disciplined: 750–850',
  }),
]);

const RUBRIC_TABLE_COLUMNS = Object.freeze([
  'Characteristic',
  'Weight',
  'Fulfillment',
  'Status',
]);

const TOP_TIER_FALLBACK_TIP = Object.freeze({
  badge: '✓ Top Tier',
  title: 'All critical characteristics satisfied',
  detail: 'Prompt is hard to misread. Ready to execute.',
});

const MAX_TIPS = 3;
const POINT_ESTIMATE_MULTIPLIER = 5.5;

/**
 * Map a numeric credit score to its generic UI tier identifier.
 *
 * @param {number} score
 * @returns {TierId}
 */
export function classifyBandTier(score) {
  if (score >= 750) return 'tier-4';
  if (score >= 650) return 'tier-3';
  if (score >= 500) return 'tier-2';
  return 'tier-1';
}

/**
 * Classify a single grader-annotated prompt segment for presentation.
 *
 * @param {RawAnnotatedSegment} segment
 * @returns {SegmentViewModel}
 */
export function classifySegment(segment) {
  const suggestion = typeof segment.suggestion === 'string' ? segment.suggestion : '';
  const isRefine =
    suggestion.startsWith('Replace') ||
    suggestion.startsWith('Add') ||
    suggestion.startsWith('Make');

  return {
    index: segment.index,
    kind: isRefine ? 'gap' : 'keep',
    tagLabel: isRefine ? 'Refine' : 'Preserve',
    text: segment.text,
    suggestionLabel: 'Suggestion:',
    suggestion,
  };
}

/**
 * Format a numeric word count with singular/plural English label.
 *
 * @param {number} count
 * @returns {string}
 */
export function formatWordCount(count) {
  return `${count} word${count === 1 ? '' : 's'}`;
}

/**
 * Build a complete, JSON-serializable PromptScore assessment view model.
 *
 * @param {string} rawText
 * @param {CompiledRubric} compiledRubric
 * @param {GraderEngine} grader
 * @returns {AssessmentViewModel}
 */
export function buildAssessmentViewModel(rawText, compiledRubric, grader) {
  const normalizedRaw = typeof rawText === 'string' ? rawText : '';
  const trimmedText = normalizedRaw.trim();
  const rubric =
    compiledRubric && compiledRubric.concrete
      ? compiledRubric
      : typeof grader.compileRubric === 'function'
        ? grader.compileRubric(compiledRubric)
        : compiledRubric;

  const grade = grader.gradePrompt(trimmedText, rubric);
  const goldenText = grader.improvedPrompt(trimmedText, grade, rubric);
  const rawSegments = grader.annotateSegments(trimmedText, grade, rubric);

  const tierId = classifyBandTier(grade.score);
  const scaleSegments = SCORE_TIERS.map((tier) => ({
    id: tier.id,
    label: tier.label,
    title: tier.title,
    tierId: tier.tierId,
    active: tier.label === grade.band_title,
  }));

  /** @type {GaugeViewModel} */
  const gauge = {
    value: grade.score,
    min: rubric.score_min,
    max: rubric.score_max,
    rangeLabel: `Range: ${rubric.score_min} – ${rubric.score_max}`,
    tierId,
    bandTitle: grade.band_title,
    bandRange: `(${grade.band_min}–${grade.band_max})`,
    summary: grade.band_summary,
    scaleSegments,
  };

  const insertBelow = rubric.adjustments.insert_below;
  const deficits = grade.dimensions.filter(
    (d) => d.applicable && d.fulfillment < insertBelow
  );
  const credits = grade.dimensions.filter(
    (d) => d.applicable && d.fulfillment >= insertBelow
  );

  /** @type {DiagnosticViewModel[]} */
  const diagnostics = [];
  for (const d of deficits) {
    diagnostics.push({
      kind: 'deficit',
      heading: `${d.title} (${d.fulfillment.toFixed(2)})`,
      detail: d.note,
    });
  }
  for (const d of credits) {
    diagnostics.push({
      kind: 'credit',
      heading: d.title,
      detail: d.note,
    });
  }
  if (grade.vague_factor < 1.0) {
    diagnostics.unshift({
      kind: 'deficit',
      heading: 'Vague-word penalty (-15%)',
      detail: `Contains: ${grade.vague_terms.join(', ')}`,
    });
  }

  /** @type {TipViewModel[]} */
  const tips =
    deficits.length > 0
      ? deficits.slice(0, MAX_TIPS).map((d) => ({
          badge: `+${Math.round(d.weight * POINT_ESTIMATE_MULTIPLIER)} pts`,
          title: d.title,
          detail: d.tip,
        }))
      : [{ ...TOP_TIER_FALLBACK_TIP }];

  /** @type {RubricTableViewModel} */
  const rubricTable = {
    columns: [...RUBRIC_TABLE_COLUMNS],
    rows: grade.dimensions.map((d) => [
      d.title,
      String(d.weight),
      d.applicable ? d.fulfillment.toFixed(2) : 'n/a',
      d.note,
    ]),
  };

  const segments = rawSegments.map(classifySegment);

  return {
    rawText: normalizedRaw,
    trimmedText,
    wordCount: grade.word_count,
    wordCountLabel: formatWordCount(grade.word_count),
    grade,
    goldenText,
    gauge,
    diagnostics,
    tips,
    rubricTable,
    segments,
  };
}
