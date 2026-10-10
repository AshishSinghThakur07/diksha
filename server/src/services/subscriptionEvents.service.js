// server/src/services/subscriptionEvents.service.js
// Reading the subscription history. Events are WRITTEN only by the lifecycle services (subscription/events.js).
//
// Two audiences:
//   platform admins (subscription.manage)  → the full record, including who acted
//   institute admins (subscription.read)   → what happened and when; the platform's internal wording and actor identities are
//                                            not exposed, and a reason is shown only for what their own side wrote.

const SubscriptionEvent = require('../models/SubscriptionEvent');
const Plan = require('../models/Plan');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { decide } = require('../authorization/accessContext');
const { ROLES } = require('../authorization/roles');
const { parse, eventsQuerySchema } = require('../validators/subscription.validator');

const planRef = (plan) => (plan ? { id: String(plan._id), code: plan.code, name: plan.name } : null);

const actorKind = (event) => {
  if (event.actorType === 'system') return 'system';
  return event.actorRole === ROLES.SUPER_ADMIN ? 'platform' : 'institute';
};

const getSubscriptionEvents = async (access, query = {}) => {
  if (!decide(access, PERMISSIONS.SUBSCRIPTION_READ).allowed) throw AppError.forbidden();
  const { page, limit } = parse(eventsQuerySchema, query);
  const platform = access.isPlatformAdmin === true;

  const [events, total] = await Promise.all([
    SubscriptionEvent.find({}).byTenant(access.instituteId).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SubscriptionEvent.countDocuments({}).byTenant(access.instituteId),
  ]);

  const planIds = [...new Set(events.flatMap((e) => [e.fromPlanId, e.toPlanId]).filter(Boolean).map(String))];
  const plans = planIds.length ? await Plan.find({ _id: { $in: planIds } }).lean() : [];
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  return {
    events: events.map((e) => {
      const kind = actorKind(e);
      const base = {
        id: String(e._id),
        type: e.type,
        fromStatus: e.fromStatus || null,
        toStatus: e.toStatus || null,
        fromPlan: planRef(planById.get(String(e.fromPlanId))),
        toPlan: planRef(planById.get(String(e.toPlanId))),
        by: kind,
        createdAt: e.createdAt,
      };
      if (platform) {
        return { ...base, reason: e.reason || '', actorId: e.actorId ? String(e.actorId) : null, actorRole: e.actorRole || null, subscriptionId: e.subscriptionId ? String(e.subscriptionId) : null };
      }
      return { ...base, reason: kind === 'institute' ? e.reason || '' : '' };
    }),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = { getSubscriptionEvents };
