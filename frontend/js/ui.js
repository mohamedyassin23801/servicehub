/**
 * Shared UI helpers: safe DOM building, navigation bar, theme, toasts,
 * badges, form error display and the page "guard" that checks the session.
 *
 * XSS safety: all dynamic text is inserted with textContent (never innerHTML),
 * so data typed by users is always displayed as text, never executed.
 */
import { api, ApiError } from './api.js';
import { connectRealtime } from './realtime.js';

// ---------- DOM ----------
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const $ = (sel, root = document) => root.querySelector(sel);

// Inline SVG icons (Lucide icon set, ISC licence – free to use).
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  // ICONS are static strings defined above, never user data.
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

// ---------- theme (stored in the sh_theme preference cookie) ----------
export function currentTheme() {
  const match = document.cookie.match(/(?:^|;\s*)sh_theme=(light|dark)/);
  if (match) return match[1];
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme = currentTheme()) {
  document.documentElement.dataset.theme = theme;
}

async function toggleTheme(button, loggedIn) {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  button.replaceChildren(icon(next === 'dark' ? 'sun' : 'moon'));
  if (loggedIn) {
    try {
      await api.setPreferences({ theme: next }); // server sets the cookie
    } catch {
      /* preference is cosmetic – ignore failures */
    }
  } else {
    document.cookie = `sh_theme=${next}; Max-Age=31536000; Path=/; SameSite=Lax; Secure`;
  }
}

applyTheme();

// ---------- toasts ----------
export function toast(message, type = 'info', ms = 4500) {
  let box = $('#toasts');
  if (!box) {
    box = el('div', { id: 'toasts', 'aria-live': 'polite' });
    document.body.append(box);
  }
  const t = el('div', { class: `toast ${type}`, role: 'status', text: message });
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

// ---------- formatting ----------
export const STATUS_LABELS = {
  pending: 'Pending',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

export const badge = (value, label) => el('span', { class: `badge ${value}`, text: label || STATUS_LABELS[value] || value });

export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function timeAgo(value) {
  const diff = (Date.now() - new Date(value).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return `${Math.floor(diff / 86400)} d ago`;
}

// ---------- forms ----------
export function clearErrors(form) {
  form.querySelectorAll('.error').forEach((e) => (e.textContent = ''));
  form.querySelectorAll('.invalid').forEach((e) => e.classList.remove('invalid'));
  const alert = form.querySelector('.alert');
  if (alert) alert.className = 'alert hidden';
}

export function showErrors(form, err) {
  const alert = form.querySelector('.alert');
  if (err instanceof ApiError && err.details) {
    for (const [field, message] of Object.entries(err.details)) {
      const input = form.elements[field];
      if (input) input.classList.add('invalid');
      const slot = form.querySelector(`[data-error-for="${field}"]`);
      if (slot) slot.textContent = message;
    }
  }
  if (alert) {
    alert.textContent = err.message || 'Something went wrong';
    alert.className = 'alert error';
  } else {
    toast(err.message || 'Something went wrong', 'error');
  }
}

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

// ---------- navigation ----------
const NAV = {
  customer: [
    ['dashboard.html', 'My requests'],
    ['profile.html', 'Profile'],
  ],
  employee: [
    ['dashboard.html', 'My queue'],
    ['profile.html', 'Profile'],
  ],
  admin: [
    ['admin.html', 'Admin dashboard'],
    ['profile.html', 'Profile'],
  ],
};

export function homeFor(user) {
  return user.role === 'admin' ? 'admin.html' : 'dashboard.html';
}

export function renderHeader(user) {
  const header = $('#topbar');
  if (!header) return;
  const here = location.pathname.split('/').pop() || 'index.html';
  const themeBtn = el('button', { class: 'icon-btn', title: 'Toggle theme', 'aria-label': 'Toggle theme' });
  themeBtn.append(icon(currentTheme() === 'dark' ? 'sun' : 'moon'));
  themeBtn.addEventListener('click', () => toggleTheme(themeBtn, Boolean(user)));

  const inner = el('div', { class: 'inner' },
    el('a', { class: 'brand', href: user ? homeFor(user) : 'index.html' },
      el('img', { src: 'assets/logo.svg', alt: '' }), 'ServiceHub'),
    user
      ? el('nav', { class: 'nav' },
          NAV[user.role].map(([href, label]) =>
            el('a', { href, class: here === href || here === href.replace('.html', '') ? 'active' : null, text: label })))
      : null,
    el('div', { class: 'spacer' }),
    user
      ? el('span', { class: 'user-chip' },
          el('span', { class: 'live-dot', id: 'live-dot', title: 'Real-time connection' }), ' ',
          user.fullName, ' · ', el('span', { class: 'badge role', text: user.role }))
      : null,
    themeBtn,
    user
      ? el('button', { class: 'icon-btn', title: 'Log out', 'aria-label': 'Log out', onclick: logout }, icon('logout'))
      : el('a', { class: 'btn sm', href: 'login.html', text: 'Log in' })
  );
  header.replaceChildren(inner);
}

async function logout() {
  try {
    await api.logout();
  } finally {
    location.href = 'login.html';
  }
}

/**
 * Page guard: loads the current user from the session cookie. Redirects to
 * login if not signed in, or home if the role is not allowed on this page.
 * (UI convenience only – the server enforces the same rules on every call.)
 */
export async function requireUser(roles) {
  try {
    const { user } = await api.me();
    if (roles && !roles.includes(user.role)) {
      location.replace(homeFor(user));
      return new Promise(() => {});
    }
    renderHeader(user);
    connectRealtime();
    return user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      location.replace(`login.html?next=${encodeURIComponent(location.pathname.split('/').pop())}`);
      return new Promise(() => {});
    }
    throw err;
  }
}

/** For public pages: shows the header and bounces logged-in users to their home. */
export async function redirectIfLoggedIn() {
  renderHeader(null);
  try {
    const { user } = await api.me();
    location.replace(homeFor(user));
  } catch {
    /* not logged in – stay */
  }
}

/** Only allow redirects to our own pages (prevents open-redirect attacks). */
export function safeNext(fallback) {
  const next = new URLSearchParams(location.search).get('next');
  return next && /^[a-z]+\.html(\?id=\d+)?$/.test(next) ? next : fallback;
}
