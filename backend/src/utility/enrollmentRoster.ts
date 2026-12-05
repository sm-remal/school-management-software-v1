// Who belongs to a given year's class or section (year-end promotion, see
// docs/PROMOTION.md). Promotion marks last year's enrollment PROMOTED (moved
// up) or COMPLETED (repeated or graduated) and starts a new ACTIVE one, since a
// student has one active enrollment at a time. Lists for a particular year or
// section (results, marks, annual results, conduct, admit cards, subjects,
// attendance, leave) must keep showing those students for that year.
//
// Lists of "now" (the student list, fee bills, dashboard, admission capacity)
// keep using ACTIVE only.

const YEAR_ROSTER_STATUSES = ["ACTIVE", "PROMOTED", "COMPLETED"] as const;

// A student who graduated still belongs to their last year's lists.
const YEAR_ROSTER_STUDENT_STATUSES = ["ACTIVE", "GRADUATED"] as const;

const yearRosterStatus = { in: [...YEAR_ROSTER_STATUSES] };
const yearRosterStudentStatus = { in: [...YEAR_ROSTER_STUDENT_STATUSES] };

export {
  YEAR_ROSTER_STATUSES,
  YEAR_ROSTER_STUDENT_STATUSES,
  yearRosterStatus,
  yearRosterStudentStatus,
};
