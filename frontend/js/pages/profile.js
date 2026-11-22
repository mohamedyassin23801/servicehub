import { api } from '../api.js';
import { $, el, toast, clearErrors, showErrors, formData, formatDate, requireUser, renderHeader } from '../ui.js';

await requireUser();

const profileForm = $('#profile-form');
const passwordForm = $('#password-form');

function fill(user) {
  profileForm.elements.fullName.value = user.fullName;
  profileForm.elements.phone.value = user.phone || '';
  $('#email').value = user.email;
  $('#account-meta').replaceChildren(
    el('dt', { text: 'Role' }), el('dd', { text: user.role }),
    el('dt', { text: 'Member since' }), el('dd', { text: formatDate(user.createdAt) }),
    el('dt', { text: 'Last login' }), el('dd', { text: formatDate(user.lastLoginAt) })
  );
}

const { user } = await api.me();
fill(user);

profileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors(profileForm);
  try {
    const { user: updated } = await api.updateProfile(formData(profileForm));
    fill(updated);
    renderHeader(updated);
    toast('Profile saved', 'success');
  } catch (err) {
    showErrors(profileForm, err);
  }
});

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors(passwordForm);
  try {
    const { message } = await api.changePassword(formData(passwordForm));
    passwordForm.reset();
    toast(message, 'success');
  } catch (err) {
    showErrors(passwordForm, err);
  }
});
