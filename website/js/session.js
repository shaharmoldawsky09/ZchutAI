// Recognizes a signed-in user on every page. Needs the Node server (server/account.js);
// without it, or when signed out, pages look exactly as they do in the HTML.

// The first name, short enough for the header.
export function greeting(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0];
  if (!first) return 'שלום';
  return `שלום, ${first.length > 14 ? `${first.slice(0, 13)}…` : first}`;
}

// apply.html tracks for the segment chosen at sign-up, or null to keep the default.
export function tracksFor(segment) {
  return { reserve: ['A'], family: ['B'], both: ['A', 'B'] }[segment] ?? null;
}

// available is false when the account API can't be reached (static hosting).
async function loadSession() {
  try {
    const res = await fetch('api/account', { cache: 'no-store' });
    if (res.status === 200) return { available: true, user: (await res.json()).user };
    return { available: res.status === 401, user: null };
  } catch (err) {
    console.info('Account server not available:', err.message);
    return { available: false, user: null };
  }
}

// Turns the header's account link into a greeting, adding one on pages that don't have it.
export function showUser(user) {
  if (!document.querySelector('header a[href="account.html"]')) {
    const nav = user && document.querySelector('header nav');
    if (!nav) return;
    const link = Object.assign(document.createElement('a'), { href: 'account.html' });
    link.dataset.added = '';
    nav.append(link);
  }
  document.querySelectorAll('header a[href="account.html"]').forEach((link) => {
    if (!user && 'added' in link.dataset) return link.remove();
    link.dataset.signedOut ??= link.textContent;
    link.textContent = user ? greeting(user.name) : link.dataset.signedOut;
  });
}

export const session = globalThis.document ? loadSession() : Promise.resolve({ available: false, user: null });
session.then(({ user }) => user && showUser(user));

// A page restored by the back button may show who was signed in before.
globalThis.addEventListener?.('pageshow', async (e) => {
  if (!e.persisted) return;
  const { available, user } = await loadSession();
  if (available) showUser(user);
});
