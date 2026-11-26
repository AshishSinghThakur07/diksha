// client/src/utils/studentLifecycle.js
// The student status lifecycle as the UI offers it. PURE (no imports) so it is unit-tested in Node against the server's table
// (server/src/student/lifecycle.js) — the two must never drift apart.
//
// This only decides which buttons to SHOW. The server decides what is allowed: it re-checks the permission on the student's branch, the branch's
// status, the transition and (when a student returns) the plan's capacity on every request.

export const TRANSITIONS = Object.freeze({
  active: Object.freeze(['inactive', 'suspended', 'completed', 'withdrawn']),
  inactive: Object.freeze(['active', 'suspended', 'withdrawn']),
  suspended: Object.freeze(['active', 'inactive', 'withdrawn']),
  completed: Object.freeze(['active']),
  withdrawn: Object.freeze(['active']),
});

/** completed / withdrawn: the enrollment has ended (and the plan place is free). */
export const ENDED_STATUSES = Object.freeze(['completed', 'withdrawn']);

/** active / inactive / suspended: enrolled — one open enrollment and one place in the plan. */
export const OCCUPYING_STATUSES = Object.freeze(['active', 'inactive', 'suspended']);

export const REASON_MAX = 200;

const isEnded = (status) => ENDED_STATUSES.includes(status);

/** Does moving `from` → `to` bring a student back from an ended enrollment (a new enrollment, a plan place needed again)? */
export const isReinstatement = (from, to) => isEnded(from) && OCCUPYING_STATUSES.includes(to);

/**
 * How a move is worded: the option in the dialog, what it will do, the confirm button and the toast. The consequences are written out — the
 * person pressing the button should know whether an enrollment ends and whether a plan place is freed or needed.
 */
export const describeMove = (from, to) => {
  if (isReinstatement(from, to)) {
    return {
      option: 'Reinstate',
      effect: 'A new enrollment opens and the student takes a place in your plan again. Their earlier enrollment stays in the history.',
      confirm: 'Reinstate student',
      done: 'Student reinstated.',
      dangerous: false,
    };
  }
  switch (to) {
    case 'active':
      return { option: 'Active', effect: 'The student is taking part normally again.', confirm: 'Mark active', done: 'Student marked active.', dangerous: false };
    case 'inactive':
      return {
        option: 'Inactive',
        effect: 'The student stays enrolled and keeps their place in your plan, but is temporarily inactive.',
        confirm: 'Mark inactive',
        done: 'Student marked inactive.',
        dangerous: false,
      };
    case 'suspended':
      return {
        option: 'Suspended',
        effect: 'Participation is restricted according to your institute’s policy. The student stays enrolled and keeps their place in your plan.',
        confirm: 'Suspend student',
        done: 'Student suspended.',
        dangerous: false,
      };
    case 'completed':
      return {
        option: 'Completed',
        effect: 'The student has finished their studies. Their enrollment ends and their place in your plan is freed. The record is kept, and you can reinstate them later.',
        confirm: 'Mark completed',
        done: 'Student marked completed.',
        dangerous: false,
      };
    case 'withdrawn':
      return {
        option: 'Withdrawn',
        effect: 'The student leaves before completing. Their enrollment ends and their place in your plan is freed. The record is kept, and you can reinstate them later.',
        confirm: 'Withdraw student',
        done: 'Student withdrawn.',
        dangerous: true,
      };
    default:
      return { option: String(to), effect: '', confirm: 'Confirm', done: 'Status changed.', dangerous: false };
  }
};

/** The statuses this student can be moved to, as the server's table allows — and only when the caller may manage statuses on a live record. */
export const availableMoves = (student) => {
  if (!student || student.archived || !student.permissions || !student.permissions.manageStatus) return [];
  return Object.hasOwn(TRANSITIONS, student.status) ? [...TRANSITIONS[student.status]] : [];
};

/** Archiving is offered only for an ended (completed / withdrawn), not yet archived student, to a caller who may archive. */
export const canArchive = (student) =>
  Boolean(student && !student.archived && student.permissions && student.permissions.archive && isEnded(student.status));

export const ARCHIVE_COPY = Object.freeze({
  title: 'Archive this student?',
  effect: 'The record becomes read-only and leaves the default list. It is kept, not deleted, and cannot be restored from here. Archiving frees nothing in your plan — the enrollment has already ended.',
  confirm: 'Archive student',
  done: 'Student archived.',
});

/** The notice shown at the top of a record that cannot be edited, and why. */
export const recordNotice = (student) => {
  if (!student) return null;
  if (student.archived) return { variant: 'info', message: 'This record is archived and read-only.' };
  if (student.branch && student.branch.status === 'suspended') {
    return { variant: 'warning', message: 'This student’s branch is suspended. Only institute administrators can change its students.' };
  }
  if (student.branch && student.branch.status === 'archived') {
    return { variant: 'info', message: 'This student’s branch is archived, so its students are read-only.' };
  }
  if (isEnded(student.status)) {
    return { variant: 'info', message: `This student is ${student.status}: their enrollment has ended.` };
  }
  return null;
};
