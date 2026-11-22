import { api } from '../api.js';
import { $, clearErrors, showErrors, formData, redirectIfLoggedIn, homeFor, safeNext } from '../ui.js';

redirectIfLoggedIn();

const form = $('#login-form');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const { user } = await api.login(formData(form));
    location.href = safeNext(homeFor(user));
  } catch (err) {
    showErrors(form, err);
    form.elements.password.value = '';
  } finally {
    button.disabled = false;
  }
});
