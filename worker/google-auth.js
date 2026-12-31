const SESSION_COOKIE = 'aae_session';
const STATE_COOKIE = 'aae_oauth_state';
const SESSION_DAYS = 14;
const DEFAULT_CANONICAL_ORIGIN = 'https://learnaiwithdanny.in';

/** OAuth redirect must match Google Console exactly — do not derive from www vs apex. */
function canonicalOrigin(env) {
	let o =
		env.OAUTH_CANONICAL_ORIGIN?.trim() ||
		env.PUBLIC_SITE_URL?.trim() ||
		DEFAULT_CANONICAL_ORIGIN;
	o = o.replace(/\/$/, '');
	if (!/^https?:\/\//i.test(o)) o = `https://${o}`;
	return o;
}

/** Structured lines for Cloudflare Workers → Logs / Logpush (filter on `auth`). */
function logAuth(event, fields = {}) {
	console.log(
		JSON.stringify({
			auth: true,
			event,
			ts: new Date().toISOString(),
			...fields,
		}),
	);
}

function textEncoder() {
	return new TextEncoder();
}

function b64urlEncode(bytes) {
	let binary = '';
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
	const pad = '='.repeat((4 - (str.length % 4)) % 4);
	const base64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

async function hmacKey(secret) {
	return crypto.subtle.importKey(
		'raw',
		textEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify'],
	);
}

async function signJwt(payload, secret) {
	const header = { alg: 'HS256', typ: 'JWT' };
	const head = b64urlEncode(textEncoder().encode(JSON.stringify(header)));
	const body = b64urlEncode(textEncoder().encode(JSON.stringify(payload)));
	const data = `${head}.${body}`;
	const key = await hmacKey(secret);
	const sig = await crypto.subtle.sign('HMAC', key, textEncoder().encode(data));
	return `${data}.${b64urlEncode(new Uint8Array(sig))}`;
}

async function verifyJwt(token, secret) {
	const parts = token.split('.');
	if (parts.length !== 3) return null;
	const [head, body, sig] = parts;
	const data = `${head}.${body}`;
	const key = await hmacKey(secret);
	const sigBytes = b64urlDecode(sig);
	const ok = await crypto.subtle.verify('HMAC', key, sigBytes, textEncoder().encode(data));
	if (!ok) return null;
	try {
		const json = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
		if (typeof json.exp === 'number' && json.exp * 1000 < Date.now()) return null;
		return json;
	} catch {
		return null;
	}
}

function parseCookies(cookieHeader) {
	const out = {};
	if (!cookieHeader) return out;
	for (const part of cookieHeader.split(';')) {
		const [rawKey, ...rest] = part.trim().split('=');
		if (!rawKey) continue;
		out[rawKey] = decodeURIComponent(rest.join('='));
	}
	return out;
}

function cookie(name, value, { maxAge, httpOnly = true, secure = true, path = '/', sameSite = 'Lax' } = {}) {
	const bits = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
	if (httpOnly) bits.push('HttpOnly');
	if (secure) bits.push('Secure');
	if (maxAge !== undefined) bits.push(`Max-Age=${maxAge}`);
	return bits.join('; ');
}

function clearCookie(name) {
	return cookie(name, '', { maxAge: 0 });
}

function authEnvStatus(env) {
	return {
		hasClientId: Boolean(env.GOOGLE_CLIENT_ID?.trim()),
		hasClientSecret: Boolean(env.GOOGLE_CLIENT_SECRET?.trim()),
		hasSessionSecret: Boolean(env.SESSION_SECRET?.trim()),
	};
}

export function authConfig(env, requestUrl) {
	const clientId = env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
	const sessionSecret = env.SESSION_SECRET?.trim();
	if (!clientId || !clientSecret || !sessionSecret) return null;

	const origin = canonicalOrigin(env);
	const redirectUri = `${origin}/auth/callback`;
	const allowlist = env.AUTH_ALLOWED_EMAILS?.trim()
		? env.AUTH_ALLOWED_EMAILS.split(',')
				.map((e) => e.trim().toLowerCase())
				.filter(Boolean)
		: null;

	return { clientId, clientSecret, sessionSecret, origin, redirectUri, allowlist };
}

function randomState() {
	const bytes = new Uint8Array(24);
	crypto.getRandomValues(bytes);
	return b64urlEncode(bytes);
}

function isEmailAllowed(email, allowlist) {
	if (!allowlist?.length) return true;
	return allowlist.includes(email.toLowerCase());
}

function json(data, init = {}) {
	const headers = new Headers(init.headers);
	headers.set('Content-Type', 'application/json; charset=utf-8');
	headers.set('Cache-Control', 'no-store');
	return new Response(JSON.stringify(data), { ...init, headers });
}

async function exchangeCode(code, config) {
	const body = new URLSearchParams({
		code,
		client_id: config.clientId,
		client_secret: config.clientSecret,
		redirect_uri: config.redirectUri,
		grant_type: 'authorization_code',
	});
	const res = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body,
	});
	if (!res.ok) {
		const err = await res.text();
		throw new Error(`token_exchange_failed:${res.status}:${err.slice(0, 200)}`);
	}
	return res.json();
}

async function fetchGoogleUser(accessToken) {
	const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
		headers: { Authorization: `Bearer ${accessToken}` },
	});
	if (!res.ok) throw new Error(`userinfo_failed:${res.status}`);
	return res.json();
}

async function createSession(user, config) {
	const now = Math.floor(Date.now() / 1000);
	const payload = {
		sub: user.sub,
		email: user.email,
		name: user.name ?? '',
		picture: user.picture ?? '',
		iat: now,
		exp: now + SESSION_DAYS * 86400,
	};
	const token = await signJwt(payload, config.sessionSecret);
	return token;
}

export async function readSession(request, config) {
	const cookies = parseCookies(request.headers.get('Cookie'));
	const token = cookies[SESSION_COOKIE];
	if (!token) return null;
	const payload = await verifyJwt(token, config.sessionSecret);
	if (!payload?.email) return null;
	return {
		sub: payload.sub,
		email: payload.email,
		name: payload.name,
		picture: payload.picture,
	};
}

/** Default off so the book stays public (AdSense / reviewers). Set AUTH_GATE=1 to require sign-in. */
export function isAuthGateEnabled(env, config) {
	if (!config) return false;
	const flag = env.AUTH_GATE?.trim().toLowerCase();
	if (flag === '1' || flag === 'true' || flag === 'on' || flag === 'yes') return true;
	return false;
}

/**
 * @returns {Response | null} Response if handled; null to fall through to static assets.
 */
export async function handleGoogleAuth(request, env) {
	const url = new URL(request.url);
	if (!url.pathname.startsWith('/auth/')) return null;

	const config = authConfig(env, url);
	if (!config) {
		if (url.pathname === '/auth/debug') {
			const status = authEnvStatus(env);
			const origin = canonicalOrigin(env);
			return json({
				configured: false,
				...status,
				redirectUri: `${origin}/auth/callback`,
				hint:
					'Add missing names as Worker **Secrets** (Production), not Build-only vars. Redeploy after save.',
			});
		}
		if (url.pathname === '/auth/session') {
			return json({ authenticated: false, configured: false }, { status: 503 });
		}
		return new Response('Google sign-in is not configured on this deployment.', {
			status: 503,
			headers: { 'Content-Type': 'text/plain; charset=utf-8' },
		});
	}

	if (request.method !== 'GET') {
		return new Response('Method Not Allowed', { status: 405 });
	}

	const returnTo = sanitizeReturnTo(url.searchParams.get('returnTo'), config.origin);

	if (url.pathname === '/auth/debug') {
		return json({
			configured: true,
			redirectUri: config.redirectUri,
			origin: config.origin,
			hint: 'Add redirectUri exactly under Google Cloud → Credentials → OAuth client → Authorized redirect URIs',
		});
	}

	if (url.pathname === '/auth/login') {
		logAuth('login_redirect', { redirect_uri: config.redirectUri });
		const state = randomState();
		const params = new URLSearchParams({
			client_id: config.clientId,
			redirect_uri: config.redirectUri,
			response_type: 'code',
			scope: 'openid email profile',
			state,
			prompt: 'select_account',
			access_type: 'online',
		});
		const headers = new Headers();
		headers.append('Set-Cookie', cookie(STATE_COOKIE, state, { maxAge: 600 }));
		if (returnTo) {
			headers.append('Set-Cookie', cookie('aae_return_to', returnTo, { maxAge: 600, httpOnly: true }));
		}
		headers.set('Location', `https://accounts.google.com/o/oauth2/v2/auth?${params}`);
		return new Response(null, { status: 302, headers });
	}

	if (url.pathname === '/auth/callback') {
		const cookies = parseCookies(request.headers.get('Cookie'));
		const expectedState = cookies[STATE_COOKIE];
		const state = url.searchParams.get('state');
		const code = url.searchParams.get('code');
		const oauthError = url.searchParams.get('error');

		const headers = new Headers();
		headers.append('Set-Cookie', clearCookie(STATE_COOKIE));

		if (oauthError) {
			logAuth('login_oauth_error', { error: oauthError });
			headers.set('Location', `${config.origin}/?auth_error=${encodeURIComponent(oauthError)}`);
			return new Response(null, { status: 302, headers });
		}

		if (!code || !state || !expectedState || state !== expectedState) {
			logAuth('login_invalid_state', {});
			headers.set('Location', `${config.origin}/?auth_error=invalid_state`);
			return new Response(null, { status: 302, headers });
		}

		try {
			const tokenRes = await exchangeCode(code, config);
			const user = await fetchGoogleUser(tokenRes.access_token);
			if (!user?.email || user.email_verified === false) {
				logAuth('login_denied', {
					reason: 'email_not_verified',
					email: user?.email ?? null,
				});
				headers.set('Location', `${config.origin}/?auth_error=email_not_verified`);
				return new Response(null, { status: 302, headers });
			}
			if (!isEmailAllowed(user.email, config.allowlist)) {
				logAuth('login_denied', { reason: 'not_allowed', email: user.email });
				headers.set('Location', `${config.origin}/?auth_error=not_allowed`);
				return new Response(null, { status: 302, headers });
			}

			logAuth('login_success', {
				email: user.email,
				sub: user.sub,
				name: user.name ?? null,
			});

			const session = await createSession(user, config);
			headers.append('Set-Cookie', cookie(SESSION_COOKIE, session, { maxAge: SESSION_DAYS * 86400 }));
			headers.append('Set-Cookie', clearCookie('aae_return_to'));

			const savedReturn = cookies.aae_return_to;
			const dest = sanitizeReturnTo(savedReturn, config.origin) || `${config.origin}/`;
			headers.set('Location', dest);
			return new Response(null, { status: 302, headers });
		} catch (err) {
			logAuth('login_failed', {
				message: err instanceof Error ? err.message.slice(0, 200) : 'unknown',
			});
			headers.set('Location', `${config.origin}/?auth_error=sign_in_failed`);
			return new Response(null, { status: 302, headers });
		}
	}

	if (url.pathname === '/auth/logout') {
		const sessionUser = await readSession(request, config);
		if (sessionUser?.email) {
			logAuth('logout', { email: sessionUser.email, sub: sessionUser.sub });
		}

		const headers = new Headers();
		headers.append('Set-Cookie', clearCookie(SESSION_COOKIE));
		headers.append('Set-Cookie', clearCookie('aae_return_to'));
		const back =
			sanitizeReturnTo(url.searchParams.get('returnTo'), config.origin) || '/';
		headers.set('Location', `${config.origin}${back}`);
		return new Response(null, { status: 302, headers });
	}

	if (url.pathname === '/auth/session') {
		const user = await readSession(request, config);
		if (!user) {
			return json({ authenticated: false, configured: true }, { status: 401 });
		}
		return json({ authenticated: true, configured: true, user });
	}

	return new Response('Not Found', { status: 404 });
}

function sanitizeReturnTo(value, origin) {
	if (!value) return null;
	try {
		const u = new URL(value, origin);
		if (u.origin !== origin) return null;
		if (u.pathname.startsWith('/auth/')) return null;
		return u.pathname + u.search + u.hash;
	} catch {
		return null;
	}
}