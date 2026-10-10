// server/src/services/dashboard.checklist.js
// Setup checklist of the institute dashboard — a PURE function of persisted facts (no database, no clock, no UI state).
//
// Every item is derived from stored data and carries its evidence, so a "complete" mark can always be explained and the same
// documents always give the same checklist (identical across refreshes and devices). Nothing is stored about "steps done".
//
// An item whose action does not exist yet (the institute profile has no editing screen in this product yet) is `available: false`;
// such items never get a link, and while incomplete they are left out of the progress denominator, so the bar can reach 100 % with
// what the product can actually do. Items that are complete count either way.
//
// See docs/modules/module-08/METRICS.md for the rules in prose.

const ROUTES = require('./dashboard.routes');

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const CHECKLIST_KEYS = Object.freeze(['subscription', 'first_branch', 'branch_details', 'institute_profile', 'institute_contact']);

/**
 * @param {{
 *   institute: { legalName?: string, address?: object, contact?: object },
 *   branchCount: number,                       // non-archived branches
 *   featuredBranch: { id: string, isHeadOffice?: boolean, phone?: string, email?: string, address?: { city?: string } } | null,
 *                                              // the head office, else the first branch (what "branch details" is judged on)
 *   subscription: { entitled: boolean, hasAny: boolean, planName?: string|null, statusLabel?: string|null, trialDaysLeft?: number|null },
 * }} facts
 * @returns {{ items: object[], progress: { complete: number, total: number, percent: number } }}
 */
const buildSetupChecklist = ({ institute, branchCount, featuredBranch, subscription }) => {
  const address = (institute && institute.address) || {};
  const contact = (institute && institute.contact) || {};
  const items = [];

  // 1. a usable subscription — branches cannot be created without one (Module 07), so it comes first
  {
    const complete = Boolean(subscription && subscription.entitled);
    let evidence = null;
    if (complete) {
      evidence = [subscription.planName, subscription.statusLabel].filter(Boolean).join(' · ');
      if (typeof subscription.trialDaysLeft === 'number') evidence += ` · ${plural(subscription.trialDaysLeft, 'day', 'days')} left`;
    }
    items.push({
      key: 'subscription',
      title: 'Choose a plan',
      description: complete
        ? 'Your institute has an active subscription.'
        : subscription && subscription.hasAny
          ? 'Your subscription is not active. Review it to keep creating branches.'
          : 'Start a free trial to unlock branches and the rest of DIKSHA.',
      status: complete ? 'complete' : 'incomplete',
      available: true,
      evidence,
      action: complete ? null : { label: subscription && subscription.hasAny ? 'Review your plan' : 'Start a free trial', to: ROUTES.subscription },
      unavailableReason: null,
    });
  }

  // 2. the first branch (one is enough — an institute is never required to have several)
  {
    const complete = branchCount >= 1;
    const entitled = Boolean(subscription && subscription.entitled);
    items.push({
      key: 'first_branch',
      title: 'Create your first branch',
      description: complete
        ? 'Your institute has at least one branch.'
        : entitled
          ? 'Branches are the locations your institute runs from.'
          : 'Creating a branch needs an active subscription — choose a plan first.',
      status: complete ? 'complete' : 'incomplete',
      available: true,
      evidence: complete ? plural(branchCount, 'branch', 'branches') : null,
      // Never lead to a dead end: without an entitled subscription the creation would be refused, so point at the plan instead.
      action: complete ? null : entitled ? { label: 'Create a branch', to: ROUTES.branchNew } : { label: 'Choose a plan first', to: ROUTES.subscription },
      unavailableReason: null,
    });
  }

  // 3. details of the head office (or the first branch)
  {
    if (!featuredBranch) {
      items.push({
        key: 'branch_details',
        title: 'Complete your branch details',
        description: 'Add a phone or email and a city to your main branch.',
        status: 'incomplete',
        available: false,
        evidence: null,
        action: null,
        unavailableReason: 'Create your first branch first.',
      });
    } else {
      const hasContact = isFilled(featuredBranch.phone) || isFilled(featuredBranch.email);
      const hasCity = isFilled(featuredBranch.address && featuredBranch.address.city);
      const complete = hasContact && hasCity;
      items.push({
        key: 'branch_details',
        title: 'Complete your branch details',
        description: complete
          ? 'Your main branch has contact details and a city.'
          : `Add ${[!hasContact && 'a phone or email', !hasCity && 'a city'].filter(Boolean).join(' and ')} to your main branch.`,
        status: complete ? 'complete' : 'incomplete',
        available: true,
        evidence: complete ? 'Contact and city set' : null,
        action: complete ? null : { label: 'Complete branch details', to: ROUTES.branchEdit(featuredBranch.id) },
        unavailableReason: null,
      });
    }
  }

  // 4 + 5. institute profile and contact — derived from data, but there is no screen to edit them yet
  const noEditor = 'Editing the institute profile is not available yet.';
  {
    const complete = isFilled(institute && institute.legalName) && isFilled(address.line1) && isFilled(address.city) && isFilled(address.state) && isFilled(address.pincode);
    items.push({
      key: 'institute_profile',
      title: 'Complete your institute profile',
      description: complete ? 'Your legal name and address are on file.' : 'Add your legal name and full address.',
      status: complete ? 'complete' : 'incomplete',
      available: complete, // an item that is already satisfied needs no action; an unsatisfied one cannot be acted on yet
      evidence: complete ? 'Legal name and address set' : null,
      action: null,
      unavailableReason: complete ? null : noEditor,
    });
  }
  {
    const complete = isFilled(contact.phone) || isFilled(contact.email);
    items.push({
      key: 'institute_contact',
      title: 'Add institute contact details',
      description: complete ? 'A phone number or email is on file.' : 'Add a phone number or an email address.',
      status: complete ? 'complete' : 'incomplete',
      available: complete,
      evidence: complete ? 'Contact set' : null,
      action: null,
      unavailableReason: complete ? null : noEditor,
    });
  }

  const complete = items.filter((i) => i.status === 'complete').length;
  const total = items.filter((i) => i.status === 'complete' || i.available).length;
  return { items, progress: { complete, total, percent: total === 0 ? 0 : Math.round((complete / total) * 100) } };
};

module.exports = { buildSetupChecklist, CHECKLIST_KEYS, isFilled };
