(function () {
  'use strict';
  const container = document.getElementById('finpromAccountNav');
  if (!container) return;

  fetch('/api/auth/session', { cache: 'no-store' })
    .then(function (res) {
      return res.ok ? res.json() : null;
    })
    .then(function (data) {
      if (!data || !data.authenticated || !data.user) {
        const signIn = document.createElement('a');
        signIn.href = '/login?next=' + encodeURIComponent(window.location.pathname + window.location.search);
        signIn.className = 'finprom-nav-acct-link';
        signIn.textContent = 'Sign in';
        container.appendChild(signIn);
        return;
      }

      if (data.user.role === 'admin') {
        const adminLink = document.createElement('a');
        adminLink.href = '/admin';
        adminLink.className = 'finprom-nav-acct-link finprom-nav-admin';
        adminLink.textContent = 'Admin';
        container.appendChild(adminLink);
      }

      const emailSpan = document.createElement('span');
      emailSpan.className = 'finprom-nav-email';
      emailSpan.textContent = data.user.email;
      container.appendChild(emailSpan);

      const signOutBtn = document.createElement('button');
      signOutBtn.type = 'button';
      signOutBtn.className = 'finprom-nav-signout';
      signOutBtn.textContent = 'Sign out';
      signOutBtn.addEventListener('click', function () {
        signOutBtn.disabled = true;
        fetch('/api/auth/session', { method: 'DELETE' }).finally(function () {
          window.location.replace('/login');
        });
      });
      container.appendChild(signOutBtn);
    })
    .catch(function () {});

  const rowLinks = document.querySelectorAll('a.row-link[data-row]');
  if (rowLinks.length > 0) {
    fetch('/finprom/post_links.json')
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (entries) {
        if (!Array.isArray(entries)) return;
        const byRow = new Map();
        for (let i = 0; i < entries.length; i += 1) {
          const item = entries[i];
          if (item && item.row && item.link) {
            byRow.set(String(item.row), item.link);
          }
        }
        rowLinks.forEach(function (anchor) {
          const rowId = anchor.getAttribute('data-row');
          const link = rowId ? byRow.get(rowId) : null;
          if (link) {
            anchor.href = link;
          }
        });
      })
      .catch(function () {});
  }
})();
