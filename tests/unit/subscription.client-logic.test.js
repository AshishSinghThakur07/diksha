// Module 07 / Sprint 08 — client-side logic that must not drift from the server:
//   • money formatting / parsing is identical to the server's (integer minor units, no floats)
//   • the vocabularies the UI presents (statuses, events, denial codes, actions, plan lifecycle) cover exactly what the server emits
//   • what the plan editor SENDS is accepted by the server's own validators, and what is wrong is caught before sending
//   • usage / gate wording is derived only from what the server returned

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { src, serverDir } = require('../helpers/server');

const serverMoney = src('subscription/money');
const { SUBSCRIPTION_STATUS, PLAN_STATUS, PLAN_CODE_REGEX, MAX_TRIAL_DAYS, MAX_PRICE_MINOR } = src('subscription/constants');
const { EVENT_TYPES } = src('models/SubscriptionEvent');
const { PLAN_ACTIONS } = src('subscription/planLifecycle');
const { computeState } = src('subscription/state');
const { MAX_LIMIT, listCatalog } = src('subscription/catalog');
const { parseEntitlementInput } = src('subscription/entitlements');
const { createPlanSchema, updatePlanSchema } = src('validators/plan.validator');

let money;
let pres;
let form;
let describeErrorModule;

before(async () => {
  const client = (rel) => import(pathToFileURL(path.resolve(__dirname, '../../client/src', rel)).href);
  [money, pres, form, describeErrorModule] = await Promise.all([
    client('utils/money.js'),
    client('utils/subscriptionPresentation.js'),
    client('utils/planForm.js'),
    client('utils/describeError.js'),
  ]);
});

const sorted = (list) => [...list].sort();

describe('money: the client agrees with the server', () => {
  const currencies = ['INR', 'USD', 'EUR', 'JPY', 'KWD', 'GBP'];
  const amounts = [0, 1, 99, 100, 99900, 299900, 1_234_567, 500, 1500, 999_999_999];

  test('same price bound, same exponent per currency', () => {
    assert.equal(money.MAX_PRICE_MINOR, MAX_PRICE_MINOR);
    for (const c of currencies) assert.equal(money.currencyExponent(c), serverMoney.currencyExponent(c), c);
    for (const bad of ['', 'inr', 'RUPEE', 'XXX1', null, undefined, 12]) assert.equal(money.currencyExponent(bad), null, String(bad));
  });

  test('formatting is identical for every currency / amount', () => {
    for (const c of currencies) {
      for (const a of amounts) assert.equal(money.formatMoney(a, c), serverMoney.formatMoney(a, c), `${a} ${c}`);
    }
    for (const bad of [-1, 1.5, NaN, '100', null, undefined, MAX_PRICE_MINOR + 1]) assert.equal(money.formatMoney(bad, 'INR'), '', String(bad));
  });

  test('parsing typed amounts is identical, and rejects what the server rejects', () => {
    const inputs = ['0', '1', '999', '999.5', '999.50', '999.505', '0.01', '.5', '5.', '-1', '1e3', ' 12 ', '1,000', '999999999999', '1000000000000', '12.3.4', '', 'abc'];
    for (const c of ['INR', 'JPY', 'KWD']) {
      for (const text of inputs) assert.equal(money.parseMajorToMinor(text, c), serverMoney.parseMajorToMinor(text, c), `"${text}" ${c}`);
    }
    assert.equal(money.parseMajorToMinor('999.50', 'INR'), 99950);
    assert.equal(money.parseMajorToMinor('999.505', 'INR'), null); // too many decimals for paise
    assert.equal(money.parseMajorToMinor('1.5', 'JPY'), null); // yen has no minor unit
  });

  test('editing text round-trips through minor units without float error', () => {
    for (const c of ['INR', 'JPY', 'KWD']) {
      for (const a of [0, 1, 7, 10, 99, 100, 101, 12345, 99900, 1_000_001]) {
        assert.equal(money.parseMajorToMinor(money.minorToMajorText(a, c), c), a, `${a} ${c}`);
      }
    }
    assert.equal(money.minorToMajorText(99900, 'INR'), '999.00');
    assert.equal(money.minorToMajorText(5, 'INR'), '0.05');
    assert.equal(money.minorToMajorText(500, 'JPY'), '500');
    assert.equal(money.minorToMajorText(null, 'INR'), '');
  });
});

describe('vocabularies: the UI presents exactly what the server emits', () => {
  test('subscription and plan statuses', () => {
    assert.deepEqual(sorted(Object.keys(pres.STATUS_META)), sorted(Object.values(SUBSCRIPTION_STATUS)));
    assert.deepEqual(sorted(Object.keys(pres.PLAN_STATUS_META)), sorted(Object.values(PLAN_STATUS)));
  });

  test('history events', () => {
    assert.deepEqual(sorted(Object.keys(pres.EVENT_LABELS)), sorted(EVENT_TYPES));
    for (const type of EVENT_TYPES) assert.ok(pres.eventLabel(type).length > 3);
    assert.equal(pres.eventLabel('SOMETHING_NEW'), 'Subscription updated'); // an unknown event never breaks the page
  });

  test('every denial the server can produce has words', () => {
    const now = new Date('2026-05-01T00:00:00Z');
    const day = 86_400_000;
    const at = (d) => new Date(now.getTime() + d * day);
    const states = [
      computeState(null, now),
      computeState({ status: 'paused', pausedAt: at(-1) }, now),
      computeState({ status: 'trialing', trialStart: at(-20), trialEnd: at(-2) }, now),
      computeState({ status: 'cancelled', endedAt: at(-1), currentPeriodStart: at(-30) }, now),
      computeState({ status: 'expired', endedAt: at(-1), currentPeriodStart: at(-30) }, now),
    ];
    const codes = new Set(states.map((s) => s.denial.code));
    assert.deepEqual(sorted(codes), ['SUBSCRIPTION_INACTIVE', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_REQUIRED', 'TRIAL_EXPIRED']);
    for (const code of codes) assert.ok(pres.DENIAL_MESSAGES[code], code);
    // …plus the two gating errors
    for (const code of ['FEATURE_UNAVAILABLE', 'PLAN_LIMIT_REACHED', 'USAGE_UNKNOWN']) assert.ok(pres.DENIAL_MESSAGES[code], code);
  });

  test('every subscription action the server routes has presentation, and nothing extra', () => {
    const routes = fs.readFileSync(path.join(serverDir, 'src', 'routes', 'subscription.routes.js'), 'utf8');
    const actions = [...routes.matchAll(/router\.post\('\/([a-z-]+)'/g)].map((m) => m[1]);
    assert.ok(actions.length >= 10, `found ${actions.join(',')}`);
    assert.deepEqual(sorted(Object.keys(pres.ACTION_META)), sorted(actions));
  });

  test('plan lifecycle mirrors the server table', () => {
    assert.deepEqual(sorted(Object.keys(form.PLAN_LIFECYCLE)), sorted(Object.keys(PLAN_ACTIONS)));
    for (const [action, rule] of Object.entries(PLAN_ACTIONS)) {
      assert.deepEqual(sorted(form.PLAN_LIFECYCLE[action].from), sorted(rule.from), action);
    }
    assert.deepEqual(form.availablePlanActions('inactive'), ['activate', 'archive']);
    assert.deepEqual(form.availablePlanActions('active'), ['deactivate', 'archive']);
    assert.deepEqual(form.availablePlanActions('archived'), []);
  });

  test('plan editor limits equal the server limits', () => {
    assert.equal(form.PLAN_CODE_REGEX.source, PLAN_CODE_REGEX.source);
    assert.equal(form.MAX_TRIAL_DAYS, MAX_TRIAL_DAYS);
    assert.equal(form.MAX_LIMIT, MAX_LIMIT);
  });
});

describe('plan form: what is sent is what the server accepts', () => {
  const filled = (extra = {}) => ({ ...form.EMPTY_PLAN_FORM, name: 'Growth', code: 'growth', price: '1499.50', trialDays: '7', ...extra });

  test('a valid create form becomes a payload the server validator accepts', () => {
    const result = form.validatePlanForm(filled());
    assert.equal(result.isValid, true, JSON.stringify(result.errors));
    const payload = form.toCreatePlanPayload(result.normalized);
    assert.deepEqual(payload, { name: 'Growth', code: 'GROWTH', description: '', billingInterval: 'monthly', priceMinor: 149950, currency: 'INR', trialDays: 7, sortOrder: 100 });
    const parsed = createPlanSchema.safeParse(payload);
    assert.equal(parsed.success, true, JSON.stringify(parsed.error));
    assert.equal(Object.hasOwn(payload, 'status'), false);
    assert.equal(Object.hasOwn(payload, 'entitlements'), false);
  });

  test('custom pricing sends null, never 0; free sends 0', () => {
    const custom = form.validatePlanForm(filled({ customPricing: true, price: '' }));
    assert.equal(custom.normalized.priceMinor, null);
    assert.equal(createPlanSchema.safeParse(form.toCreatePlanPayload(custom.normalized)).success, true);
    const free = form.validatePlanForm(filled({ price: '0' }));
    assert.equal(free.normalized.priceMinor, 0);
  });

  test('mistakes are caught before anything is sent', () => {
    const cases = [
      [{ name: 'A' }, 'name'], [{ name: 'x'.repeat(101) }, 'name'],
      [{ code: '1ABC' }, 'code'], [{ code: 'a' }, 'code'], [{ code: 'HAS SPACE' }, 'code'], [{ code: 'X'.repeat(33) }, 'code'],
      [{ description: 'd'.repeat(501) }, 'description'],
      [{ billingInterval: 'weekly' }, 'billingInterval'],
      [{ currency: 'RUPEE' }, 'currency'], [{ currency: '' }, 'currency'],
      [{ price: '' }, 'price'], [{ price: '-5' }, 'price'], [{ price: '10.999' }, 'price'], [{ price: 'free' }, 'price'], [{ price: '1e3' }, 'price'],
      [{ currency: 'JPY', price: '10.5' }, 'price'],
      [{ trialDays: '-1' }, 'trialDays'], [{ trialDays: '366' }, 'trialDays'], [{ trialDays: '1.5' }, 'trialDays'], [{ trialDays: '' }, 'trialDays'],
      [{ sortOrder: '1001' }, 'sortOrder'], [{ sortOrder: 'x' }, 'sortOrder'],
    ];
    for (const [extra, field] of cases) {
      const result = form.validatePlanForm(filled(extra));
      assert.equal(result.isValid, false, JSON.stringify(extra));
      assert.ok(result.errors[field], `${JSON.stringify(extra)} → ${Object.keys(result.errors)}`);
    }
  });

  test('anything the client accepts, the server accepts (boundaries)', () => {
    for (const extra of [{ trialDays: '0' }, { trialDays: '365' }, { sortOrder: '0' }, { sortOrder: '1000' }, { code: 'AB' }, { code: `A${'Z'.repeat(31)}` }, { price: '0' }, { currency: 'KWD', price: '1.500' }]) {
      const result = form.validatePlanForm(filled(extra));
      assert.equal(result.isValid, true, JSON.stringify(extra));
      assert.equal(createPlanSchema.safeParse(form.toCreatePlanPayload(result.normalized)).success, true, JSON.stringify(extra));
    }
  });

  test('editing sends only what changed; locked fields and the code are never sent', () => {
    const plan = { name: 'Growth', code: 'GROWTH', description: '', billingInterval: 'monthly', currency: 'INR', priceMinor: 149950, trialDays: 7, sortOrder: 100 };
    const edit = (extra, options) => {
      const result = form.validatePlanForm({ ...form.planToFormValues(plan), ...extra }, { mode: 'edit' });
      assert.equal(result.isValid, true, JSON.stringify(result.errors));
      return form.toUpdatePlanPayload(result.normalized, plan, options);
    };
    assert.deepEqual(edit({}), {});
    assert.deepEqual(edit({ name: 'Growth Plus', trialDays: '14' }), { name: 'Growth Plus', trialDays: 14 });
    assert.deepEqual(edit({ price: '1599.00' }), { priceMinor: 159900 });
    assert.deepEqual(edit({ price: '1599.00', name: 'New' }, { locked: true }), { name: 'New' }); // a plan in use: price never sent
    assert.deepEqual(edit({ customPricing: true, price: '' }), { priceMinor: null });
    for (const payload of [edit({ name: 'Growth Plus', trialDays: '14', price: '1.00' }), edit({ currency: 'USD' })]) {
      assert.equal(updatePlanSchema.safeParse(payload).success, true, JSON.stringify(payload));
      assert.equal(Object.hasOwn(payload, 'code'), false);
    }
  });

  test('server field errors map onto form fields', () => {
    assert.deepEqual(form.mapPlanServerErrors({ priceMinor: 'Locked', name: 'Bad' }), { price: 'Locked', name: 'Bad' });
    assert.deepEqual(form.mapPlanServerErrors(undefined), {});
  });
});

describe('entitlement editor: draft ⇄ wire format', () => {
  const catalog = listCatalog();

  test('every catalog entry is editable, and an empty plan starts at none (never unlimited)', () => {
    const draft = form.entitlementsToDraft(catalog, []);
    assert.deepEqual(Object.keys(draft).sort(), catalog.map((c) => c.key).sort());
    for (const entry of catalog) {
      if (entry.type === 'boolean') assert.deepEqual(draft[entry.key], { enabled: false });
      else assert.deepEqual(draft[entry.key], { unlimited: false, limit: '0' });
    }
  });

  test('a plan round-trips unchanged', () => {
    const plan = [
      { key: 'branches.max', type: 'number', limit: 5 },
      { key: 'students.max', type: 'number', limit: null },
      { key: 'ai_assistant.enabled', type: 'boolean', enabled: true },
    ];
    const draft = form.entitlementsToDraft(catalog, plan);
    assert.deepEqual(draft['students.max'], { unlimited: true, limit: '0' });
    const { errors, payload } = form.draftToEntitlements(catalog, draft);
    assert.deepEqual(errors, {});
    assert.equal(payload['branches.max'], 5);
    assert.equal(payload['students.max'], null);
    assert.equal(payload['ai_assistant.enabled'], true);
    assert.equal(payload['online_classes.enabled'], false);
    assert.equal(payload['tutors.max'], 0);
    assert.equal(form.isDraftDirty(draft, form.entitlementsToDraft(catalog, plan)), false);
  });

  test('the payload is accepted by the server parser, including the edges', () => {
    const draft = form.entitlementsToDraft(catalog, []);
    draft['branches.max'] = { unlimited: false, limit: String(MAX_LIMIT) };
    draft['students.max'] = { unlimited: true, limit: '' };
    draft['tutors.max'] = { unlimited: false, limit: '0' };
    const { payload } = form.draftToEntitlements(catalog, draft);
    assert.doesNotThrow(() => parseEntitlementInput(payload));
  });

  test('bad limits are reported per key and nothing is sent', () => {
    for (const bad of ['', 'abc', '-1', '1.5', '1e3', ' ', String(MAX_LIMIT + 1)]) {
      const draft = form.entitlementsToDraft(catalog, []);
      draft['branches.max'] = { unlimited: false, limit: bad };
      const { errors, payload } = form.draftToEntitlements(catalog, draft);
      assert.ok(errors['branches.max'], `"${bad}"`);
      assert.equal(payload, null);
    }
  });
});

describe('presentation of usage, plans and gates', () => {
  const num = (extra) => ({ key: 'branches.max', type: 'number', label: 'Branches', unit: 'branches', limit: 5, used: 3, ...extra });

  test('usage level and percentage', () => {
    assert.equal(pres.usageLevel(num({ used: 0 })), 'ok');
    assert.equal(pres.usageLevel(num({ used: 3 })), 'ok');
    assert.equal(pres.usageLevel(num({ used: 4 })), 'near'); // 80 %
    assert.equal(pres.usageLevel(num({ used: 5 })), 'full');
    assert.equal(pres.usageLevel(num({ used: 9 })), 'full'); // over after a forced downgrade
    assert.equal(pres.usageLevel(num({ limit: null })), 'unlimited');
    assert.equal(pres.usageLevel(num({ used: null })), 'unknown');
    assert.equal(pres.usageLevel(num({ limit: 0, used: 0 })), 'ok');
    assert.equal(pres.usageLevel(num({ limit: 0, used: 2 })), 'full');
    assert.equal(pres.usageLevel({ type: 'boolean', enabled: true }), 'unknown');
    assert.equal(pres.usagePercent(num({ used: 3 })), 60);
    assert.equal(pres.usagePercent(num({ used: 9 })), 100); // never beyond the bar
    assert.equal(pres.usagePercent(num({ limit: null })), 0);
    assert.equal(pres.usagePercent(num({ used: null })), 0);
  });

  test('usage and limit wording', () => {
    assert.equal(pres.usageText(num()), '3 of 5 branches');
    assert.equal(pres.usageText(num({ limit: 2000, used: 1 })), '1 of 2,000 branches');
    assert.equal(pres.usageText(num({ limit: null, used: 12 })), '12 branches used · unlimited');
    assert.equal(pres.usageText(num({ used: null })), 'Up to 5 branches');
    assert.equal(pres.limitText(num({ limit: null })), 'Unlimited');
    assert.equal(pres.limitText(num({ limit: 0 })), 'None');
    assert.equal(pres.limitText(num({ unit: 'MB', limit: 5120 })), '5,120 MB');
  });

  test('plans: included, price and trial wording come from the server values', () => {
    assert.equal(pres.isIncluded({ type: 'boolean', enabled: true }), true);
    assert.equal(pres.isIncluded({ type: 'boolean', enabled: false }), false);
    assert.equal(pres.isIncluded({ type: 'number', limit: 0 }), false);
    assert.equal(pres.isIncluded({ type: 'number', limit: null }), true);
    assert.equal(pres.isIncluded({ type: 'number', limit: 3 }), true);
    assert.equal(pres.priceText({ priceMinor: null }), 'Custom pricing');
    assert.equal(pres.priceText({ priceMinor: 0 }), 'Free');
    assert.equal(pres.priceText({ priceMinor: 99900, priceFormatted: '₹999.00' }), '₹999.00');
    assert.equal(pres.intervalText({ priceMinor: 99900, billingInterval: 'yearly' }), 'per year');
    assert.equal(pres.intervalText({ priceMinor: 99900, billingInterval: 'monthly' }), 'per month');
    assert.equal(pres.intervalText({ priceMinor: 0, billingInterval: 'monthly' }), '');
    assert.equal(pres.intervalText({ priceMinor: null, billingInterval: 'yearly' }), '');
    assert.equal(pres.trialText({ trialDays: 14 }), '14-day free trial');
    assert.equal(pres.trialText({ trialDays: 0 }), '');
  });

  test('a gate error is explained from the server answer; anything else is not a gate', () => {
    const limit = pres.describeGate({ code: 'PLAN_LIMIT_REACHED', message: 'You have reached the branches limit for your current plan.', details: { key: 'branches.max', limit: 3, used: 3 } });
    assert.equal(limit.title, 'Plan limit reached');
    assert.match(limit.hint, /allows 3/);
    for (const code of ['SUBSCRIPTION_REQUIRED', 'TRIAL_EXPIRED', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_INACTIVE', 'FEATURE_UNAVAILABLE', 'USAGE_UNKNOWN']) {
      const gate = pres.describeGate({ code, message: 'm' });
      assert.ok(gate && gate.title && gate.hint, code);
    }
    for (const info of [null, undefined, {}, { code: 'VALIDATION_ERROR' }, { code: 'FORBIDDEN' }, { code: null }]) assert.equal(pres.describeGate(info), null);
    assert.equal(pres.isPlanGate('PLAN_LIMIT_REACHED'), true);
    assert.equal(pres.isPlanGate('STALE_BRANCH'), false);
  });

  test('history entries', () => {
    const plan = (id, name) => ({ id, name });
    assert.equal(pres.eventDetail({ fromPlan: plan('1', 'Starter'), toPlan: plan('2', 'Pro') }), 'Starter → Pro');
    assert.equal(pres.eventDetail({ fromPlan: null, toPlan: plan('2', 'Pro') }), 'Pro');
    assert.equal(pres.eventDetail({ fromPlan: plan('1', 'Pro'), toPlan: plan('1', 'Pro') }), 'Pro');
    assert.equal(pres.eventDetail({ fromPlan: null, toPlan: null }), '');
  });

  test('dates never throw on missing or broken values', () => {
    for (const bad of [null, undefined, '', 'not a date']) {
      assert.equal(pres.formatDate(bad), '—');
      assert.equal(pres.formatDateTime(bad), '—');
    }
    assert.match(pres.formatDate('2026-03-10T00:00:00Z', 'en-GB'), /2026/);
  });
});

describe('error classification carries the server details', () => {
  test('details survive for every kind, and junk is dropped', () => {
    const { describeError } = describeErrorModule;
    const err = (status, data) => ({ response: { status, data } });
    const limit = describeError(err(403, { code: 'PLAN_LIMIT_REACHED', message: 'm', details: { key: 'branches.max', limit: 3, used: 3, requested: 1 } }));
    assert.equal(limit.kind, 'forbidden');
    assert.deepEqual(limit.details, { key: 'branches.max', limit: 3, used: 3, requested: 1 });
    const conflict = describeError(err(409, { code: 'USAGE_EXCEEDS_NEW_PLAN', details: { conflicts: [{ key: 'branches.max', limit: 1, used: 3 }] } }));
    assert.equal(conflict.details.conflicts.length, 1);
    assert.equal(describeError(err(400, { details: 'a string' })).details, null);
    assert.equal(describeError(err(500, {})).details, null);
    assert.equal(describeError({}).details, null);
  });
});
