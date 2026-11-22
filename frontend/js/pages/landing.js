import { renderHeader } from '../ui.js';
import { api } from '../api.js';

// Show a "Go to dashboard" header if already logged in, otherwise the public header.
api
  .me()
  .then(({ user }) => renderHeader(user))
  .catch(() => renderHeader(null));
