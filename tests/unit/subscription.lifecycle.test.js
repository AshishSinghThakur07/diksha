// Module 07 / Sprint 04 — the subscription transition table, time arithmetic, and the computed effective state.
// Pure logic: no database, no real clock.

const { test, describe, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { TRANSITIONS, canTransition, isTerminal, isKnownStatus, isEffectiveStatus } = src('subscription/lifecycle');
const { SUBSCRIPTION_STATUS: S, EFFECTIVE_STATUSES } = src('subscription/constants');
const { addDays, addMonths, addInterval, getGraceDays, DEFAULT_GRACE_DAYS } = src('subscription/time');
const { computeState } = src('subscription/state');
const clock = src('subscription/clock');

const at = (iso) => new Date(iso);
const ALL = Object.values(S);

describe('transition table', () => {
  const allowed = {
    [S.TRIALING]: [S.ACTIVE, S.EXPIRED, S.CANCELLED],
    [S.ACTIVE]: [S.PAST_DUE, S.PAUSED, S.CANCELLED, S.EXPIRED],
    [S.PAST_DUE]: [S.ACTIVE, S.CANCELLED, S.EXPIRED],
    [S.PAUSED]: [S.ACTIVE, S.CANCELLED],
    [S.CANCELLED]: [],
    [S.EXPIRED]: [],
  };

  test('every (from, to) pair is allowed exactly when documented', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        assert.equal(canTransition(from, to), allowed[from].includes(to), `${from} → ${to}`);
      }
    }
  });

  test('cancelled and expired are terminal; nothing leaves them', () => {
    for (const t of [S.CANCELLED, S.EXPIRED]) {
      assert.equal(isTerminal(t), true);
      for (const to of ALL) assert.equal(canTransition(t, to), false, `${t} → ${to}`);
    }
    for (const t of [S.TRIALING, S.ACTIVE, S.PAST_DUE, S.PAUSED]) assert.equal(isTerminal(t), false, t);
  });

  test('a status never "transitions" to itself', () => {
    for (const s of ALL) assert.equal(canTransition(s, s), false, s);
  });

  test('unknown or hostile statuses are denied', () => {
    for (const bad of ['ACTIVE', 'Active', 'deleted', '', 'constructor', '__proto__', 'toString', null, undefined, 5, {}]) {
      assert.equal(isKnownStatus(bad), false, String(bad));
      assert.equal(canTransition(bad, S.ACTIVE), false, String(bad));
      assert.equal(canTransition(S.TRIALING, bad), false, String(bad));
    }
  });

  test('the table is frozen', () => {
    assert.throws(() => { 'use strict'; TRANSITIONS[S.EXPIRED] = [S.ACTIVE]; }, TypeError);
    assert.throws(() => { 'use strict'; TRANSITIONS[S.ACTIVE].push(S.TRIALING); }, TypeError);
  });

  test('"effective" statuses are exactly the non-terminal ones', () => {
    assert.deepEqual([...EFFECTIVE_STATUSES].sort(), ALL.filter((s) => !isTerminal(s)).sort());
    for (const s of ALL) assert.equal(isEffectiveStatus(s), EFFECTIVE_STATUSES.includes(s), s);
  });
});

describe('time arithmetic (UTC calendar)', () => {
  test('addDays', () => {
    assert.equal(addDays(at('2026-01-31T00:00:00Z'), 14).toISOString(), '2026-02-14T00:00:00.000Z');
    assert.equal(addDays(at('2026-03-01T10:30:00Z'), 0).toISOString(), '2026-03-01T10:30:00.000Z');
  });

  test('months clamp to the end of the month', () => {
    assert.equal(addMonths(at('2026-01-31T12:00:00Z'), 1).toISOString(), '2026-02-28T12:00:00.000Z');
    assert.equal(addMonths(at('2028-01-31T12:00:00Z'), 1).toISOString(), '2028-02-29T12:00:00.000Z'); // leap year
    assert.equal(addMonths(at('2026-03-31T00:00:00Z'), 1).toISOString(), '2026-04-30T00:00:00.000Z');
    assert.equal(addMonths(at('2026-12-15T00:00:00Z'), 1).toISOString(), '2027-01-15T00:00:00.000Z');
    assert.equal(addMonths(at('2026-11-30T00:00:00Z'), 3).toISOString(), '2027-02-28T00:00:00.000Z');
  });

  test('billing intervals', () => {
    assert.equal(addInterval(at('2026-01-15T00:00:00Z'), 'monthly').toISOString(), '2026-02-15T00:00:00.000Z');
    assert.equal(addInterval(at('2026-01-15T00:00:00Z'), 'yearly').toISOString(), '2027-01-15T00:00:00.000Z');
    assert.equal(addInterval(at('2028-02-29T00:00:00Z'), 'yearly').toISOString(), '2029-02-28T00:00:00.000Z'); // Feb 29 → Feb 28
    assert.throws(() => addInterval(new Date(), 'weekly'), RangeError);
  });

  test('inputs are not mutated', () => {
    const d = at('2026-01-31T00:00:00Z');
    addMonths(d, 1);
    addDays(d, 5);
    assert.equal(d.toISOString(), '2026-01-31T00:00:00.000Z');
  });

  test('grace days: env override within 0–90, otherwise the default', () => {
    const original = process.env.SUBSCRIPTION_GRACE_DAYS;
    try {
      delete process.env.SUBSCRIPTION_GRACE_DAYS;
      assert.equal(getGraceDays(), DEFAULT_GRACE_DAYS);
      for (const [value, expected] of [['0', 0], ['3', 3], ['90', 90], ['91', DEFAULT_GRACE_DAYS], ['-1', DEFAULT_GRACE_DAYS], ['2.5', DEFAULT_GRACE_DAYS], ['abc', DEFAULT_GRACE_DAYS], ['', DEFAULT_GRACE_DAYS]]) {
        process.env.SUBSCRIPTION_GRACE_DAYS = value;
        assert.equal(getGraceDays(), expected, value);
      }
    } finally {
      if (original === undefined) delete process.env.SUBSCRIPTION_GRACE_DAYS;
      else process.env.SUBSCRIPTION_GRACE_DAYS = original;
    }
  });
});

describe('server clock', () => {
  afterEach(() => clock.resetClock());

  test('can be frozen and reset; callers cannot mutate it through the returned Date', () => {
    clock.setClock(() => at('2030-05-05T05:05:05Z'));
    const t = clock.now();
    assert.equal(t.toISOString(), '2030-05-05T05:05:05.000Z');
    t.setUTCFullYear(1999);
    assert.equal(clock.now().toISOString(), '2030-05-05T05:05:05.000Z');
    clock.resetClock();
    assert.ok(Math.abs(clock.now().getTime() - Date.now()) < 2000);
  });

  test('setClock requires a function', () => {
    assert.throws(() => clock.setClock('2030-01-01'), TypeError);
  });
});

describe('computeState — effective status from record + server clock', () => {
  const grace = { graceDays: 7 };
  const base = { instituteId: 'i', planId: 'p', startedAt: at('2026-01-01T00:00:00Z') };

  const trial = (extra = {}) => ({ ...base, status: S.TRIALING, trialStart: at('2026-01-01T00:00:00Z'), trialEnd: at('2026-01-15T00:00:00Z'), ...extra });
  const active = (extra = {}) => ({ ...base, status: S.ACTIVE, currentPeriodStart: at('2026-01-01T00:00:00Z'), currentPeriodEnd: at('2026-02-01T00:00:00Z'), ...extra });

  test('no subscription → not entitled, SUBSCRIPTION_REQUIRED', () => {
    const s = computeState(null, at('2026-01-02T00:00:00Z'), grace);
    assert.equal(s.hasSubscription, false);
    assert.equal(s.isEntitled, false);
    assert.equal(s.denial.code, 'SUBSCRIPTION_REQUIRED');
  });

  describe('trial', () => {
    test('inside the window: trialing, entitled, days left (rounded up)', () => {
      const s = computeState(trial(), at('2026-01-02T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.TRIALING);
      assert.equal(s.isTrialActive, true);
      assert.equal(s.isEntitled, true);
      assert.equal(s.trialDaysLeft, 13);
      assert.equal(s.lapse, null);
      assert.equal(computeState(trial(), at('2026-01-14T12:00:00Z'), grace).trialDaysLeft, 1);
    });

    test('the end instant itself is already expired (end is exclusive)', () => {
      assert.equal(computeState(trial(), at('2026-01-14T23:59:59.999Z'), grace).effectiveStatus, S.TRIALING);
      const s = computeState(trial(), at('2026-01-15T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.EXPIRED);
      assert.equal(s.isEntitled, false);
      assert.equal(s.isTrialActive, false);
      assert.equal(s.trialDaysLeft, null);
      assert.deepEqual(s.lapse, { to: S.EXPIRED, reason: 'trial_ended', at: at('2026-01-15T00:00:00Z') });
      assert.equal(s.denial.code, 'TRIAL_EXPIRED');
    });

    test('long after the end it stays expired (no revival by the clock)', () => {
      assert.equal(computeState(trial(), at('2030-01-01T00:00:00Z'), grace).effectiveStatus, S.EXPIRED);
    });

    test('a stored expired trial reports TRIAL_EXPIRED; a stored expired paid subscription reports SUBSCRIPTION_INACTIVE', () => {
      const t = computeState({ ...trial(), status: S.EXPIRED, endedAt: at('2026-01-15T00:00:00Z') }, at('2026-02-01T00:00:00Z'), grace);
      assert.equal(t.denial.code, 'TRIAL_EXPIRED');
      const paid = computeState({ ...active(), status: S.EXPIRED, endedAt: at('2026-02-10T00:00:00Z') }, at('2026-03-01T00:00:00Z'), grace);
      assert.equal(paid.denial.code, 'SUBSCRIPTION_INACTIVE');
    });
  });

  describe('active, period and grace', () => {
    test('inside the period: active and entitled', () => {
      const s = computeState(active(), at('2026-01-20T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.ACTIVE);
      assert.equal(s.isEntitled, true);
      assert.deepEqual(s.periodEndsAt, at('2026-02-01T00:00:00Z'));
      assert.equal(s.lapse, null);
    });

    test('open-ended (free) subscriptions never lapse', () => {
      const s = computeState(active({ currentPeriodEnd: null }), at('2099-01-01T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.ACTIVE);
      assert.equal(s.isEntitled, true);
    });

    test('period ended without renewal → past_due, still entitled during the grace window', () => {
      const s = computeState(active(), at('2026-02-01T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.PAST_DUE);
      assert.equal(s.isEntitled, true);
      assert.deepEqual(s.graceEndsAt, at('2026-02-08T00:00:00Z'));
      assert.deepEqual(s.lapse, { to: S.PAST_DUE, reason: 'period_ended', at: at('2026-02-01T00:00:00Z') });
      assert.equal(computeState(active(), at('2026-02-07T23:59:59Z'), grace).effectiveStatus, S.PAST_DUE);
    });

    test('grace over → expired, not entitled', () => {
      const s = computeState(active(), at('2026-02-08T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.EXPIRED);
      assert.equal(s.isEntitled, false);
      assert.equal(s.lapse.reason, 'grace_ended');
      assert.equal(s.denial.code, 'SUBSCRIPTION_INACTIVE');
    });

    test('grace of 0 days: the period end is a hard cut-off', () => {
      assert.equal(computeState(active(), at('2026-02-01T00:00:00Z'), { graceDays: 0 }).effectiveStatus, S.EXPIRED);
    });

    test('a longer configured grace is honoured', () => {
      assert.equal(computeState(active(), at('2026-02-20T00:00:00Z'), { graceDays: 30 }).effectiveStatus, S.PAST_DUE);
      assert.equal(computeState(active(), at('2026-03-04T00:00:00Z'), { graceDays: 30 }).effectiveStatus, S.EXPIRED);
    });
  });

  describe('cancellation at period end', () => {
    const cancelling = (extra = {}) => active({ cancelAtPeriodEnd: true, cancelledAt: at('2026-01-10T00:00:00Z'), ...extra });

    test('access continues until the period ends and is flagged', () => {
      const s = computeState(cancelling(), at('2026-01-31T23:59:59Z'), grace);
      assert.equal(s.effectiveStatus, S.ACTIVE);
      assert.equal(s.isEntitled, true);
      assert.equal(s.cancelsAtPeriodEnd, true);
    });

    test('at the period end it becomes cancelled — no grace', () => {
      const s = computeState(cancelling(), at('2026-02-01T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.CANCELLED);
      assert.equal(s.isEntitled, false);
      assert.deepEqual(s.lapse, { to: S.CANCELLED, reason: 'cancelled_at_period_end', at: at('2026-02-01T00:00:00Z') });
      assert.equal(s.cancelsAtPeriodEnd, false);
    });

    test('a past_due subscription with a scheduled cancellation is cancelled at the period end', () => {
      const s = computeState(cancelling({ status: S.PAST_DUE, pastDueSince: at('2026-01-25T00:00:00Z') }), at('2026-02-01T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.CANCELLED);
    });
  });

  describe('past_due set by the platform', () => {
    const pastDue = (extra = {}) => active({ status: S.PAST_DUE, pastDueSince: at('2026-01-10T00:00:00Z'), ...extra });

    test('grace counts from when it became past_due', () => {
      assert.equal(computeState(pastDue(), at('2026-01-16T00:00:00Z'), grace).effectiveStatus, S.PAST_DUE);
      assert.deepEqual(computeState(pastDue(), at('2026-01-16T00:00:00Z'), grace).graceEndsAt, at('2026-01-17T00:00:00Z'));
      const s = computeState(pastDue(), at('2026-01-17T00:00:00Z'), grace);
      assert.equal(s.effectiveStatus, S.EXPIRED);
      assert.equal(s.lapse.reason, 'grace_ended');
    });

    test('without a recorded start the period end is used', () => {
      assert.equal(computeState(pastDue({ pastDueSince: null }), at('2026-02-09T00:00:00Z'), grace).effectiveStatus, S.EXPIRED);
      assert.equal(computeState(pastDue({ pastDueSince: null }), at('2026-02-05T00:00:00Z'), grace).effectiveStatus, S.PAST_DUE);
    });
  });

  describe('paused and terminal states', () => {
    test('paused: no access, and time alone never ends a pause', () => {
      const paused = active({ status: S.PAUSED, pausedAt: at('2026-01-05T00:00:00Z') });
      for (const when of ['2026-01-06T00:00:00Z', '2030-01-01T00:00:00Z']) {
        const s = computeState(paused, at(when), grace);
        assert.equal(s.effectiveStatus, S.PAUSED);
        assert.equal(s.isEntitled, false);
        assert.equal(s.denial.code, 'SUBSCRIPTION_PAUSED');
        assert.equal(s.lapse, null);
      }
    });

    test('cancelled and expired are never entitled', () => {
      for (const status of [S.CANCELLED, S.EXPIRED]) {
        const s = computeState(active({ status, endedAt: at('2026-01-20T00:00:00Z') }), at('2026-01-21T00:00:00Z'), grace);
        assert.equal(s.effectiveStatus, status);
        assert.equal(s.isEntitled, false);
        assert.equal(s.lapse, null);
      }
    });
  });

  test('computeState does not mutate its input', () => {
    const sub = Object.freeze(active());
    assert.doesNotThrow(() => computeState(sub, at('2027-01-01T00:00:00Z'), grace));
    assert.equal(sub.status, S.ACTIVE);
  });
});
