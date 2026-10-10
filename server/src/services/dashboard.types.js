// server/src/services/dashboard.types.js
// The dashboard DTOs, as JSDoc typedefs (the project is plain JavaScript: there is no `tsc`, so this is the typed contract an editor can
// show and a test can enforce). Nothing is exported at run time.
//
// These are not documentation that can drift: tests/integration/dashboard.service.test.js ("the JSDoc typedefs ARE the DTOs") parses this
// file and requires every typedef to list EXACTLY the keys of the real response — a field added to a DTO without a typedef here, or a
// typedef property without a field, fails the test. (Keep each @property type free of braces so that parser stays trivial.)
//
// Use:   /** @returns {Promise<import('./dashboard.types').InstituteDashboard>} */

// ─── shared ───────────────────────────────────────────────────────────────────

/**
 * A shortcut. `to` is a route that client/src/App.jsx defines (services/dashboard.routes.js is the registry); a disabled action has
 * `to: null` or `enabled: false` and says why in `reason`.
 * @typedef {Object} QuickAction
 * @property {string} id
 * @property {string} label
 * @property {string|null} to
 * @property {boolean} enabled
 * @property {string|null} reason
 */

/**
 * One entry of the activity feed. Only facts a real source can prove (subscription events, branch creation).
 * @typedef {Object} ActivityItem
 * @property {string} id
 * @property {string} source        "subscription" | "branch"
 * @property {string} type
 * @property {string} title
 * @property {string} detail
 * @property {string} at            ISO timestamp, never invented
 * @property {string|null} by       "platform" | "institute" | "system" | null
 */

/**
 * @typedef {Object} Activity
 * @property {boolean} available    false when the source could not be read (the rest of the page is still served)
 * @property {ActivityItem[]} items newest first, at most 10
 */

// ─── resolver ─────────────────────────────────────────────────────────────────

/**
 * GET /api/dashboard — which dashboard applies to the caller.
 * @typedef {Object} DashboardResolution
 * @property {string|null} dashboard   "platform" | "institute" | "branch" | null
 * @property {string|null} path        the client route, or null
 * @property {string|null} role        the canonical role
 * @property {string|null} reason      null | "ROLE_NOT_SUPPORTED" | "NO_ROLE"
 */

// ─── platform ─────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} PlatformAlert
 * @property {string} id
 * @property {string} severity      "warning" | "info"
 * @property {number} count         always above zero
 * @property {string} message
 * @property {string} to
 */

/**
 * @typedef {Object} PlanCount
 * @property {string|null} code
 * @property {string} name
 * @property {number} count
 */

/**
 * @typedef {Object} SubscriptionAttention
 * @property {number} pastDue
 * @property {number} lapsed
 * @property {number} paused
 */

/**
 * @typedef {Object} CountsByStatus
 * @property {number} total
 * @property {Object<string, number>} byStatus
 */

/**
 * @typedef {Object} PlatformSubscriptions
 * @property {CountsByStatus} current
 * @property {PlanCount[]} byPlan
 * @property {number} withoutSubscription
 * @property {number} trialsEndingSoon
 * @property {SubscriptionAttention} attention
 */

/**
 * GET /api/dashboard/platform — counts only; no institute is named, listed or described.
 * @typedef {Object} PlatformDashboard
 * @property {string} generatedAt
 * @property {CountsByStatus} institutes
 * @property {CountsByStatus} branches
 * @property {PlatformSubscriptions} subscriptions
 * @property {PlatformAlert[]} alerts
 * @property {QuickAction[]} quickActions
 */

// ─── institute ────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} InstituteIdentity
 * @property {string} id
 * @property {string} name
 * @property {string} legalName
 * @property {string} slug
 * @property {string} status
 * @property {Object|null} location    { city, state } or null
 */

/**
 * @typedef {Object} BranchCounts
 * @property {number} total
 * @property {number} active
 * @property {number} suspended
 * @property {number} archived
 */

/**
 * @typedef {Object} BranchOverviewItem
 * @property {string} id
 * @property {string} name
 * @property {string} code
 * @property {string} status
 * @property {boolean} isHeadOffice
 * @property {string} city
 * @property {string} state
 */

/**
 * @typedef {Object} InstituteBranches
 * @property {BranchCounts} counts
 * @property {BranchOverviewItem[]} overview   at most 5, head office first, archived left out
 * @property {boolean} hasMore
 */

/**
 * The subscription as the institute may see it: no price, no payment data. When it could not be loaded the section is
 * `{ available: false }` and every other property is absent.
 * @typedef {Object} SubscriptionSummary
 * @property {boolean} available
 * @property {boolean} hasSubscription
 * @property {string|null} status
 * @property {string|null} statusLabel
 * @property {Object|null} plan                { name, code }
 * @property {Object|null} trial               { daysLeft, endsAt } while a trial is running
 * @property {string|null} periodEndsAt
 * @property {boolean} cancelsAtPeriodEnd
 * @property {Object|null} denial              { code, message } when access is not granted
 * @property {boolean} trialEligible
 */

/**
 * @typedef {Object} UsageItem
 * @property {string} key
 * @property {string} label
 * @property {string|null} unit
 * @property {number|null} limit
 * @property {boolean} unlimited
 * @property {number|null} used         null when the meter does not exist (never shown as 0)
 * @property {number|null} remaining
 * @property {boolean} atLimit
 * @property {boolean} measured
 */

/**
 * `{ available: false }` when it could not be loaded.
 * @typedef {Object} UsageSummary
 * @property {boolean} available
 * @property {boolean} active
 * @property {UsageItem[]} items
 * @property {Object|null} denial
 */

/**
 * @typedef {Object} ChecklistAction
 * @property {string} label
 * @property {string} to
 */

/**
 * @typedef {Object} ChecklistItem
 * @property {string} key
 * @property {string} title
 * @property {string} description
 * @property {string} status               "complete" | "incomplete"
 * @property {boolean} available           false: nothing can be done about it yet (it is left out of the progress denominator)
 * @property {string|null} evidence        why a complete item is complete
 * @property {ChecklistAction|null} action
 * @property {string|null} unavailableReason
 */

/**
 * @typedef {Object} ChecklistProgress
 * @property {number} complete
 * @property {number} total
 * @property {number} percent
 */

/**
 * @typedef {Object} Checklist
 * @property {ChecklistItem[]} items
 * @property {ChecklistProgress} progress
 */

/**
 * GET /api/dashboard/institute — the caller's own institute.
 * @typedef {Object} InstituteDashboard
 * @property {string} generatedAt
 * @property {InstituteIdentity} institute
 * @property {InstituteBranches} branches
 * @property {SubscriptionSummary} subscription
 * @property {UsageSummary} usage
 * @property {Checklist} checklist
 * @property {Activity} activity
 * @property {QuickAction[]} quickActions
 */

// ─── branch ───────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} BranchContext
 * @property {string} scope                "institute" | "branch"
 * @property {Object|null} institute       { name } only
 */

/**
 * @typedef {Object} BranchAddress
 * @property {string} line1
 * @property {string} line2
 * @property {string} city
 * @property {string} state
 * @property {string} pincode
 * @property {string} country
 */

/**
 * @typedef {Object} BranchDetails
 * @property {string} id
 * @property {string} name
 * @property {string} code
 * @property {boolean} isHeadOffice
 * @property {string} status
 * @property {boolean} operational
 * @property {string} description
 * @property {string} phone
 * @property {string} email
 * @property {BranchAddress} address
 * @property {string|Date} createdAt
 * @property {string|Date} updatedAt
 */

/**
 * @typedef {Object} SettingLine
 * @property {string} value
 * @property {string} source               "branch" | "institute" | "platform"
 */

/**
 * @typedef {Object} BranchConfiguration
 * @property {SettingLine} language
 * @property {SettingLine} timezone
 * @property {SettingLine} currency
 */

/**
 * @typedef {Object} BranchTeam
 * @property {number} total
 */

/**
 * GET /api/dashboard/branch — one branch. When there is none to show, `branch`, `configuration` and `team` are null and `reason` says why
 * ("NO_BRANCHES" | "NO_BRANCH_ASSIGNED" | "NO_OPERATIONAL_BRANCH"); `team` is also null when the caller may not read the branch's members.
 * @typedef {Object} BranchDashboard
 * @property {string} generatedAt
 * @property {BranchContext} context
 * @property {BranchDetails|null} branch
 * @property {string|null} reason
 * @property {BranchConfiguration|null} configuration
 * @property {BranchTeam|null} team
 * @property {Activity} activity
 * @property {QuickAction[]} quickActions
 */

module.exports = {};
