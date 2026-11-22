/**
 * Admin dashboard: statistics, request management (assign / delete),
 * user management (roles, activation) and the authentication security log.
 */
import { api } from '../api.js';
import { $, el, badge, formatDate, timeAgo, toast, requireUser, STATUS_LABELS } from '../ui.js';

const me = await requireUser(['admin']);
let employees = [];

// ---------- tabs ----------
const loaders = {};
document.querySelectorAll('.tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== btn.dataset.tab));
    loaders[btn.dataset.tab]?.();
  });
});

// ---------- overview ----------
function bars(container, entries) {
  const max = Math.max(1, ...entries.map(([, v]) => v));
  container.replaceChildren(
    ...(entries.length
      ? entries.map(([label, value]) => {
          const fill = el('div', { class: 'fill' });
          fill.style.width = `${(value / max) * 100}%`;
          return el('div', { class: 'bar' },
            el('span', { text: label }), el('div', { class: 'track' }, fill), el('strong', { text: value }));
        })
      : [el('p', { class: 'muted', text: 'No data yet.' })])
  );
}

loaders.overview = async () => {
  const s = await api.stats();
  const total = Object.values(s.byStatus).reduce((a, b) => a + b, 0);
  const open = (s.byStatus.pending || 0) + (s.byStatus.assigned || 0) + (s.byStatus.in_progress || 0);
  const avg = s.avgResolutionMinutes === null ? '—'
    : s.avgResolutionMinutes < 120 ? `${s.avgResolutionMinutes} min` : `${(s.avgResolutionMinutes / 60).toFixed(1)} h`;
  const cards = [
    [total, 'Total requests'],
    [s.byStatus.pending || 0, 'Waiting for assignment'],
    [open, 'Open'],
    [s.byPriority.urgent || 0, 'Urgent'],
    [avg, 'Avg. resolution time'],
  ];
  $('#stat-cards').replaceChildren(
    ...cards.map(([v, l]) => el('div', { class: 'card stat' }, el('div', { class: 'value', text: v }), el('div', { class: 'label', text: l })))
  );
  bars($('#status-bars'), Object.keys(STATUS_LABELS).map((k) => [STATUS_LABELS[k], s.byStatus[k] || 0]));
  bars($('#workload-bars'), s.employeeWorkload.map((w) => [w.name, w.open]));
};

// ---------- requests ----------
const req = { page: 1, pageSize: 15, total: 0 };

async function loadEmployees() {
  employees = (await api.listUsers('employee')).users.filter((u) => u.isActive);
}

function assignSelect(r) {
  if (['resolved', 'closed', 'cancelled'].includes(r.status)) return el('span', { text: r.assigneeName || '—' });
  const select = el('select', { 'aria-label': `Assign request ${r.id}` },
    el('option', { value: '', text: r.assignedTo ? r.assigneeName : 'Unassigned' }),
    ...employees.filter((e) => e.id !== r.assignedTo).map((e) => el('option', { value: e.id, text: e.fullName })));
  select.addEventListener('change', async () => {
    if (!select.value) return;
    try {
      await api.assignRequest(r.id, Number(select.value));
      toast(`Request #${r.id} assigned`, 'success');
      loaders.requests();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  return select;
}

loaders.requests = async () => {
  if (!employees.length) await loadEmployees();
  const data = await api.listRequests({
    search: $('#rf-search').value.trim(),
    status: $('#rf-status').value,
    priority: $('#rf-priority').value,
    category: $('#rf-category').value,
    page: req.page,
    pageSize: req.pageSize,
  });
  req.total = data.total;
  $('#req-rows').replaceChildren(
    ...(data.items.length
      ? data.items.map((r) =>
          el('tr', {},
            el('td', { text: `#${r.id}` }),
            el('td', {}, el('a', { href: `request.html?id=${r.id}`, text: r.title }),
              el('div', { class: 'muted small', text: `${r.category} · ${timeAgo(r.createdAt)}` })),
            el('td', { text: r.customerName }),
            el('td', {}, badge(r.priority)),
            el('td', {}, badge(r.status)),
            el('td', {}, assignSelect(r)),
            el('td', {}, el('button', {
              class: 'btn sm danger', type: 'button', text: 'Delete',
              onclick: async () => {
                if (!window.confirm(`Permanently delete request #${r.id}?`)) return;
                try {
                  await api.deleteRequest(r.id);
                  toast(`Request #${r.id} deleted`, 'success');
                  loaders.requests();
                } catch (err) {
                  toast(err.message, 'error');
                }
              },
            }))))
      : [el('tr', {}, el('td', { colspan: 7, class: 'empty', text: 'No requests match these filters.' }))])
  );
  const pages = Math.max(1, Math.ceil(req.total / req.pageSize));
  $('#req-page-info').textContent = `Page ${req.page} of ${pages} · ${req.total} total`;
  $('#req-prev').disabled = req.page <= 1;
  $('#req-next').disabled = req.page >= pages;
};

let debounce;
$('#rf-search').addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => { req.page = 1; loaders.requests(); }, 300);
});
for (const id of ['#rf-status', '#rf-priority', '#rf-category']) {
  $(id).addEventListener('change', () => { req.page = 1; loaders.requests(); });
}
$('#req-prev').addEventListener('click', () => { req.page--; loaders.requests(); });
$('#req-next').addEventListener('click', () => { req.page++; loaders.requests(); });

// ---------- users ----------
loaders.users = async () => {
  const { users } = await api.listUsers($('#uf-role').value || undefined);
  $('#user-rows').replaceChildren(
    ...users.map((u) => {
      const self = u.id === me.id;
      const role = el('select', { 'aria-label': `Role of ${u.fullName}`, disabled: self },
        ...['customer', 'employee', 'admin'].map((r) => el('option', { value: r, text: r, selected: r === u.role })));
      role.addEventListener('change', async () => {
        if (!window.confirm(`Change ${u.fullName}'s role to ${role.value}?`)) { role.value = u.role; return; }
        try {
          await api.changeRole(u.id, role.value);
          toast('Role updated', 'success');
          employees = [];
          loaders.users();
        } catch (err) {
          toast(err.message, 'error');
          role.value = u.role;
        }
      });
      const toggle = el('button', {
        class: `btn sm ${u.isActive ? 'ghost' : 'success'}`, type: 'button', disabled: self,
        text: u.isActive ? 'Deactivate' : 'Activate',
        onclick: async () => {
          try {
            await api.setUserActive(u.id, !u.isActive);
            toast(u.isActive ? 'Account deactivated' : 'Account activated', 'success');
            employees = [];
            loaders.users();
          } catch (err) {
            toast(err.message, 'error');
          }
        },
      });
      return el('tr', {},
        el('td', { text: u.fullName + (self ? ' (you)' : '') }),
        el('td', { text: u.email }),
        el('td', {}, role),
        el('td', {}, el('span', { class: `badge ${u.isActive ? 'resolved' : 'cancelled'}`, text: u.isActive ? 'active' : 'inactive' })),
        el('td', { class: 'muted small', text: formatDate(u.lastLoginAt) }),
        el('td', {}, toggle));
    })
  );
};
$('#uf-role').addEventListener('change', () => loaders.users());

// ---------- security log ----------
const log = { page: 1 };
loaders.security = async () => {
  const { logs } = await api.authLogs({ page: log.page, success: $('#lf-success').value, event: $('#lf-event').value });
  $('#log-rows').replaceChildren(
    ...(logs.length
      ? logs.map((l) =>
          el('tr', {},
            el('td', { class: 'small', text: formatDate(l.createdAt) }),
            el('td', { text: l.event.replace('_', ' ') }),
            el('td', {}, el('span', { class: `badge ${l.success ? 'resolved' : 'cancelled'}`, text: l.success ? 'success' : 'failure' })),
            el('td', { text: l.email || '—' }),
            el('td', { class: 'muted small', text: l.reason || '' }),
            el('td', { class: 'small', text: l.ip || '' })))
      : [el('tr', {}, el('td', { colspan: 6, class: 'empty', text: 'No events.' }))])
  );
  $('#log-prev').disabled = log.page <= 1;
  $('#log-next').disabled = logs.length < 50;
};
for (const id of ['#lf-success', '#lf-event']) {
  $(id).addEventListener('change', () => { log.page = 1; loaders.security(); });
}
$('#log-prev').addEventListener('click', () => { log.page--; loaders.security(); });
$('#log-next').addEventListener('click', () => { log.page++; loaders.security(); });

// Live updates: refresh whichever tab is open.
window.addEventListener('sh:notification', () => {
  const active = document.querySelector('.tabs button.active').dataset.tab;
  if (active === 'overview' || active === 'requests') loaders[active]();
});

loaders.overview().catch((err) => toast(err.message, 'error'));
