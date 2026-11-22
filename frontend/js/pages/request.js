/**
 * Request detail page: details, role-based workflow actions, editing,
 * comments (with staff-only internal notes) and the status history.
 * Buttons shown here mirror the server's workflow rules; the server still
 * validates every action, so hiding a button is never the security control.
 */
import { api } from '../api.js';
import {
  $, el, badge, formatDate, toast, clearErrors, showErrors, formData, requireUser, homeFor, STATUS_LABELS,
} from '../ui.js';

const user = await requireUser();
const id = Number(new URLSearchParams(location.search).get('id'));
$('#back-link').href = homeFor(user);

const ACTIONS = {
  customer: {
    pending: [['cancelled', 'Cancel request', 'danger']],
    assigned: [['cancelled', 'Cancel request', 'danger']],
    resolved: [['closed', 'Confirm & close', 'success'], ['in_progress', 'Not fixed – reopen', 'ghost']],
  },
  employee: {
    assigned: [['in_progress', 'Start work', '']],
    in_progress: [['resolved', 'Mark resolved', 'success']],
  },
  admin: {
    assigned: [['in_progress', 'Mark in progress', ''], ['pending', 'Unassign', 'ghost'], ['cancelled', 'Cancel', 'danger']],
    pending: [['cancelled', 'Cancel', 'danger']],
    in_progress: [['resolved', 'Mark resolved', 'success'], ['assigned', 'Back to assigned', 'ghost']],
    resolved: [['closed', 'Close', 'success'], ['in_progress', 'Reopen', 'ghost']],
  },
};

let current = null;

function renderRequest(r) {
  current = r;
  document.title = `#${r.id} ${r.title} · ServiceHub`;
  $('#r-title').textContent = `#${r.id} · ${r.title}`;
  $('#r-badges').replaceChildren(badge(r.status), badge(r.priority), el('span', { class: 'badge closed', text: r.category }));
  $('#r-description').textContent = r.description;

  const meta = [
    ['Customer', r.customerName],
    ['Assigned to', r.assigneeName || 'Not assigned yet'],
    ['Created', formatDate(r.createdAt)],
    ['Last update', formatDate(r.updatedAt)],
    ['Resolved', formatDate(r.resolvedAt)],
  ];
  $('#r-meta').replaceChildren(...meta.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));

  renderActions(r);
}

function renderActions(r) {
  const box = $('#actions');
  const buttons = (ACTIONS[user.role][r.status] || []).map(([status, label, style]) =>
    el('button', { class: `btn sm ${style}`, type: 'button', text: label, onclick: () => changeStatus(status, label) }));

  const canEdit = (user.role === 'customer' && r.status === 'pending') ||
    (user.role === 'admin' && !['closed', 'cancelled'].includes(r.status));
  if (canEdit) buttons.push(el('button', { class: 'btn sm ghost', type: 'button', text: 'Edit details', onclick: openEdit }));
  if (user.role === 'admin') {
    buttons.push(el('button', { class: 'btn sm danger', type: 'button', text: 'Delete', onclick: removeRequest }));
  }
  box.replaceChildren(...(buttons.length ? buttons : [el('span', { class: 'muted small', text: 'No actions available.' })]));

  const closed = ['closed', 'cancelled'].includes(r.status);
  $('#comment-form').classList.toggle('hidden', closed);
  $('#internal-wrap').classList.toggle('hidden', user.role === 'customer');
  $('#assign-box').classList.toggle('hidden', user.role !== 'admin' || ['resolved', 'closed', 'cancelled'].includes(r.status));
}

async function changeStatus(status, label) {
  // Pressing "Cancel" in the dialog aborts the action.
  const note = window.prompt(`${label}\n\nAdd a short note (optional):`, '');
  if (note === null) return;
  try {
    const { request } = await api.changeStatus(id, status, note || undefined);
    toast(`Status changed to ${STATUS_LABELS[status]}`, 'success');
    renderRequest(request);
    loadHistory();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function removeRequest() {
  if (!window.confirm(`Permanently delete request #${id}? This cannot be undone.`)) return;
  try {
    await api.deleteRequest(id);
    location.href = 'admin.html';
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ---------- edit ----------
const editForm = $('#edit-form');
function openEdit() {
  editForm.elements.title.value = current.title;
  editForm.elements.category.value = current.category;
  editForm.elements.priority.value = current.priority;
  editForm.elements.description.value = current.description;
  editForm.classList.remove('hidden');
  $('#r-description').classList.add('hidden');
}
function closeEdit() {
  clearErrors(editForm);
  editForm.classList.add('hidden');
  $('#r-description').classList.remove('hidden');
}
$('#cancel-edit').addEventListener('click', closeEdit);
editForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors(editForm);
  try {
    const { request } = await api.updateRequest(id, formData(editForm));
    renderRequest(request);
    closeEdit();
    toast('Request updated', 'success');
  } catch (err) {
    showErrors(editForm, err);
  }
});

// ---------- assign (admin) ----------
async function loadEmployees() {
  const { users } = await api.listUsers('employee');
  $('#assignee').replaceChildren(
    el('option', { value: '', text: 'Choose…' }),
    ...users.filter((u) => u.isActive).map((u) => el('option', { value: u.id, text: u.fullName }))
  );
  if (current?.assignedTo) $('#assignee').value = String(current.assignedTo);
}
$('#assign-btn').addEventListener('click', async () => {
  const employeeId = Number($('#assignee').value);
  if (!employeeId) return toast('Choose an employee first', 'error');
  try {
    const { request } = await api.assignRequest(id, employeeId);
    renderRequest(request);
    loadHistory();
    toast('Request assigned', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ---------- comments ----------
async function loadComments() {
  const { comments } = await api.listComments(id);
  $('#comments').replaceChildren(
    ...(comments.length
      ? comments.map((c) =>
          el('div', { class: `comment ${c.isInternal ? 'internal' : ''}` },
            el('div', { class: 'row' },
              el('span', { class: 'who', text: c.authorName }),
              c.authorRole && c.authorRole !== 'customer' ? el('span', { class: 'badge role', text: c.authorRole }) : null,
              c.isInternal ? el('span', { class: 'badge high', text: 'internal' }) : null,
              el('span', { class: 'spacer' }),
              el('span', { class: 'muted small', text: formatDate(c.createdAt) })),
            el('div', { class: 'body', text: c.body })))
      : [el('p', { class: 'muted', text: 'No messages yet.' })])
  );
}

const commentForm = $('#comment-form');
commentForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors(commentForm);
  const data = formData(commentForm);
  try {
    await api.addComment(id, data.body, data.isInternal === 'on');
    commentForm.reset();
    loadComments();
  } catch (err) {
    showErrors(commentForm, err);
  }
});

// ---------- history ----------
async function loadHistory() {
  const { history } = await api.history(id);
  $('#history').replaceChildren(
    ...history.map((h) =>
      el('li', {},
        el('div', {}, h.oldStatus ? `${STATUS_LABELS[h.oldStatus]} → ` : '', el('strong', { text: STATUS_LABELS[h.newStatus] || h.newStatus })),
        h.note ? el('div', { class: 'small', text: h.note }) : null,
        el('div', { class: 'muted small', text: `${h.changedByName || 'System'} · ${formatDate(h.createdAt)}` })))
  );
}

// ---------- load ----------
async function loadAll() {
  try {
    const { request } = await api.getRequest(id);
    renderRequest(request);
    await Promise.all([loadComments(), loadHistory(), user.role === 'admin' ? loadEmployees() : null]);
  } catch (err) {
    $('#r-title').textContent = err.status === 404 ? 'Request not found' : 'Could not load request';
    toast(err.message, 'error');
  }
}

window.addEventListener('sh:notification', (e) => {
  if (e.detail.requestId === id) loadAll();
});

if (!Number.isInteger(id) || id <= 0) {
  $('#r-title').textContent = 'Request not found';
} else {
  loadAll();
}
