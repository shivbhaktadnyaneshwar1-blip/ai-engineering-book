(function () {
	const path = window.location.pathname.replace(/\/$/, '') || '/';
	if (path === '/privacy' || path === '/about' || path === '/contact') return;

	const barId = 'aae-auth-bar';
	if (document.getElementById(barId)) return;

	const bar = document.createElement('aside');
	bar.id = barId;
	bar.className = 'aae-auth-bar';
	bar.setAttribute('aria-label', 'Sign in');
	bar.innerHTML =
		'<span class="aae-auth-status" data-role="status">Checking sign-in…</span>' +
		'<span class="aae-auth-actions" data-role="actions"></span>';
	document.body.appendChild(bar);

	const statusEl = bar.querySelector('[data-role="status"]');
	const actionsEl = bar.querySelector('[data-role="actions"]');

	const returnTo = encodeURIComponent(
		window.location.pathname + window.location.search + window.location.hash,
	);

	function showLogin(configured) {
		statusEl.textContent = configured
			? 'Optional sign-in — the book stays free to read.'
			: 'Sign-in not enabled on this host.';
		actionsEl.innerHTML = configured
			? '<a class="aae-auth-btn" href="/auth/login?returnTo=' +
				returnTo +
				'">Sign in with Google</a>'
			: '';
	}

	function showUser(user) {
		const label = user.name || user.email;
		statusEl.textContent = 'Signed in as ' + label;
		actionsEl.innerHTML =
			'<a class="aae-auth-link" href="/auth/logout?returnTo=' +
			returnTo +
			'">Sign out</a>';
	}

	fetch('/auth/session', { credentials: 'same-origin' })
		.then(function (res) {
			return res.json().catch(function () {
				return { authenticated: false, configured: false };
			});
		})
		.then(function (data) {
			if (data.authenticated && data.user) {
				showUser(data.user);
				return;
			}
			showLogin(data.configured !== false);
		})
		.catch(function () {
			showLogin(false);
		});
})();