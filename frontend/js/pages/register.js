import { api, ApiError } from '../api.js';
import { $, clearErrors, showErrors, formData, redirectIfLoggedIn } from '../ui.js';

redirectIfLoggedIn();

const form = $('#register-form');
const bar = $('#strength-bar');

/** Client-side strength meter (UX only – the server enforces the real policy). */
function score(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

form.elements.password.addEventListener('input', (e) => {
  const s = score(e.target.value);
  const colors = ['var(--danger)', 'var(--danger)', 'var(--warning)', 'var(--warning)', 'var(--success)', 'var(--success)'];
  bar.style.width = `${(s / 5) * 100}%`;
  bar.style.background = colors[s];
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  const { confirm, ...data } = formData(form);
  if (confirm !== data.password) {
    showErrors(form, new ApiError(400, 'VALIDATION_ERROR', 'Some fields are invalid', { confirm: 'Passwords do not match' }));
    return;
  }
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await api.register(data);
    location.href = 'dashboard.html';
  } catch (err) {
    showErrors(form, err);
  } finally {
    button.disabled = false;
  }
});
