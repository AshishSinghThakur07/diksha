// server/src/services/mcq/mcqRandomization.service.js
// Deterministic seeded randomization & key-stripped delivery pipeline for MCQ delivery (Module 27).

const crypto = require('crypto');
const { sanitizeMcqDeliveryQuestion } = require('./mcqContracts');

const hashSeedToInt = (seedStr) => {
  const digest = crypto.createHash('sha256').update(String(seedStr || 'diksha-default-seed')).digest();
  return digest.readUInt32BE(0);
};

const createSeededRng = (seedStr) => {
  let a = hashSeedToInt(seedStr);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffleArrayDeterministic = (items = [], seedStr) => {
  const copy = [...items];
  const rand = createSeededRng(seedStr);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/**
 * Produce deterministic student-safe MCQ delivery payloads and per-question option alias maps.
 */
const buildRandomizedDeliverySet = ({
  snapshots = [],
  seed = 'preview-seed',
  shuffleQuestions = false,
  shuffleOptions = false,
  forceShuffleTrueFalse = false,
  maskOptionIds = false,
} = {}) => {
  const orderedSnapshots = shuffleQuestions
    ? shuffleArrayDeterministic(snapshots, `${seed}:questions`)
    : [...snapshots];

  const optionAliasByQuestionId = {};

  const questions = orderedSnapshots.map((snap, qIdx) => {
    const baseDelivery = sanitizeMcqDeliveryQuestion(snap);
    const shouldShuffleOpts =
      snap.questionType === 'true_false'
        ? Boolean(forceShuffleTrueFalse && (shuffleOptions || snap.shuffleOptionsDefault))
        : Boolean(shuffleOptions || snap.shuffleOptionsDefault);

    const arrangedOptions = shouldShuffleOpts
      ? shuffleArrayDeterministic(baseDelivery.options, `${seed}:q:${snap.questionId}`)
      : [...baseDelivery.options];

    const aliasMap = new Map();
    const mappedOptions = arrangedOptions.map((opt, idx) => {
      const shortHash = crypto
        .createHash('sha256')
        .update(`${seed}:alias:${snap.questionId}:${opt.optionId}`)
        .digest('hex')
        .slice(0, 8);
      const exposedId = maskOptionIds ? `opt_d_${shortHash}` : opt.optionId;
      aliasMap.set(exposedId, opt.optionId);
      return {
        optionId: exposedId,
        text: opt.text,
        attachmentFileId: opt.attachmentFileId || null,
        displayIndex: idx,
        displayLabel: String.fromCharCode(65 + idx),
      };
    });

    optionAliasByQuestionId[snap.questionId] = aliasMap;

    return {
      ...baseDelivery,
      displayNumber: qIdx + 1,
      options: mappedOptions,
    };
  });

  return {
    seed: String(seed),
    questions,
    optionAliasByQuestionId,
  };
};

module.exports = {
  hashSeedToInt,
  createSeededRng,
  shuffleArrayDeterministic,
  buildRandomizedDeliverySet,
};
