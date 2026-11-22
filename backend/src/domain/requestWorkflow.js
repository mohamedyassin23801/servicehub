/**
 * Service-request workflow – a finite state machine.
 *
 *   pending ──► assigned ──► in_progress ──► resolved ──► closed
 *      │            │  ▲                        │
 *      │            │  └──── (unassign) ─ pending│
 *      ▼            ▼                            ▼
 *   cancelled   cancelled               in_progress (re-opened)
 *
 * TRANSITIONS says which moves exist at all; ROLE_RULES says which role may
 * perform each move (Strategy-like table per role). Keeping the rules as data
 * makes them easy to test and to explain.
 */
const TRANSITIONS = {
  pending: ['assigned', 'cancelled'],
  assigned: ['in_progress', 'pending', 'cancelled'],
  in_progress: ['resolved', 'assigned'],
  resolved: ['closed', 'in_progress'],
  closed: [],
  cancelled: [],
};

const ROLE_RULES = {
  // customers can cancel before work starts, and confirm or re-open a resolution
  customer: {
    pending: ['cancelled'],
    assigned: ['cancelled'],
    resolved: ['closed', 'in_progress'],
  },
  // employees work on requests assigned to them
  employee: {
    assigned: ['in_progress'],
    in_progress: ['resolved'],
  },
  // admins may perform any valid transition ("assigned" goes through assign())
  admin: TRANSITIONS,
};

function isValidTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

function canTransition(role, from, to) {
  return isValidTransition(from, to) && ((ROLE_RULES[role] || {})[from] || []).includes(to);
}

/** Who may see a request. */
function canView(user, request) {
  if (user.role === 'admin') return true;
  if (user.role === 'employee') return request.assignedTo === user.id;
  return request.customerId === user.id;
}

/** Who may edit title/description/category/priority. */
function canEditDetails(user, request) {
  if (user.role === 'admin') return !['closed', 'cancelled'].includes(request.status);
  return user.role === 'customer' && request.customerId === user.id && request.status === 'pending';
}

function isStaff(user) {
  return user.role === 'admin' || user.role === 'employee';
}

module.exports = { TRANSITIONS, ROLE_RULES, isValidTransition, canTransition, canView, canEditDetails, isStaff };
