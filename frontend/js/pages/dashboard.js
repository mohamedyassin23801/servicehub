/**
 * Dashboard for customers ("My requests") and employees ("My queue").
 * The server scopes the list by role, so the same page serves both.
 */
import { api } from '../api.js';
import { $, el, badge, timeAgo, toast, clearErrors, showErrors, formData, requireUser } from '../ui.js';

const user = await requireUser(['customer', 'employee']);
const state = { page: 1, pageSize: 10, total: 0 };

if (user.role === 'employee') {
  $('#page-title').textContent = 'My queue';
  $('#page-sub').textContent = 'Requests assigned to you, most urgent first.';
} else {
  $('#new-btn').classList.remove('hidden');
}

// ---------- list ----------
function filters() {
  return {
    search: $('#f-search').value.trim(),
    status: $('#f-status').value,
    priority: $('#f-priority').value,
    page: state.page,
    pageSize: state.pageSize,
  };
}

async function loadList() {
  const tbody = $('#rows');
  try {
    const data = await api.listRequests(filters());
    state.total = data.total;
    tbody.replaceChildren(
      ...(data.items.length
        ? data.items.map((r) =>
            el('tr', {},
              el('td', { text: `#${r.id}` }),
              el('td', {}, el('a', { href: `request.html?id=${r.id}`, text: r.title }),
                el('div', { class: 'muted small', text: r.category })),
              el('td', {}, badge(r.priority)),
              el('td', {}, badge(r.status)),
              el('td', { class: 'muted small', text: timeAgo(r.updatedAt) })))
        : [el('tr', {}, el('td', { colspan: 5, class: 'empty', text: 'No requests found.' }))])
    );
    const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
    $('#page-info').textContent = `Page ${state.page} of ${pages} · ${state.total} total`;
    $('#prev').disabled = state.page <= 1;
    $('#next').disabled = state.page >= pages;
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function loadSummary() {
  // Count per status using the paginated list's "total" (pageSize 1 = cheap).
  const groups = user.role === 'employee'
    ? [['assigned', 'Assigned to me'], ['in_progress', 'In progress'], ['resolved', 'Resolved']]
    : [['pending', 'Pending'], ['in_progress', 'In progress'], ['resolved', 'Awaiting your confirmation']];
  const results = await Promise.all(groups.map(([status]) => api.listRequests({ status, pageSize: 1 })));
  const all = await api.listRequests({ pageSize: 1 });
  $('#summary').replaceChildren(
    el('div', { class: 'card stat' }, el('div', { class: 'value', text: all.total }), el('div', { class: 'label', text: 'Total' })),
    ...groups.map(([, label], i) =>
      el('div', { class: 'card stat' },
        el('div', { class: 'value', text: results[i].total }),
        el('div', { class: 'label', text: label })))
  );
}

async function loadRecent() {
  const { items } = await api.recentRequests();
  $('#recent').replaceChildren(
    ...(items.length
      ? items.map((r) => el('li', {}, el('a', { href: `request.html?id=${r.id}`, text: `#${r.id} ${r.title}` }), ' ', badge(r.status)))
      : [el('li', { class: 'muted', text: 'Nothing yet – open a request to see it here.' })])
  );
}

let debounce;
$('#f-search').addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    state.page = 1;
    loadList();
  }, 300);
});
for (const id of ['#f-status', '#f-priority']) {
  $(id).addEventListener('change', () => {
    state.page = 1;
    loadList();
  });
}
$('#prev').addEventListener('click', () => {
  state.page--;
  loadList();
});
$('#next').addEventListener('click', () => {
  state.page++;
  loadList();
});

// ---------- new request (customers) ----------
const form = $('#new-form');
const card = $('#new-card');
$('#new-btn').addEventListener('click', () => {
  card.classList.remove('hidden');
  form.elements.title.focus();
});
$('#cancel-new').addEventListener('click', () => {
  form.reset();
  clearErrors(form);
  card.classList.add('hidden');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const { request } = await api.createRequest(formData(form));
    toast(`Request #${request.id} submitted`, 'success');
    form.reset();
    card.classList.add('hidden');
    await Promise.all([loadList(), loadSummary()]);
  } catch (err) {
    showErrors(form, err);
  } finally {
    button.disabled = false;
  }
});

// Live refresh when the server pushes a notification.
window.addEventListener('sh:notification', () => {
  loadList();
  loadSummary();
});

loadList();
loadSummary().catch(() => {});
loadRecent().catch(() => {});
