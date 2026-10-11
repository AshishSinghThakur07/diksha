// server/src/models/Counter.js
// Atomic per-institute sequences (today: the admission-number sequence, one per institute per year).
//
// A number is issued with ONE atomic `findOneAndUpdate({ $inc }, { upsert })`, so two concurrent admissions can never receive the same value
// and no "read the maximum, add one" race exists. A failed admission after the increment leaves a gap: numbers are unique, not gap-free.
// A counter holds no personal data.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const counterSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute ID is required'], immutable: true },
    key: { type: String, required: [true, 'Counter key is required'], trim: true, maxlength: 60, immutable: true },
    seq: { type: Number, default: 0, min: 0 },
  },
  { timestamps: false, collection: 'counters' }
);

counterSchema.index({ instituteId: 1, key: 1 }, { unique: true, name: 'idx_counter_institute_key_unique' });
counterSchema.plugin(tenantScope);

/**
 * The next value of the sequence `key` for an institute (1, 2, 3 …).
 * Two simultaneous FIRST calls both try to insert the counter; the unique index lets one win and the other retries as an ordinary increment.
 * @param {string|object} instituteId
 * @param {string} key
 * @returns {Promise<number>}
 */
counterSchema.statics.next = async function next(instituteId, key) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const doc = await this.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true })
        .byTenant(instituteId)
        .lean();
      return doc.seq;
    } catch (err) {
      if (!(err && err.code === 11000) || attempt === 2) throw err;
    }
  }
  /* istanbul ignore next */
  throw new Error('Counter did not advance.');
};

const Counter = mongoose.model('Counter', counterSchema);

module.exports = Counter;
