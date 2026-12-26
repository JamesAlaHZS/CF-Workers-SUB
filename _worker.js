import { connect } from 'cloudflare:sockets';

// 部署完成后在网址后面加上这个，获取自建节点和机场聚合节点，/?token=auto或/auto或

let mytoken = 'auto';
let guestToken = ''; //可以随便取，或者uuid生成，https://1024tools.com/uuid
let BotToken = ''; //可以为空，或者@BotFather中输入/start，/newbot，并关注机器人
let ChatID = ''; //可以为空，或者@userinfobot中获取，/start
let TG = 0; //小白勿动， 开发者专用，1 为推送所有的访问信息，0 为不推送订阅转换后端的访问信息与异常访问
let FileName = 'CF-Workers-SUB';
let SUBUpdateTime = 6; //自定义订阅更新时间，单位小时

//节点链接 + 订阅链接
const defaultLinks = `
https://raw.githubusercontent.com/mfuu/v2ray/master/v2ray
`;

const upstreamTimeoutMs = 6000;
let subConverter = "subapi.473807.xyz"; //在线订阅转换后端，目前使用CM的订阅转换功能。支持自建psub 可自行搭建https://github.com/bulianglin/psub
let subConfig = "https://raw.githubusercontent.com/cmliu/ACL4SSR/main/Clash/config/ACL4SSR_Online_MultiCountry.ini"; //订阅配置文件
let subProtocol = 'https';

export default {
	async fetch(request, env, ctx) {
		const userAgentHeader = request.headers.get('User-Agent');
		const userAgent = userAgentHeader ? userAgentHeader.toLowerCase() : "null";
		const url = new URL(request.url);
		const token = url.searchParams.get('token');
		mytoken = env.TOKEN || mytoken;
		BotToken = env.TGTOKEN || BotToken;
		ChatID = env.TGID || ChatID;
		TG = env.TG || TG;
		subConverter = env.SUBAPI || subConverter;
		if (subConverter.includes("http://")) {
			subConverter = subConverter.split("//")[1];
			subProtocol = 'http';
		} else {
			subConverter = subConverter.split("//")[1] || subConverter;
		}
		subConfig = env.SUBCONFIG || subConfig;
		FileName = env.SUBNAME || FileName;

		const currentDate = new Date();
		currentDate.setHours(0, 0, 0, 0);
		const timeTemp = Math.ceil(currentDate.getTime() / 1000);
		const fakeToken = await MD5MD5(`${mytoken}${timeTemp}`);
		guestToken = env.GUESTTOKEN || env.GUEST || guestToken;
		if (!guestToken) guestToken = await MD5MD5(mytoken);
		if (guestToken === mytoken) guestToken = await MD5MD5(mytoken);
		const 访客订阅 = guestToken;
		const guestConversion = await MD5MD5('guest-conversion:' + fakeToken);
		const guestRequest = token === 访客订阅 || token === guestConversion;
		const admin = !guestRequest && (token === mytoken || url.pathname === '/' + mytoken);
		if (url.searchParams.has('guestSources')) {
			if (!admin || url.pathname !== '/' + mytoken || request.headers.get('Origin') !== url.origin)
				return new Response('Forbidden',{status:403});
			return saveGuestSources(request,env);
		}
		if (url.searchParams.has('routing')) return routingResponse(request,env,url,mytoken,guestToken);
		//console.log(`${fakeUserID}\n${fakeHostName}`); // 打印fakeID

		SUBUpdateTime = env.SUBUPTIME || SUBUpdateTime;

		if (!([mytoken, fakeToken, guestConversion, 访客订阅].includes(token) || url.pathname == ("/" + mytoken) || url.pathname.includes("/" + mytoken + "?"))) {
			if (TG == 1 && url.pathname !== "/" && url.pathname !== "/favicon.ico") await sendMessage(`#异常访问 ${FileName}`, request.headers.get('CF-Connecting-IP'), `UA: ${userAgent}</tg-spoiler>\n域名: ${url.hostname}\n<tg-spoiler>入口: ${url.pathname + url.search}</tg-spoiler>`);
			if (env.URL302) return Response.redirect(env.URL302, 302);
			else if (env.URL) return await proxyURL(env.URL, url);
			else return new Response(await nginx(), {
				status: 200,
				headers: {
					'Content-Type': 'text/html; charset=UTF-8',
				},
			});
		} else {
			// 订阅获取接口由 Worker 代为请求，避免前端跨域 fetch 失败。
			if (url.searchParams.has('fetchSubscription')) {
				if (!admin) return new Response('Forbidden',{status:403});
				const requestedUrl = url.searchParams.get('fetchSubscription') || '';
				let targetUrl;
				try {
					targetUrl = new URL(requestedUrl);
				} catch {
					return new Response('订阅链接无效', {
						status: 400,
						headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
					});
				}

				const isAllowedSubscriptionUrl = (candidate) => {
					if (!['http:', 'https:'].includes(candidate.protocol)) return false;
					const hostname = candidate.hostname.toLowerCase().replace(/^\[|\]$/g, '');
					if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) return false;

					const octets = hostname.split('.');
					const isIPv4 = octets.length === 4 && octets.every(part => /^\d+$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
					if (isIPv4) {
						const [first, second] = octets.map(Number);
						if (first === 0 || first === 10 || first === 127 || first >= 224 ||
							(first === 169 && second === 254) ||
							(first === 172 && second >= 16 && second <= 31) ||
							(first === 192 && second === 168) ||
							(first === 100 && second >= 64 && second <= 127)) return false;
					}
					if (hostname.includes(':') && /^(::|::1|fc|fd|fe80:|ff|::ffff:)/i.test(hostname)) return false;
					return true;
				};

				if (!isAllowedSubscriptionUrl(targetUrl)) {
					return new Response('订阅链接地址不允许访问', {
						status: 400,
						headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
					});
				}

				try {
					let subscriptionResponse;
					for (let redirectCount = 0; redirectCount <= 5; redirectCount++) {
						subscriptionResponse = await fetch(targetUrl.toString(), {
							method: 'GET',
							redirect: 'manual',
							headers: {
								'Accept': 'text/plain, application/yaml, application/x-yaml, */*',
								'User-Agent': 'Mozilla/5.0 (compatible; CF-Workers-SUB/1.0)'
							}
						});
						if (![301, 302, 303, 307, 308].includes(subscriptionResponse.status)) break;

						const location = subscriptionResponse.headers.get('Location');
						if (!location) break;
						if (redirectCount === 5) {
							return new Response('订阅链接重定向次数过多', {
								status: 502,
								headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
							});
						}
						targetUrl = new URL(location, targetUrl);
						if (!isAllowedSubscriptionUrl(targetUrl)) {
							return new Response('订阅链接重定向地址不允许访问', {
								status: 400,
								headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
							});
						}
					}

					const subscriptionContent = await subscriptionResponse.text();
					return new Response(subscriptionContent, {
						status: subscriptionResponse.status,
						headers: {
							'Content-Type': subscriptionResponse.headers.get('Content-Type') || 'text/plain; charset=utf-8',
							'Cache-Control': 'no-store'
						}
					});
				} catch (error) {
					console.error('获取订阅内容失败:', error);
					return new Response('获取订阅内容失败: ' + error.message, {
						status: 502,
						headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
					});
				}
			}

			let configuredLinks;
			if (env.KV) {
				await 迁移地址列表(env, 'LINK.txt');
				if (admin && userAgent.includes('mozilla') && !url.search && url.pathname==='/'+mytoken) {
					await sendMessage(`#编辑订阅 ${FileName}`, request.headers.get('CF-Connecting-IP'), `UA: ${userAgentHeader}</tg-spoiler>\n域名: ${url.hostname}\n<tg-spoiler>入口: ${url.pathname + url.search}</tg-spoiler>`);
					if (request.method === 'POST' && request.headers.get('Origin') && request.headers.get('Origin') !== url.origin) return new Response('Forbidden',{status:403});
					return await KV(request, env, 'LINK.txt', 访客订阅);
				}
				configuredLinks = await env.KV.get('LINK.txt') ?? defaultLinks;
			} else {
				configuredLinks = `${env.LINK ?? defaultLinks}\n${env.LINKSUB ?? ''}`;
			}
			if (url.searchParams.has('sourceStatus')) {
				if (!admin || url.pathname !== '/' + mytoken || request.method !== 'GET') return new Response('Forbidden', {status:403});
				const checks = configuredLinks.split(/\r?\n/).map((text,i) => ({line:i+1,link:text.trim()}))
					.filter(row => /^https?:\/\//i.test(row.link));
				const results = await Promise.all(checks.map(async ({line,link}) => {
					const [nodes,,,statuses] = await getSUB([link], new Request(url.origin), 'v2rayn', 'v2rayN/7.25.6', true);
					return {line,count:nodes.length,status:statuses[0] || 0};
				}));
				return Response.json(results,{headers:{'Cache-Control':'no-store'}});
			}
			const 重新汇总所有链接 = guestRequest
				? (await guestRows(env,configuredLinks)).filter(row=>row.enabled).map(row=>row.link)
				: await ADD(configuredLinks);
			let 自建节点 = "";
			let 订阅链接 = "";
			for (let x of 重新汇总所有链接) {
				if (x.toLowerCase().startsWith('http')) {
					订阅链接 += x + '\n';
				} else {
					自建节点 += x + '\n';
				}
			}
			ctx.waitUntil(sendMessage(`#获取订阅 ${FileName}`, request.headers.get('CF-Connecting-IP'), `UA: ${userAgentHeader}</tg-spoiler>\n域名: ${url.hostname}\n<tg-spoiler>入口: ${url.pathname + url.search}</tg-spoiler>`)
				.catch(() => console.warn('subscription notification failed')));

			const format = (token === fakeToken || token === guestConversion) ? 'base64' : subscriptionFormat(url.searchParams, userAgent);
			const native = format === 'clash' || format === 'singbox';
			const sources = (await ADD(订阅链接)).filter(Boolean);
			const localNodes = 自建节点.split('\n');
			const warp = !guestRequest && env.WARP ? (await ADD(env.WARP)).filter(Boolean) : [];
			if (native) {
				for (const entry of warp) {
					if (/^https?:\/\//i.test(entry)) sources.push(entry);
					else localNodes.push(entry);
				}
			}
			const [upstreamNodes, formattedSources, failedSources] = sources.length
				? await getSUB([...new Set(sources)], request, 'v2rayn', native ? 'v2rayN/7.25.6' : userAgentHeader, native)
				: [[], [], 0];
			const nodes = [...new Set([...localNodes, ...upstreamNodes].map(node => node.trim()).filter(Boolean))];
			const headers = new Headers({ 'Profile-Update-Interval': String(SUBUpdateTime), 'Cache-Control': 'no-store' });
			if (format === 'base64') {
				if (failedSources) headers.set('X-Subscription-Failed-Sources', String(failedSources));
				headers.set('Content-Type', 'text/plain; charset=utf-8');
				return new Response(encodeSubscriptionBase64(nodes.join('\n')), {headers});
			}
			if (native) {
				return nativeSubscription(nodes, format, url.searchParams.get('sb-version'), userAgent,
					{formatted: formattedSources.length, failed: failedSources}, headers);
			}
			const conversionToken = guestRequest ? guestConversion : fakeToken;
			const source = `${url.origin}/${await MD5MD5(conversionToken)}?token=${conversionToken}`;
			const upstreamUrls = [source, ...formattedSources, ...warp];
			return externalSubscription(format, upstreamUrls, headers);
		}
	}
};

function subscriptionFormat(query, userAgent) {
	for (const [format, aliases] of [
		['base64', ['b64', 'base64']], ['clash', ['clash']], ['singbox', ['sb', 'singbox']],
		['surge', ['surge']], ['quanx', ['quanx']], ['loon', ['loon']],
	]) {
		if (aliases.some(alias => query.has(alias))) return format;
	}
	if (/subconverter|nekobox|cf-workers-sub/.test(userAgent)) return 'base64';
	if (/clash|mihomo/.test(userAgent)) return 'clash';
	if (/sing-?box/.test(userAgent)) return 'singbox';
	if (/quantumult(?:%20| )x/.test(userAgent)) return 'quanx';
	return /surge|loon/.exec(userAgent)?.[0] ?? 'base64';
}

function encodeSubscriptionBase64(text) {
	const bytes = new TextEncoder().encode(text);
	let binary = '';
	for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
	return btoa(binary);
}

async function externalSubscription(format, sources, headers) {
	try {
		const url = new URL('/sub', `${subProtocol}://${subConverter}`);
		url.search = new URLSearchParams({target: format, url: sources.join('|'), config: subConfig,
			insert: 'false', emoji: 'true', list: 'false', tfo: 'false', scv: 'true', fdn: 'false', sort: 'false', new_name: 'true'});
		if (format === 'surge') url.searchParams.set('ver', '4');
		if (format === 'quanx') url.searchParams.set('udp', 'true');
		const response = await fetch(url.toString(), {signal: AbortSignal.timeout(12000)});
		if (!response.ok) return Response.json({error: `${format} converter HTTP ${response.status}`}, {status: 502, headers});
		const content = await response.text();
		const expected = format === 'quanx' ? /^\s*\[server_local\]|^\s*(?:shadowsocks|vmess|trojan|http|socks5)\s*=/mi : /^\s*\[proxy\]/mi;
		if (!expected.test(content)) return Response.json({error: `${format} converter returned an unexpected format`}, {status: 502, headers});
		headers.set('Content-Type', 'text/plain; charset=utf-8');
		headers.set('Content-Disposition', `attachment; filename*=utf-8''${encodeURIComponent(FileName)}`);
		return new Response(content, {headers});
	} catch (error) {
		const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
		return Response.json({error: `${format} converter ${timedOut ? 'timed out' : 'could not be reached'}`},
			{status: timedOut ? 504 : 502, headers});
	}
}

function decodeBase64Bytes(value) {
	const normal = value.replace(/[\s=]+$/g, '').replace(/-/g, '+').replace(/_/g, '/');
	return Uint8Array.from(atob(normal), char => char.charCodeAt(0));
}

function queryValue(query, ...keys) {
	return keys.map(key => query.get(key)).find(value => value !== null && value !== '') || undefined;
}

function checkNode(condition, reason) {
	if (!condition) throw new Error(reason);
}

function certificatePin(value) {
	const hex = value.replace(/:/g, '');
	const bytes = /^[\da-f]{64}$/i.test(hex)
		? Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16)) : decodeBase64Bytes(value);
	checkNode(bytes.length === 32, 'Invalid certificate pin');
	return {hex: Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''), base64: btoa(String.fromCharCode(...bytes))};
}

function readEch(value, serverName) {
	if (!value) return;
	const dynamic = /^(?:([^+]+)\+)?(https:\/\/.+)$/i.exec(value);
	if (dynamic) {
		const resolver = new URL(dynamic[2]);
		checkNode(!resolver.username && !resolver.password && !resolver.search && !resolver.hash, 'Unsupported ECH resolver');
		return {name: dynamic[1] || serverName, resolver};
	}
	checkNode(!value.includes('://'), 'Unsupported ECH resolver');
	const config = value.replace(/-----BEGIN ECH CONFIGS-----|-----END ECH CONFIGS-----|\s/g, '');
	return {config: btoa(String.fromCharCode(...decodeBase64Bytes(config)))};
}

function parseSubscriptionNode(line, type) {
	const text = value => new TextDecoder().decode(decodeBase64Bytes(value));
	let query, server, port, name, username, password, method, vmess;
	if (type === 'vmess') {
		vmess = JSON.parse(text(line.slice(8).split('#', 1)[0]));
		({add: server, port, ps: name, id: username} = vmess);
		query = new URLSearchParams(Object.entries({type: vmess.net, path: vmess.path, host: vmess.host,
			security: vmess.tls, sni: vmess.sni, alpn: vmess.alpn, fp: vmess.fp, ech: vmess.ech})
			.filter(([, value]) => value !== undefined && value !== null));
		checkNode(!vmess.type || vmess.type === 'none', 'Unsupported VMess header');
	} else {
		let authorityPorts;
		if (type === 'hysteria2') {
			line = line.replace(/^(hysteria2|hy2):\/\/([^/?#]+):([\d,-]*[-,][\d,-]*)(?=[/?#]|$)/i, (_, scheme, authority, ports) => {
				authorityPorts = ports;
				return `${scheme}://${authority}`;
			});
		}
		if (type === 'ss') {
			const [authority, suffix = ''] = /^ss:\/\/([^/?#]+)(.*)$/i.exec(line)?.slice(1) ?? [];
			checkNode(authority, 'Invalid Shadowsocks URI');
			const endpoint = authority.lastIndexOf('@');
			const parts = endpoint === -1 ? text(authority) : authority;
			const at = parts.lastIndexOf('@');
			checkNode(at !== -1, 'Invalid Shadowsocks endpoint');
			const userInfo = parts.slice(0, at);
			const credentials = endpoint !== -1 && !userInfo.includes(':') ? text(userInfo) : userInfo;
			const colon = credentials.indexOf(':');
			checkNode(colon > 0, 'Invalid Shadowsocks credentials');
			method = decodeURIComponent(credentials.slice(0, colon));
			password = endpoint !== -1 && userInfo.includes(':') ? decodeURIComponent(credentials.slice(colon + 1)) : credentials.slice(colon + 1);
			line = `ss://${parts.slice(at + 1)}${suffix}`;
		}
		const parsed = new URL(line);
		query = parsed.searchParams;
		if (authorityPorts && !query.has('mport')) query.set('mport', authorityPorts);
		server = parsed.hostname.replace(/^\[|\]$/g, '');
		port = parsed.port || (parsed.protocol === 'http:' ? 80 : ({socks5: 1080, ss: 8388}[type] ?? 443));
		name = decodeURIComponent(parsed.hash.slice(1));
		username = decodeURIComponent(parsed.username);
		password ??= decodeURIComponent(parsed.password);
	}
	port = Number(port);
	checkNode(server && Number.isInteger(port) && port >= 1 && port <= 65535, 'Invalid node endpoint');
	return {query, server, port, name, username, password, method, vmess};
}

function subscriptionTransport(query, target) {
	const network = queryValue(query, 'type', 'network');
	const host = queryValue(query, 'host');
	const path = queryValue(query, 'path') ?? '/';
	if (!network || ['tcp', 'raw', 'none'].includes(network)) {
		checkNode(!queryValue(query, 'headerType') || query.get('headerType') === 'none', 'Unsupported TCP header type');
		return {};
	}
	if (network === 'ws') {
		const earlyData = Number(queryValue(query, 'ed') ?? new URL(path, 'https://local.invalid').searchParams.get('ed'));
		const wsPath = earlyData ? path.replace(/([?&])ed=\d+(&|$)/, (_, prefix, suffix) => suffix ? prefix : '') : path;
		const headers = host ? {Host: host} : undefined;
		return target === 'clash'
			? {network, 'ws-opts': {path: wsPath, headers, 'max-early-data': earlyData || undefined, 'early-data-header-name': earlyData ? 'Sec-WebSocket-Protocol' : undefined}}
			: {transport: {type: 'ws', path: wsPath, headers, max_early_data: earlyData || undefined, early_data_header_name: earlyData ? 'Sec-WebSocket-Protocol' : undefined}};
	}
	if (network === 'grpc') {
		const service = queryValue(query, 'serviceName') ?? '';
		return target === 'clash' ? {network, 'grpc-opts': {'grpc-service-name': service}} : {transport: {type: 'grpc', service_name: service}};
	}
	throw new Error(`Unsupported transport: ${/^[a-z0-9-]{1,20}$/i.test(network) ? network : 'unknown'}`);
}

function convertSubscriptionNode(line, type, target, allowCertificatePin, addEchResolver) {
	const node = parseSubscriptionNode(line, type);
	const {query: q, server, port, username, password, method, vmess} = node;
	const v = (...keys) => queryValue(q, ...keys);
	const flag = (...keys) => /^(?:true|1)$/i.test(v(...keys) ?? '');
	const clash = target === 'clash';
	const out = clash ? {type, server, port, udp: true} : {type: type === 'ss' ? 'shadowsocks' : type === 'socks5' ? 'socks' : type, server, server_port: port};
	const tlsMode = v('security', 'tls');
	checkNode(!tlsMode || ['none', 'tls', 'reality'].includes(tlsMode), 'Unsupported TLS mode');
	const reality = tlsMode === 'reality';
	const tls = reality || tlsMode === 'tls' || ['hysteria2', 'tuic', 'anytls', 'trojan'].includes(type) || /^https:\/\//i.test(line);
	if (tls) {
		const name = v('sni', 'servername', 'peer', 'serverName');
		const alpn = v('alpn')?.split(',');
		const insecure = flag('insecure', 'allowInsecure', 'allow_insecure');
		const fingerprint = v('fp') ?? (reality ? 'chrome' : undefined);
		const rawPin = v('pinSHA256');
		checkNode(!rawPin || clash || allowCertificatePin, 'sing-box 1.15+ required for certificate pinning');
		const pin = rawPin ? certificatePin(rawPin) : undefined;
		const publicKey = reality ? v('pbk', 'publicKey') : undefined;
		checkNode(!reality || publicKey, 'Missing REALITY public key');
		const ech = v('ech') ? readEch(v('ech'), name ?? server) : undefined;
		if (ech?.resolver) addEchResolver(ech.name, ech.resolver);
		if (clash) {
			if (['vless', 'vmess', 'http', 'socks5'].includes(type)) out.tls = true;
			out[type === 'vless' || type === 'vmess' ? 'servername' : 'sni'] = name;
			Object.assign(out, {alpn, 'skip-cert-verify': insecure, 'client-fingerprint': fingerprint, fingerprint: pin?.hex});
			if (reality) out['reality-opts'] = {'public-key': publicKey, 'short-id': v('sid') ?? ''};
			if (ech) out['ech-opts'] = {enable: true, config: ech.config, 'query-server-name': ech.name};
		} else {
			out.tls = {enabled: true, server_name: name, alpn, insecure, certificate_sha256: pin ? [pin.base64] : undefined};
			if (fingerprint) out.tls.utls = {enabled: true, fingerprint};
			if (reality) out.tls.reality = {enabled: true, public_key: publicKey, short_id: v('sid') ?? ''};
			if (ech) out.tls.ech = {enabled: true, query_server_name: ech.name,
				config: ech.config ? ['-----BEGIN ECH CONFIGS-----', ...(ech.config.match(/.{1,64}/g) ?? []), '-----END ECH CONFIGS-----'] : undefined};
		}
	}

	if (type === 'vless' || type === 'vmess') {
		checkNode(username, `Missing ${type} UUID`);
		out.uuid = username;
		Object.assign(out, subscriptionTransport(q, target));
		if (type === 'vless') {
			if (v('flow') !== 'none') out.flow = v('flow');
			const encryption = v('encryption');
			if (encryption && encryption !== 'none') {
				checkNode(clash, 'Unsupported VLESS encryption');
				out.encryption = encryption;
			}
			out[clash ? 'packet-encoding' : 'packet_encoding'] = v('packetEncoding', 'packet-encoding');
		} else {
			out[clash ? 'alterId' : 'alter_id'] = Number(vmess.aid || 0);
			out[clash ? 'cipher' : 'security'] = vmess.scy || 'auto';
		}
	} else if (type === 'ss') {
		checkNode(method && password, 'Missing Shadowsocks credentials');
		out[clash ? 'cipher' : 'method'] = method;
		out.password = password;
		const plugin = v('plugin');
		if (plugin) {
			const [name, ...options] = plugin.split(';');
			checkNode(['obfs-local', 'simple-obfs', 'v2ray-plugin'].includes(name), 'Unsupported Shadowsocks plugin');
			out.plugin = name === 'v2ray-plugin' ? name : clash ? 'obfs' : 'obfs-local';
			out[clash ? 'plugin-opts' : 'plugin_opts'] = clash
				? Object.fromEntries(options.map(option => {
					const [key, ...value] = option.split('=');
					return [{obfs: 'mode', 'obfs-host': 'host'}[key] ?? key, value.length ? value.join('=') : true];
				}))
				: options.join(';');
		}
	} else if (type === 'hysteria2') {
		out.password = password ? `${username}:${password}` : username || v('auth') || '';
		const ports = v('mport', 'ports');
		if (ports) {
			const ranges = ports.split(',').map(range => range.split(/[:-]/).map(Number));
			checkNode(ranges.every(range => {
				const [start, end = start] = range;
				return range.length <= 2 && Number.isInteger(start) && Number.isInteger(end) && start > 0 && end <= 65535 && end >= start;
			}), 'Invalid Hysteria2 port range');
			if (clash) out.ports = ranges.map(([a, b]) => b === undefined ? String(a) : `${a}-${b}`).join(',');
			else { delete out.server_port; out.server_ports = ranges.map(([a, b = a]) => `${a}:${b}`); }
		}
		if (v('obfs')) {
			const mask = v('obfs-password', 'obfsPassword');
			checkNode(mask, 'Missing Hysteria2 obfuscation password');
			if (clash) Object.assign(out, {obfs: v('obfs'), 'obfs-password': mask});
			else out.obfs = {type: v('obfs'), password: mask};
		}
	} else if (type === 'tuic') {
		checkNode(username && password, 'Missing TUIC v5 credentials');
		Object.assign(out, {uuid: username, password});
		out[clash ? 'congestion-controller' : 'congestion_control'] = v('congestion_control', 'congestion-controller');
		out[clash ? 'udp-relay-mode' : 'udp_relay_mode'] = v('udp_relay_mode', 'udp-relay-mode');
	} else if (type === 'http' || type === 'socks5') {
		Object.assign(out, {username: username || undefined, password: password || undefined});
	} else {
		checkNode(username || password, `Missing ${type} password`);
		out.password = username || password;
		if (type === 'trojan') Object.assign(out, subscriptionTransport(q, target));
	}
	return {node: out, name: node.name || `${type}-${server}:${port}`};
}

function nativeSubscription(lines, format, requestedVersion, userAgent, upstream, headers) {
	const nodes = [];
	const names = new Set(['PROXY', 'DIRECT', 'REJECT', 'PASS', 'proxy', 'direct']);
	const warnings = new Map();
	const dns = new Map();
	const version = /(?:^|sing-?box[\s\/]+)v?(\d+)\.(\d+)/i.exec(requestedVersion ?? userAgent);
	const allowCertificatePin = version && (Number(version[1]) > 1 || Number(version[1]) === 1 && Number(version[2]) >= 15);
	for (const line of lines) {
		if (line.startsWith('#')) continue;
		const protocol = /^([a-z\d+.-]{1,28}):\/\//i.exec(line)?.[1].toLowerCase() ?? 'unknown';
		const type = ({hy2: 'hysteria2', https: 'http', socks: 'socks5'})[protocol] ?? protocol;
		try {
			checkNode(['vless', 'vmess', 'ss', 'hysteria2', 'anytls', 'tuic', 'trojan', 'http', 'socks5'].includes(type), `Unsupported protocol: ${type}`);
			const {node, name} = convertSubscriptionNode(line, type, format, allowCertificatePin, (key, resolver) => {
				checkNode(!dns.has(key) || dns.get(key).href === resolver.href, 'Conflicting ECH resolvers');
				dns.set(key, resolver);
			});
			let unique = name;
			for (let i = 2; names.has(unique); i++) unique = `${name} (${i})`;
			names.add(unique);
			node[format === 'clash' ? 'name' : 'tag'] = unique;
			nodes.push(node);
		} catch (error) {
			const reason = error instanceof SyntaxError || error instanceof TypeError || error instanceof URIError || error.name === 'InvalidCharacterError'
				? `Invalid ${type} node` : error.message;
			warnings.set(reason, (warnings.get(reason) ?? 0) + 1);
		}
	}
	headerStats(headers, nodes.length, warnings, upstream);
	if (!nodes.length) return Response.json({error: 'No nodes could be converted', format, skipped: Object.fromEntries(warnings), upstream},
		{status: upstream.failed ? 502 : 422, headers});
	if (format === 'clash') {
		const yaml = ['mixed-port: 7890', 'allow-lan: false', 'mode: rule'];
		if (dns.size) yaml.push(`dns: ${JSON.stringify({enable: true, nameserver: ['system'], 'nameserver-policy': Object.fromEntries([...dns].map(([name, resolver]) => [name, [resolver.href]]))})}`);
		yaml.push('proxies:', ...nodes.map(node => `  - ${JSON.stringify(node)}`), 'proxy-groups:',
			`  - ${JSON.stringify({name: 'PROXY', type: 'select', proxies: nodes.map(node => node.name)})}`, 'rules:', '  - MATCH,PROXY');
		headers.set('Content-Type', 'application/yaml; charset=utf-8');
		headers.set('Content-Disposition', 'attachment; filename="subscription.yaml"');
		return new Response(yaml.join('\n') + '\n', {headers});
	}
	const servers = [{type: 'local', tag: 'local'}];
	const rules = [];
	for (const [name, resolver] of dns) {
		const tag = `ech-${servers.length}`;
		servers.push({type: 'https', tag, server: resolver.hostname.replace(/^\[|\]$/g, ''), server_port: Number(resolver.port || 443),
			path: resolver.pathname, domain_resolver: 'local'});
		rules.push({domain: [name], query_type: ['HTTPS'], action: 'route', server: tag});
	}
	const config = {log: {level: 'warn'}, dns: {servers, rules, final: 'local'},
		inbounds: [{type: 'mixed', tag: 'mixed', listen: '127.0.0.1', listen_port: 1080}],
		outbounds: [{type: 'selector', tag: 'proxy', outbounds: nodes.map(node => node.tag)}, ...nodes, {type: 'direct', tag: 'direct'}],
		route: {final: 'proxy', default_domain_resolver: 'local'}};
	headers.set('Content-Type', 'application/json; charset=utf-8');
	headers.set('Content-Disposition', 'attachment; filename="subscription.json"');
	return new Response(JSON.stringify(config, null, 2) + '\n', {headers});
}

function headerStats(headers, converted, warnings, upstream) {
	const details = [...warnings].map(([reason, count]) => `${reason}: ${count}`);
	if (upstream.failed) details.push(`Upstream fetch failures: ${upstream.failed}`);
	if (upstream.formatted) details.push(`Upstreams without URI lists: ${upstream.formatted}`);
	headers.set('X-Subscription-Converted', String(converted));
	headers.set('X-Subscription-Skipped', String([...warnings.values()].reduce((total, count) => total + count, 0)));
	if (details.length) headers.set('X-Subscription-Warnings', details.join('; ').slice(0, 1024));
}

async function ADD(envadd) {
	var addtext = envadd.replace(/[	"'|\r\n]+/g, '\n').replace(/\n+/g, '\n');	// 替换为换行
	//console.log(addtext);
	if (addtext.charAt(0) == '\n') addtext = addtext.slice(1);
	if (addtext.charAt(addtext.length - 1) == '\n') addtext = addtext.slice(0, addtext.length - 1);
	const add = addtext.split('\n');
	//console.log(add);
	return add;
}

async function nginx() {
	const text = `
	<!DOCTYPE html>
	<html>
	<head>
	<title>Welcome to nginx!</title>
	<style>
		body {
			width: 35em;
			margin: 0 auto;
			font-family: Tahoma, Verdana, Arial, sans-serif;
		}
	</style>
	</head>
	<body>
	<h1>Welcome to nginx!</h1>
	<p>If you see this page, the nginx web server is successfully installed and
	working. Further configuration is required.</p>
	
	<p>For online documentation and support please refer to
	<a href="http://nginx.org/">nginx.org</a>.<br/>
	Commercial support is available at
	<a href="http://nginx.com/">nginx.com</a>.</p>
	
	<p><em>Thank you for using nginx.</em></p>
	
					</body>
	</html>
	`
	return text;
}

async function sendMessage(type, ip, add_data = "") {
	if (BotToken !== '' && ChatID !== '') {
		let msg = "";
		const response = await fetch(`http://ip-api.com/json/${ip}?lang=zh-CN`);
		if (response.status == 200) {
			const ipInfo = await response.json();
			msg = `${type}\nIP: ${ip}\n国家: ${ipInfo.country}\n<tg-spoiler>城市: ${ipInfo.city}\n组织: ${ipInfo.org}\nASN: ${ipInfo.as}\n${add_data}`;
		} else {
			msg = `${type}\nIP: ${ip}\n<tg-spoiler>${add_data}`;
		}

		let url = "https://api.telegram.org/bot" + BotToken + "/sendMessage?chat_id=" + ChatID + "&parse_mode=HTML&text=" + encodeURIComponent(msg);
		return fetch(url, {
			method: 'get',
			headers: {
				'Accept': 'text/html,application/xhtml+xml,application/xml;',
				'Accept-Encoding': 'gzip, deflate, br',
				'User-Agent': 'Mozilla/5.0 Chrome/90.0.4430.72'
			}
		});
	}
}

async function MD5MD5(text) {
	const encoder = new TextEncoder();

	const firstPass = await crypto.subtle.digest('MD5', encoder.encode(text));
	const firstPassArray = Array.from(new Uint8Array(firstPass));
	const firstHex = firstPassArray.map(b => b.toString(16).padStart(2, '0')).join('');

	const secondPass = await crypto.subtle.digest('MD5', encoder.encode(firstHex.slice(7, 27)));
	const secondPassArray = Array.from(new Uint8Array(secondPass));
	const secondHex = secondPassArray.map(b => b.toString(16).padStart(2, '0')).join('');

	return secondHex.toLowerCase();
}

async function proxyURL(proxyURL, url) {
	const URLs = await ADD(proxyURL);
	const fullURL = URLs[Math.floor(Math.random() * URLs.length)];

	// 解析目标 URL
	let parsedURL = new URL(fullURL);
	console.log(parsedURL);
	// 提取并可能修改 URL 组件
	let URLProtocol = parsedURL.protocol.slice(0, -1) || 'https';
	let URLHostname = parsedURL.hostname;
	let URLPathname = parsedURL.pathname;
	let URLSearch = parsedURL.search;

	// 处理 pathname
	if (URLPathname.charAt(URLPathname.length - 1) == '/') {
		URLPathname = URLPathname.slice(0, -1);
	}
	URLPathname += url.pathname;

	// 构建新的 URL
	let newURL = `${URLProtocol}://${URLHostname}${URLPathname}${URLSearch}`;

	// 反向代理请求
	let response = await fetch(newURL);

	// 创建新的响应
	let newResponse = new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers
	});

	// 添加自定义头部，包含 URL 信息
	//newResponse.headers.set('X-Proxied-By', 'Cloudflare Worker');
	//newResponse.headers.set('X-Original-URL', fullURL);
	newResponse.headers.set('X-New-URL', newURL);

	return newResponse;
}

function isPublicSubscriptionIP(url) {
	if (url.protocol !== 'https:' || url.username || url.password ||
		!/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) || !['', '5000'].includes(url.port) ||
		url.pathname !== '/api/v1/client/subscribe') return false;
	const [a,b,c] = url.hostname.split('.').map(Number);
	return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
		(a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) || (a === 192 && [0,168].includes(b)) ||
		(a === 198 && [18,19].includes(b)) || (a === 198 && b === 51 && c === 100) ||
		(a === 203 && b === 0 && c === 113));
}

// Only for configured HTTPS subscriptions. Never forward incoming headers or follow redirects.
async function readIPSubscription(url, signal) {
	const socket = connect({hostname:url.hostname, port:Number(url.port || 443)}, {secureTransport:'on'});
	const close = () => socket.close().catch(() => {});
	signal.addEventListener('abort', close, {once:true});
	try {
		signal.throwIfAborted();
		const writer = socket.writable.getWriter();
		const request = [
			'GET ' + url.pathname + url.search + ' HTTP/1.1', 'Host: ' + url.host,
			'User-Agent: v2rayN/7.25.6', 'Accept: */*', 'Accept-Encoding: identity', 'Connection: close', '', ''
		].join('\r\n');
		await writer.write(new TextEncoder().encode(request));
		writer.releaseLock();
		const reader = socket.readable.getReader();
		let size = 0;
		const chunks = [];
		while (true) {
			const {value, done} = await reader.read();
			if (done) break;
			if ((size += value.length) > 2097152) throw Error('Subscription too large');
			chunks.push(value);
		}
		signal.throwIfAborted();
		const data = new Uint8Array(size);
		let offset = 0;
		for (const chunk of chunks) { data.set(chunk,offset); offset += chunk.length; }
		return parseIPSubscription(data);
	} finally {
		signal.removeEventListener('abort',close);
		close();
	}
}

function parseIPSubscription(data) {
	const decoder = new TextDecoder();
	const head = decoder.decode(data.subarray(0,16384));
	const end = head.indexOf('\r\n\r\n');
	if (end < 0 || !/^HTTP\/1\.[01] 200\b/.test(head) || /[^\x00-\x7f]/.test(head.slice(0,end))) throw Error('Invalid upstream response');
	const headers = head.slice(0,end);
	if (/^content-encoding:/im.test(headers)) throw Error('Unsupported encoding');
	let pos = end + 4;
	if (/^transfer-encoding:\s*chunked\s*$/im.test(headers)) {
		let used = 0;
		while (pos < data.length) {
			const line = decoder.decode(data.subarray(pos,pos+128)).match(/^([a-f\d]{1,8})(?:;[^\r\n]*)?\r\n/i);
			if (!line) throw Error('Invalid chunk');
			const length = parseInt(line[1],16);
			pos += line[0].length;
			if (!length) return new Response(data.slice(0,used));
			if (data[pos+length] !== 13 || data[pos+length+1] !== 10) throw Error('Truncated chunk');
			data.copyWithin(used,pos,pos+length);
			pos += length + 2;
			used += length;
		}
		throw Error('Incomplete subscription');
	}
	const length = headers.match(/^content-length:\s*(\d+)\s*$/im);
	if (!length || Number(length[1]) !== data.length-pos) throw Error('Invalid body length');
	return new Response(data.slice(pos));
}

async function getSUB(api, request, 追加UA, userAgentHeader, uriOnly = false) {
	let nodes = [];
	const formattedSources = [];
	const statuses = [];
	let failures = 0;
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), upstreamTimeoutMs);

	try {
		// 使用Promise.allSettled等待所有API请求完成，无论成功或失败
		const responses = await Promise.allSettled(api.map(async (apiUrl,index) => {
			const host = new URL(apiUrl).hostname;
			const started = Date.now();
			let status;
			let outcome = 'error';
			try {
				const target = new URL(apiUrl);
				const response = isPublicSubscriptionIP(target)
					? await readIPSubscription(target, controller.signal)
					: await getUrl(request, apiUrl, 追加UA, userAgentHeader, controller.signal, uriOnly);
				status = statuses[index] = response.status;
				if (!response.ok) throw response;
				const content = await response.text();
				outcome = 'ok';
				return content;
			} finally {
				if (outcome !== 'ok' && controller.signal.aborted) outcome = 'timeout';
				console.log('subscription upstream', { host, status, outcome, elapsedMs: Date.now() - started });
			}
		}));

		responses.forEach((response, index) => {
			if (response.status !== 'fulfilled') { failures++; return; }
			let content = response.value.trim();
			if (content && isValidBase64(content)) {
				try { content = new TextDecoder().decode(decodeBase64Bytes(content)); } catch { failures++; return; }
			}
			if (/^\s*(?:proxies|proxy-providers)\s*:/m.test(content) || /^\s*\{/.test(content) && /"(?:outbounds|endpoints)"\s*:/.test(content)) {
				formattedSources.push(api[index]);
			} else if (/^[\t ]*[a-z][a-z\d+.-]*:\/\//mi.test(content)) {
				nodes = nodes.concat(content.split(/\r?\n/).map(line => line.trim()).filter(line => /^[a-z][a-z\d+.-]*:\/\//i.test(line)));
			} else {
				failures++;
				if (!uriOnly) {
					const host = new URL(api[index]).hostname;
					nodes.push(`trojan://CMLiussss@127.0.0.1:8888?security=tls&allowInsecure=1&type=tcp&headerType=none#%E5%BC%82%E5%B8%B8%E8%AE%A2%E9%98%85%20${host}`);
				}
			}
		});
	} finally {
		clearTimeout(timeout);
	}
	return [nodes, formattedSources, failures, statuses];
}

async function getUrl(request, targetUrl, 追加UA, userAgentHeader, signal, uriOnly) {
	// 设置自定义 User-Agent
	const newHeaders = new Headers(request.headers);
	newHeaders.set("User-Agent", `${atob('djJyYXlOLzYuNDU=')} cmliu/CF-Workers-SUB ${追加UA}(${userAgentHeader})`);
	if (uriOnly) newHeaders.set('Accept', '*/*');

	// 构建新的请求对象
	const modifiedRequest = new Request(targetUrl, {
		method: request.method,
		headers: newHeaders,
		body: ["GET", "HEAD"].includes(request.method) ? null : request.body,
		redirect: "follow",
		signal,
		cf: {
			// 忽略SSL证书验证
			insecureSkipVerify: true,
			// 允许自签名证书
			allowUntrusted: true,
			// 禁用证书验证
			validateCertificate: false
		}
	});

	// 发送请求并返回响应
	return fetch(modifiedRequest);
}

function isValidBase64(str) {
	// 先移除所有空白字符(空格、换行、回车等)
	const cleanStr = str.replace(/\s/g, '');
	const base64Regex = /^[A-Za-z0-9+/_-]+={0,2}$/;
	return base64Regex.test(cleanStr);
}

async function 迁移地址列表(env, txt = 'ADD.txt') {
	const 旧数据 = await env.KV.get(`/${txt}`);
	const 新数据 = await env.KV.get(txt);

	if (旧数据 && !新数据) {
		// 写入新位置
		await env.KV.put(txt, 旧数据);
		// 删除旧数据
		await env.KV.delete(`/${txt}`);
		return true;
	}
	return false;
}

function ipSourceWarning(content) {
	const lines = [];
	content.split(/\r?\n/).forEach((line, index) => {
		if (!/^https?:\/\//i.test(line.trim())) return;
		try {
			const {hostname} = new URL(line.trim());
			if (isPublicSubscriptionIP(new URL(line.trim()))) return;
			if (hostname.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) lines.push(index + 1);
		} catch { /* Invalid URLs are counted during refresh. */ }
	});
	return lines.length
		? `<p role="alert">已保存来源第 ${lines.join('、')} 行使用 IP 地址，Cloudflare Workers 会拒绝直接访问（403 / 1003）。请使用服务商提供的域名订阅，或在本机同步节点。</p>`
		: '';
}

const GUEST_SOURCES = 'guest-sources-v1.json';

async function guestRows(env, content) {
	const allowed = new Set(JSON.parse(await env.KV?.get(GUEST_SOURCES) || '[]'));
	const links = [...new Set((await ADD(content)).filter(link=>link.trim()))];
	return Promise.all(links.map(async link=>{
		const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(link));
		const id = btoa(String.fromCharCode(...new Uint8Array(bytes)));
		return {link,id,enabled:allowed.has(id)};
	}));
}

async function saveGuestSources(request,env) {
	if (!env.KV) return new Response('未绑定 KV',{status:503});
	if (request.method !== 'POST') return new Response('Method not allowed',{status:405});
	const body = await request.json().catch(()=>null);
	const content = await env.KV.get('LINK.txt') || '';
	if (!Array.isArray(body?.selected)) return new Response('选择无效',{status:400});
	if (body.base !== content) return new Response('来源已变化，请刷新页面',{status:409});
	const rows = await guestRows(env,content);
	if (body.selected.some(i=>!Number.isInteger(i) || !rows[i])) return new Response('选择无效',{status:400});
	await env.KV.put(GUEST_SOURCES, JSON.stringify([...new Set(body.selected)].map(i=>rows[i].id)));
	return new Response('已保存',{headers:{'Cache-Control':'no-store'}});
}

function guestOption(row,i) {
	let label = '本地节点 ' + (i+1);
	try {
		const url = new URL(row.link);
		label = /^https?:$/.test(url.protocol) ? url.host : url.protocol.slice(0,-1).toUpperCase() + ' · ' + (decodeURIComponent(url.hash.slice(1)) || '节点 ' + (i+1));
	} catch {}
	return '<label><input type="checkbox" value="'+i+'" '+(row.enabled?'checked':'')+'><span>'+(i+1)+' · '+escapeHtml(label)+'</span></label>';
}

async function KV(request, env, txt = 'ADD.txt', guest) {
	const url = new URL(request.url);
	try {
		// POST请求处理
		if (request.method === "POST") {
			if (!env.KV) return new Response("未绑定KV空间", { status: 400 });
			try {
				const content = await request.text();
				const previous = await env.KV.get(GUEST_SOURCES);
				if (previous) {
					const retained = (await guestRows(env,content)).filter(row=>row.enabled).map(row=>row.id);
					if (retained.length !== JSON.parse(previous).length) await env.KV.put(GUEST_SOURCES,JSON.stringify(retained));
				}
				await env.KV.put(txt, content);
				return new Response("保存成功");
			} catch (error) {
				console.error('保存KV时发生错误:', error);
				return new Response("保存失败: " + error.message, { status: 500 });
			}
		}

		// GET请求部分
		let content = '';
		let hasKV = !!env.KV;

		if (hasKV) {
			try {
				content = await env.KV.get(txt) || '';
			} catch (error) {
				console.error('读取KV时发生错误:', error);
				return new Response('读取节点失败，请刷新后重试',{status:503});
			}
		}

		const choices = await guestRows(env,content);
		const guestCount = choices.filter(row=>row.enabled).length;
		const html = `
				<!DOCTYPE html>
			<html>
				<head>
					<title>${FileName} 订阅管理中心</title>
					<meta charset="utf-8">
					<meta name="viewport" content="width=device-width, initial-scale=1">
					<style>
						* {
							margin: 0;
							padding: 0;
							box-sizing: border-box;
						}
						
						body {
							font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
							background: #ffffff;
							min-height: 100vh;
							color: #333;
							line-height: 1.6;
						}
						
						.container {
							max-width: 1200px;
							margin: 0 auto;
							padding: 20px;
						}
						
						.header {
							text-align: center;
							margin-bottom: 30px;
							color: #2c3e50;
							background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
							padding: 30px;
							border-radius: 15px;
							box-shadow: 0 4px 15px rgba(0,0,0,0.1);
						}
						
						.header h1 {
							font-size: 2.5rem;
							margin-bottom: 10px;
							color: #2c3e50;
							text-shadow: none;
						}
						
						.header p {
							font-size: 1.1rem;
							color: #6c757d;
							opacity: 1;
						}
						
						.card {
							background: #ffffff;
							border-radius: 15px;
							padding: 25px;
							margin-bottom: 25px;
							box-shadow: 0 4px 15px rgba(0,0,0,0.1);
							border: 1px solid #e9ecef;
							position: relative;
							overflow: hidden;
							transition: all 0.3s ease;
						}
						
						.card:hover {
							transform: translateY(-2px);
							box-shadow: 0 12px 40px rgba(0,0,0,0.15);
						}
						
						.card::before {
							content: '';
							position: absolute;
							top: 0;
							left: -100%;
							width: 100%;
							height: 2px;
							background: linear-gradient(90deg, transparent, #3498db, transparent);
							transition: left 0.5s ease;
						}
						
						.card:hover::before {
							left: 100%;
						}
						
						.card-title {
							font-size: 1.4rem;
							font-weight: 600;
							margin-bottom: 20px;
							color: #2c3e50;
							border-bottom: 2px solid #f39c12;
							padding-bottom: 10px;
							position: relative;
						}
						
						.subscription-grid {
							display: grid;
							grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
							gap: 20px;
							margin-bottom: 20px;
						}
						
						.sub-item {
							background: linear-gradient(135deg, #3498db 0%, #2980b9 100%);
							border-radius: 12px;
							padding: 20px;
							text-align: center;
							transition: all 0.3s ease;
							cursor: pointer;
							border: none;
							color: white;
							text-decoration: none;
							display: block;
						}
						
						.sub-item:hover {
							transform: translateY(-5px);
							box-shadow: 0 10px 25px rgba(0,0,0,0.2);
							text-decoration: none;
							color: white;
						}
						
						.sub-item h3 {
							font-size: 1.2rem;
							margin-bottom: 10px;
							font-weight: 600;
						}
						
						.sub-item .url {
							font-size: 0.9rem;
							opacity: 0.9;
							word-break: break-all;
							background: rgba(255,255,255,0.2);
							padding: 8px;
							border-radius: 6px;
							margin-top: 10px;
						}
						
						.qr-container {
							margin-top: 15px;
							padding: 15px;
							background: white;
							border-radius: 8px;
							display: none;
							text-align: center;
						}
						
						.qr-container canvas,
						.qr-container img {
							display: block;
							margin: 0 auto;
						}
						
						.guest-section {
							background: linear-gradient(135deg, #a8edea 0%, #fed6e3 100%);
							border-radius: 12px;
							padding: 20px;
							margin-top: 20px;
						}
						
						.toggle-btn {
							background: linear-gradient(135deg, #28a745 0%, #20c997 100%);
							color: white;
							border: none;
							padding: 12px 24px;
							border-radius: 25px;
							cursor: pointer;
							font-size: 1rem;
							font-weight: 600;
							transition: all 0.3s ease;
							margin-bottom: 15px;
						}
						
						.toggle-btn:hover {
							transform: translateY(-2px);
							box-shadow: 0 5px 15px rgba(0,0,0,0.2);
						}
						
						.editor-container {
							margin-top: 20px;
						}
						
						.editor {
							width: 100%;
							min-height: 300px;
							padding: 20px;
							border: 2px solid #e0e0e0;
							border-radius: 12px;
							font-size: 14px;
							line-height: 1.6;
							resize: vertical;
							font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
							background: #f8f9fa;
							transition: border-color 0.3s ease;
						}
						
						.editor:focus {
							outline: none;
							border-color: #667eea;
							box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
						}
						
						.save-container {
							margin-top: 15px;
							display: flex;
							align-items: center;
							gap: 15px;
							flex-wrap: wrap;
						}
						
						.save-btn {
							background: linear-gradient(135deg, #007bff 0%, #0056b3 100%);
							color: white;
							border: none;
							padding: 12px 24px;
							border-radius: 25px;
							cursor: pointer;
							font-size: 1rem;
							font-weight: 600;
							transition: all 0.3s ease;
						}
						
						.save-btn:hover {
							transform: translateY(-2px);
							box-shadow: 0 5px 15px rgba(0,0,0,0.2);
						}
						
						.save-btn:disabled {
							opacity: 0.6;
							cursor: not-allowed;
							transform: none;
						}
						
						.save-status {
							color: #666;
							font-weight: 500;
						}
						
						.info-section {
							background: linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%);
							border-radius: 12px;
							padding: 20px;
							margin-bottom: 20px;
						}
						
						.info-section h3 {
							color: #d35400;
							margin-bottom: 15px;
						}
						
						.info-item {
							margin-bottom: 10px;
							padding: 10px;
							background: rgba(255,255,255,0.3);
							border-radius: 8px;
						}
						
						.info-item strong {
							color: #c0392b;
						}
						
						.footer-info {
							text-align: center;
							color: white;
							margin-top: 30px;
							padding: 20px;
							background: rgba(255,255,255,0.1);
							border-radius: 12px;
							backdrop-filter: blur(10px);
						}
						
						.footer-info a {
							color: #ffd700;
							text-decoration: none;
							font-weight: 600;
						}
						
						.footer-info a:hover {
							text-decoration: underline;
						}
						
						/* 链接保存功能样式 */
						.link-manager {
							background: linear-gradient(135deg, #84fab0 0%, #8fd3f4 100%);
							border-radius: 12px;
							padding: 20px;
							margin-bottom: 20px;
						}
						
						.link-input-group {
							display: flex;
							gap: 10px;
							margin-bottom: 15px;
							flex-wrap: wrap;
						}
						
						.link-input {
							flex: 1;
							min-width: 200px;
							padding: 12px;
							border: 2px solid #e0e0e0;
							border-radius: 8px;
							font-size: 14px;
						}
						
						.link-input:focus {
							outline: none;
							border-color: #667eea;
						}
						
						.add-link-btn {
							background: linear-gradient(135deg, #17a2b8 0%, #138496 100%);
							color: white;
							border: none;
							padding: 12px 20px;
							border-radius: 8px;
							cursor: pointer;
							font-weight: 600;
							white-space: nowrap;
						}
						
						.saved-links {
							margin-top: 15px;
						}
						
						.saved-link-item {
							display: flex;
							justify-content: space-between;
							align-items: center;
							padding: 12px;
							background: rgba(255,255,255,0.4);
							border-radius: 10px;
							margin-bottom: 10px;
							transition: all 0.3s ease;
							border: 1px solid rgba(255,255,255,0.2);
						}
						
						.saved-link-item:hover {
							background: rgba(255,255,255,0.6);
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(0,0,0,0.1);
						}
						
						.saved-link-item a {
							color: #2c3e50;
							text-decoration: none;
							font-weight: 500;
							flex: 1;
							margin-right: 10px;
							overflow: hidden;
							text-overflow: ellipsis;
							white-space: nowrap;
						}
						
						.saved-link-item a:hover {
							text-decoration: underline;
							color: #667eea;
						}
						
						.saved-link-item > div {
							display: flex;
							gap: 8px;
							align-items: center;
						}
						
						.copy-link-btn {
							background: #3498db;
							color: white;
							border: none;
							padding: 6px 8px;
							border-radius: 6px;
							cursor: pointer;
							font-size: 12px;
							transition: all 0.3s ease;
							min-width: 32px;
						}
						
						.copy-link-btn:hover {
							background: #2980b9;
							transform: scale(1.05);
						}
						
						.delete-link-btn {
							background: #e74c3c;
							color: white;
							border: none;
							padding: 6px 10px;
							border-radius: 6px;
							cursor: pointer;
							font-size: 12px;
							transition: all 0.3s ease;
						}
						
						.delete-link-btn:hover {
							background: #c0392b;
							transform: scale(1.05);
						}
						
						.link-management-controls {
							display: flex;
							gap: 10px;
							margin-top: 15px;
							flex-wrap: wrap;
							justify-content: center;
						}
						
						.export-import-btn {
							background: linear-gradient(135deg, #27ae60 0%, #2ecc71 100%);
							color: white;
							border: none;
							padding: 8px 16px;
							border-radius: 8px;
							cursor: pointer;
							font-size: 13px;
							font-weight: 500;
							transition: all 0.3s ease;
						}
						
						.export-import-btn:hover {
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(0,0,0,0.2);
						}
						
						/* 轻量提示与居中删除确认框 */
						.ui-toast-container {
							position: fixed;
							left: 50%;
							bottom: 28px;
							transform: translateX(-50%);
							z-index: 10001;
							display: flex;
							flex-direction: column;
							align-items: center;
							gap: 8px;
							pointer-events: none;
						}

						.ui-toast {
							padding: 9px 17px;
							border: 1px solid rgba(226, 232, 240, 0.58);
							border-radius: 999px;
							background: rgba(255, 255, 255, 0.72);
							color: rgba(71, 85, 105, 0.86);
							box-shadow: 0 8px 28px rgba(15, 23, 42, 0.08);
							backdrop-filter: blur(14px);
							-webkit-backdrop-filter: blur(14px);
							font-size: 14px;
							letter-spacing: 0.02em;
							opacity: 0;
							transform: translateY(7px);
							transition: opacity 0.2s ease, transform 0.2s ease;
						}

						.ui-toast.is-visible {
							opacity: 1;
							transform: translateY(0);
						}

						.ui-toast.is-error {
							color: rgba(185, 28, 28, 0.9);
							background: rgba(255, 255, 255, 0.84);
						}

						.confirm-modal {
							position: fixed;
							inset: 0;
							z-index: 10000;
							display: none;
							align-items: center;
							justify-content: center;
							padding: 20px;
							background: rgba(15, 23, 42, 0.36);
							backdrop-filter: blur(3px);
							-webkit-backdrop-filter: blur(3px);
						}

						.confirm-modal.is-open {
							display: flex;
						}

						.confirm-dialog {
							width: min(100%, 420px);
							padding: 24px;
							border: 1px solid rgba(226, 232, 240, 0.9);
							border-radius: 18px;
							background: rgba(255, 255, 255, 0.97);
							box-shadow: 0 24px 70px rgba(15, 23, 42, 0.2);
							animation: confirmModalIn 0.18s ease-out;
						}

						@keyframes confirmModalIn {
							from { opacity: 0; transform: translateY(8px) scale(0.98); }
							to { opacity: 1; transform: translateY(0) scale(1); }
						}

						.confirm-dialog h3 {
							margin: 0 0 10px;
							color: #1e293b;
							font-size: 18px;
						}

						.confirm-dialog p {
							margin: 0;
							color: #64748b;
							line-height: 1.65;
							overflow-wrap: anywhere;
						}

						.confirm-actions {
							display: flex;
							justify-content: flex-end;
							gap: 10px;
							margin-top: 24px;
						}

						.confirm-action-btn {
							padding: 10px 18px;
							border: 0;
							border-radius: 10px;
							cursor: pointer;
							font-size: 14px;
							transition: background 0.2s ease, transform 0.2s ease;
						}

						.confirm-cancel-btn {
							background: #f1f5f9;
							color: #475569;
						}

						.confirm-cancel-btn:hover {
							background: #e2e8f0;
						}

						.confirm-delete-btn {
							background: #ef4444;
							color: #fff;
						}

						.confirm-delete-btn:hover {
							background: #dc2626;
						}

						.confirm-action-btn:focus-visible {
							outline: 3px solid rgba(59, 130, 246, 0.45);
							outline-offset: 2px;
						}

						body.modal-open {
							overflow: hidden;
						}

						@media (max-width: 480px) {
							.confirm-dialog {
								padding: 20px;
								border-radius: 16px;
							}
							.confirm-actions > button {
								flex: 1;
							}
						}

						/* SOCKS转换功能样式 */
						.socks-converter {
							background: linear-gradient(135deg, #fa709a 0%, #fee140 100%);
							border-radius: 12px;
							padding: 20px;
							margin-bottom: 20px;
						}
						
						.conversion-mode {
							display: flex;
							gap: 20px;
							margin-bottom: 20px;
							padding: 15px;
							background: rgba(255, 255, 255, 0.9);
							border-radius: 8px;
							border: 1px solid rgba(255, 255, 255, 0.3);
						}
						
						.mode-label {
							display: flex;
							align-items: center;
							gap: 8px;
							cursor: pointer;
							padding: 8px 12px;
							border-radius: 6px;
							transition: background-color 0.3s ease;
							font-weight: 600;
						}
						
						.mode-label:hover {
							background-color: rgba(255, 255, 255, 0.5);
						}
						
						.mode-label input[type="radio"] {
							margin: 0;
							accent-color: #667eea;
						}
						
						.input-section {
							margin-bottom: 20px;
							padding: 15px;
							background: rgba(255, 255, 255, 0.9);
							border-radius: 8px;
							border: 1px solid rgba(255, 255, 255, 0.3);
						}
						
						.input-section label {
							display: block;
							margin-bottom: 8px;
							font-weight: 600;
							color: #495057;
						}
						
						.subscription-url {
							width: calc(100% - 130px);
							padding: 12px 15px;
							border: 2px solid #e0e0e0;
							border-radius: 6px;
							font-size: 14px;
							margin-right: 10px;
							transition: border-color 0.3s ease;
							box-sizing: border-box;
						}
						
						.subscription-url:focus {
							border-color: #667eea;
							outline: none;
							box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
						}
						
						.fetch-btn {
							padding: 12px 20px;
							background: linear-gradient(135deg, #17a2b8 0%, #138496 100%);
							color: white;
							border: none;
							border-radius: 6px;
							font-size: 14px;
							font-weight: 600;
							cursor: pointer;
							transition: all 0.3s ease;
							vertical-align: top;
						}
						
						.fetch-btn:hover {
							background: linear-gradient(135deg, #138496 0%, #17a2b8 100%);
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(23, 162, 184, 0.3);
						}
						
						.converter-input {
							width: 100%;
							min-height: 150px;
							padding: 15px;
							border: 2px solid #e0e0e0;
							border-radius: 8px;
							font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
							font-size: 13px;
							resize: vertical;
							margin-bottom: 15px;
							box-sizing: border-box;
						}
						
						.converter-input:focus {
							border-color: #667eea;
							outline: none;
							box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
						}
						
						.converter-controls {
							display: flex;
							gap: 15px;
							align-items: center;
							margin-bottom: 15px;
							flex-wrap: wrap;
						}
						
						.port-input {
							width: 120px;
							padding: 8px;
							border: 2px solid #e0e0e0;
							border-radius: 6px;
							transition: border-color 0.3s ease;
						}
						
						.port-input:focus {
							border-color: #667eea;
							outline: none;
						}
						
						.convert-btn {
							background: linear-gradient(135deg, #6f42c1 0%, #5a32a3 100%);
							color: white;
							border: none;
							padding: 10px 20px;
							border-radius: 8px;
							cursor: pointer;
							font-weight: 600;
							transition: all 0.3s ease;
						}
						
						.convert-btn:hover {
							background: linear-gradient(135deg, #5a32a3 0%, #6f42c1 100%);
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(111, 66, 193, 0.3);
						}
						
						.upload-file-btn {
							background: linear-gradient(135deg, #17a2b8 0%, #138496 100%);
							color: white;
							border: none;
							padding: 8px 16px;
							border-radius: 6px;
							cursor: pointer;
							font-size: 14px;
							font-weight: 600;
							transition: all 0.3s ease;
						}
						
						.upload-file-btn:hover {
							background: linear-gradient(135deg, #138496 0%, #17a2b8 100%);
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(23, 162, 184, 0.3);
						}
						
						.converter-output {
							margin-top: 15px;
						}
						
						.download-section {
							margin-top: 15px;
							padding: 15px;
							background: rgba(255, 255, 255, 0.9);
							border-radius: 8px;
							border: 1px solid rgba(255, 255, 255, 0.3);
						}
						
						.download-btn {
							display: inline-block;
							padding: 10px 20px;
							background: linear-gradient(135deg, #28a745 0%, #20c997 100%);
							color: white;
							text-decoration: none;
							border-radius: 6px;
							font-size: 14px;
							font-weight: 600;
							margin-right: 10px;
							margin-bottom: 10px;
							transition: all 0.3s ease;
						}
						
						.download-btn:hover {
							background: linear-gradient(135deg, #20c997 0%, #28a745 100%);
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(40, 167, 69, 0.3);
							text-decoration: none;
							color: white;
						}
						
						.copy-text-btn {
							padding: 10px 20px;
							background: linear-gradient(135deg, #6c757d 0%, #495057 100%);
							color: white;
							border: none;
							border-radius: 6px;
							font-size: 14px;
							font-weight: 600;
							cursor: pointer;
							margin-right: 10px;
							margin-bottom: 10px;
							transition: all 0.3s ease;
						}
						
						.copy-text-btn:hover {
							background: linear-gradient(135deg, #495057 0%, #6c757d 100%);
							transform: translateY(-2px);
							box-shadow: 0 4px 12px rgba(108, 117, 125, 0.3);
						}
						
						.converter-result {
							background: #f8f9fa;
							border: 2px solid #e0e0e0;
							border-radius: 8px;
							padding: 15px;
							font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
							font-size: 13px;
							white-space: pre-wrap;
							max-height: 300px;
							overflow-y: auto;
						}
						
						.download-link {
							display: inline-block;
							margin-top: 10px;
							padding: 10px 20px;
							background: #27ae60;
							color: white;
							text-decoration: none;
							border-radius: 8px;
							font-weight: 600;
						}
						
						.download-link:hover {
							background: #229954;
							text-decoration: none;
							color: white;
						}
						
						/* 现代化增强样式 */
						
						.qr-container {
							animation: fadeIn 0.3s ease;
						}
						
						@keyframes fadeIn {
							from { opacity: 0; transform: translateY(10px); }
							to { opacity: 1; transform: translateY(0); }
						}
						
						/* 加载动画 */
						.loading {
							position: relative;
							overflow: hidden;
						}
						
						.loading::after {
							content: '';
							position: absolute;
							top: 0;
							left: -100%;
							width: 100%;
							height: 100%;
							background: linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent);
							animation: shimmer 1.5s infinite;
						}
						
						@keyframes shimmer {
							0% { left: -100%; }
							100% { left: 100%; }
						}
						
						/* 响应式设计 */
						@media (max-width: 1024px) {
							.subscription-grid {
								grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
							}
						}
						
						@media (max-width: 768px) {
							.container {
								padding: 12px;
							}
							
							.header h1 {
								font-size: 1.8rem;
							}
							
							.header p {
								font-size: 1rem;
							}
							
							.card {
								padding: 18px;
								margin-bottom: 20px;
							}
							
							.card-title {
								font-size: 1.2rem;
							}
							
							.subscription-grid {
								grid-template-columns: 1fr;
								gap: 15px;
							}
							
							.sub-item {
								padding: 16px;
							}
							
							.sub-item h3 {
								font-size: 1.1rem;
							}
							
							.link-input-group {
								flex-direction: column;
								gap: 12px;
							}
							
							.link-input {
								min-width: auto;
								padding: 14px;
								font-size: 16px; /* 防止iOS缩放 */
							}
							
							.add-link-btn {
								padding: 14px 20px;
								font-size: 16px;
							}
							
							.saved-link-item {
								flex-direction: column;
								align-items: flex-start;
								gap: 10px;
							}
							
							.saved-link-item a {
								margin-right: 0;
								width: 100%;
							}
							
							.saved-link-item > div {
								width: 100%;
								justify-content: flex-end;
							}
							
							.link-management-controls {
								flex-direction: column;
								align-items: stretch;
							}
							
							.export-import-btn {
								padding: 12px 16px;
								font-size: 14px;
							}
							
							.converter-controls {
								flex-direction: column;
								align-items: stretch;
								gap: 12px;
							}
							
							.port-input {
								width: 100%;
								padding: 12px;
								font-size: 16px;
							}
							
							.convert-btn {
								padding: 12px 20px;
								font-size: 16px;
							}
							
							.editor {
								padding: 16px;
								font-size: 14px;
							}
							
							.save-container {
								flex-direction: column;
								align-items: stretch;
								gap: 10px;
							}
							
							.save-btn {
								padding: 14px 24px;
								font-size: 16px;
							}
						}
						
						@media (max-width: 480px) {
							.container {
								padding: 10px;
							}
							
							.header h1 {
								font-size: 1.6rem;
							}
							
							.card {
								padding: 15px;
							}
							
							.subscription-grid {
								gap: 12px;
							}
							
							.sub-item {
								padding: 14px;
							}
						}
					body{background:#f3f6f9;color:#162b43;font-size:15px}
.container{max-width:1060px;padding:24px}
[hidden]{display:none!important}
.header,.bar,nav,.pair{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.header{background:none;padding:0;margin:0 0 20px;text-align:left;box-shadow:none;color:#436078}
.header h1{font-size:28px;letter-spacing:0;color:#142f47;margin:0;text-shadow:none}
.header small{color:#087967;font-weight:700;letter-spacing:2px}
nav{justify-content:flex-start;margin-bottom:18px}
nav button,#routePanel button,summary,.sub-item{cursor:pointer;font:inherit;font-weight:600}
nav button,#routePanel button{background:white;border:1px solid #dce3ec;color:#294561;border-radius:9px;padding:9px 14px}
nav button[aria-pressed=true],#routePanel .primary,.save-btn{background:#096e60;color:white;border-color:#096e60}
button:disabled{opacity:.43;cursor:default!important}
.card,.card:hover,.info-section{border:1px solid #dde5ed;box-shadow:0 4px 14px #223f6010;transform:none;background:#fff;border-radius:16px;padding:26px;margin-bottom:18px;overflow:visible}
.card::before,.header::before,.sub-item::before{display:none}
.card-title,#routePanel h2{font-size:20px;border:0;margin:0;padding:0;color:#132e47}
.card p,#routePanel small{color:#576d81;font-size:14px;margin:6px 0 16px}
#guestList{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:10px;margin:16px 0}
#guestList label{display:flex;align-items:center;gap:12px;border:1px solid #d7e4eb;padding:14px;border-radius:12px;cursor:pointer;overflow-wrap:anywhere}
#guestList label:has(:checked){background:#edf9f4;border-color:#0f766e;color:#085e57}
#guestList input{width:19px;height:19px;flex-shrink:0;accent-color:#0f766e}
#guestAccess{margin:22px 0;border-top:1px solid #d7e4eb;padding-top:20px}
#guestAccess a,.guestLink{color:#0f766e;text-decoration:underline}
.subscription-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0}
.sub-item,.sub-item:hover{background:#f6f9fc;color:#213c55;text-align:left;border:1px solid #dce6ef;box-shadow:none;border-radius:12px;transform:none;padding:18px;min-width:0}
.sub-item:hover,#routePanel button:enabled:hover,nav button:hover{border-color:#148575;box-shadow:0 0 0 2px #15857218}
.sub-item small{display:block;color:#526b80;font-weight:400;margin-top:4px}
.qr-container{display:none;background:white;padding:8px;width:fit-content;max-width:100%;margin:12px auto 0}
.qr-container img,.qr-container canvas{max-width:100%;height:auto!important}
details{border-top:1px solid #e1e8ee;padding-top:14px;margin-top:16px}
summary{color:#126958}
#routePanel .actions{justify-content:flex-start;margin:18px 0}
#routeSave{margin-left:auto}
.ruleRow{display:grid;grid-template-columns:28px minmax(0,1fr) auto auto auto auto;align-items:center;gap:10px;padding:12px 0;border-top:1px solid #e5ebf1;font-size:14px;color:#526a81}
.ruleRow div{font-size:15px;font-weight:600;min-width:0;overflow-wrap:anywhere;color:#1e364f}
#routePanel .ruleRow small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;margin:0;font-weight:400}
.ruleRow span{color:#11644c;background:#e3f5ef;padding:3px 10px;border-radius:20px;font-size:13px}
[data-kind=proxy] span{background:#e8f0ff;color:#2c59a6}
[data-kind=block] span,#ruleError,#routePanel #ruleDelete{color:#ad3743;background:#fff0ef}
#routePanel .ruleRow button{padding:5px 10px}
#routeMsg{font-size:14px;margin:12px 0;overflow-wrap:anywhere}
dialog{margin:auto;border:0;border-radius:16px;padding:22px;width:min(520px,95vw);max-height:90vh;color:#1e364f}
dialog::backdrop{background:#13283c66}
dialog label{display:block;margin:10px 0;font-size:14px}
.pair label{flex:1;margin:0}
dialog input:not([type=checkbox]),dialog textarea,dialog select{display:block;width:100%;border:1px solid #ccd8e3;border-radius:7px;padding:8px;font:inherit;margin-top:4px;background:#fff;color:#18304a}
dialog textarea{resize:vertical}
#ruleForm .primary{margin-left:auto}
@media(max-width:720px){.container{padding:12px}.card{padding:15px}.subscription-grid,nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sub-item,.sub-item:hover{padding:12px}.ruleRow{gap:5px;grid-template-columns:minmax(0,1fr) auto auto auto auto;font-size:0}.ruleRow div{grid-column:1}.ruleRow span{padding:2px 5px}#routePanel .ruleRow button{font-size:14px;padding:5px 7px}#routeSave{margin:0}.header span{display:none}#routePanel button{padding:8px 10px}}
@media(max-width:720px){.ruleRow b{display:none}}
</style>
<script defer src="https://cdn.jsdelivr.net/npm/@keeex/qrcodejs-kx@1.0.2/qrcode.min.js"></script>
					<script defer src="https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js"></script>
					</head>
				<body>
					<div class="container">
						<div class="header"><div><small>CF / SUBSCRIPTIONS</small><h1>订阅管理</h1></div><span>${escapeHtml(FileName)}</span></div>
<nav id="tabs" aria-label="管理区域">
<button data-tab="subscriptions">订阅链接</button><button data-tab="routing">分流规则</button><button data-tab="sources">节点来源</button><button data-tab="tools">更多工具</button>
</nav>
<section class="card" data-pane="routing" id="routePanel" data-read="/?routing&amp;key=${await routeKey(mytoken)}" hidden>
<div class="bar"><h2>v2rayN 分流规则</h2><small id="routeTotal"></small></div>
<p>按顺序匹配，靠前的规则优先。保存仅更新云端规则，现有节点订阅保持不变。</p>
<div id="routeBody" hidden>
<div class="bar actions"><button id="routeAdd">＋ 新增规则</button><button id="routeCopy">复制规则链接</button><button id="routeDownload">下载 JSON</button><button id="routeUndo">撤销更改</button><button id="routeSave" class="primary">保存并发布</button></div>
<div id="routeList"></div>
</div>
<div class="bar"><output id="routeMsg" role="status"></output><button id="routeRetry" hidden>重新加载</button></div>
<details><summary>如何导入到 v2rayN？</summary><p>打开「设置 → 路由设置」，新建「CF-智能分流」。选择从文件导入下载的 JSON，或填写只读链接并从 URL 导入。保存后在主界面底部选中该方案。日后更新时，请在同一方案内重新导入并选择替换，避免重复追加。请妥善保管链接。</p></details>
<dialog id="ruleDialog" aria-labelledby="ruleTitle"><form id="ruleForm">
<div class="bar"><h2 id="ruleTitle"></h2><button type="button" onclick="this.closest('dialog').close()" aria-label="关闭">×</button></div>
<label>名称<input id="rRemarks" maxlength="140" placeholder="例如：国内网站直连"></label>
<div class="pair"><label>处理方式<select id="rOutboundTag"><option value="direct">直连</option><option value="proxy">代理</option><option value="block">阻断</option></select></label>
<label>网络<select id="rNetwork"><option value="">不限</option><option>tcp</option><option>udp</option><option>tcp,udp</option><option>udp,tcp</option></select></label></div>
<label>端口<input id="rPort" placeholder="例如 443 或 80,8000-8080"></label>
<label>域名 · 每行一项<textarea id="rDomain" rows="3" placeholder="domain:example.com 或 geosite:cn"></textarea></label>
<label>IP · 每行一项<textarea id="rIp" rows="3" placeholder="geoip:cn 或 192.168.0.0/16"></textarea></label>
<details><summary>更多匹配条件</summary>
<label>协议 · 每行一项<textarea id="rProtocol"></textarea></label><label>进程 · 每行一项<textarea id="rProcess"></textarea></label><label>入站标签 · 每行一项<textarea id="rInboundTag"></textarea></label></details>
<label><input type="checkbox" id="rEnabled"> 启用这条规则</label>
<output role="alert" id="ruleError"></output>
<div class="bar"><button type="button" id="ruleDelete">删除规则</button><button class="primary">应用到草稿</button></div>
</form></dialog>
</section>
<script>
(() => {
 // Pages preserves function names using an esbuild helper outside the browser scope.
 const __name = fn => fn;
 const validateRoutes = ${validateRoutes.toString()};
 ${ROUTE_EDITOR}
 routeEditor();
})();
</script>
<section class="card" data-pane="subscriptions">
<h2 class="card-title">个人订阅</h2><p>包含全部来源。点击卡片复制链接并显示二维码。个人链接含管理口令，请勿分享。</p>
${subscriptionCards(url.origin,mytoken,false)}
</section>
<section class="card" data-pane="subscriptions">
<h2 class="card-title">访客订阅</h2><p>仅包含已授权来源（<span id="guestCount">${guestCount}</span> / ${choices.length}），可读取分流规则。<a class="guestLink" href="#sources" onclick="setTimeout(()=>document.getElementById('guestAccess').scrollIntoView(),50)">设置访客来源</a></p>
${subscriptionCards(url.origin,guest,true)}
</section>
<!-- 订阅转换配置信息 -->
						<div data-pane="tools" hidden class="info-section">
							<h3>外部转换设置 · 仅用于外部转换格式</h3>
							<div class="info-item">
								<strong>SUBAPI（订阅转换后端）:</strong> ${subProtocol}://${subConverter}
							</div>
							<div class="info-item">
								<strong>SUBCONFIG（订阅转换配置文件）:</strong> ${subConfig}
							</div>
						</div>
					
						<!-- 链接保存管理 -->
						<div class="card" data-pane="tools" hidden>
<h2 class="card-title">常用链接</h2>
							<div class="link-manager">
								<p style="margin-bottom: 15px; color: #2c3e50; font-weight: 500;">💡 保存常用链接，支持导出导入，数据存储在本地浏览器中</p>
								<div class="link-input-group">
									<input type="text" class="link-input" id="linkName" placeholder="输入链接名称（如：GitHub、文档等）">
									<input type="url" class="link-input" id="linkUrl" placeholder="输入完整链接地址（https://...）">
									<button class="add-link-btn" onclick="addLink()">💾 添加链接</button>
								</div>
								<div id="linkSaveStatus" role="status" aria-live="polite" style="margin-top: 10px;"></div>
								<div class="saved-links" id="savedLinks"></div>
								<div class="link-management-controls">
									<button class="export-import-btn" onclick="exportLinks()">📤 导出链接</button>
									<button class="export-import-btn" onclick="importLinks()">📥 导入链接</button>
								</div>
							</div>
						</div>
					
						<!-- SOCKS转换工具 -->
						<div class="card" data-pane="tools" hidden>
<h2 class="card-title">SOCKS 转换工具</h2>
							<div class="socks-converter">
								<p style="margin-bottom: 15px; color: #8e44ad; font-weight: 600;">从支持的订阅或节点配置生成 Clash 本地 SOCKS 端口。请检查转换结果。</p>
								
								<!-- 转换模式选择 -->
								<div class="conversion-mode">
									<label class="mode-label">
										<input type="radio" name="conversionMode" value="subscription" checked>
										<span>📡 订阅链接转换</span>
									</label>
									<label class="mode-label">
										<input type="radio" name="conversionMode" value="yaml">
										<span>📄 YAML文件转换</span>
									</label>
									<label class="mode-label">
										<input type="radio" name="conversionMode" value="base64decode">
										<span>🔓 Base64解码转换</span>
									</label>
								</div>
								
								<!-- 订阅链接输入区域 -->
								<div id="subscriptionInput" class="input-section">
									<label>订阅链接：</label>
									<input type="url" class="subscription-url" id="subscriptionUrl" placeholder="输入订阅链接，例如：https://example.com/sub?token=xxx">
									<button class="fetch-btn" onclick="fetchSubscription()">📥 获取订阅</button>
								</div>
								
								<!-- YAML输入区域 -->
								<div id="yamlInput" class="input-section" style="display: none;">
									<label>YAML配置：</label>
									<div class="file-upload-container" style="margin-bottom: 10px;">
										<input type="file" id="yamlFileInput" accept=".yaml,.yml" style="display: none;">
										<button type="button" class="upload-file-btn" onclick="document.getElementById('yamlFileInput').click()">
											📁 选择YAML文件
										</button>
									</div>
									<textarea class="converter-input" id="inputYAML" placeholder="拖动YAML文件到此处或在此处粘贴节点配置"></textarea>
								</div>
								
								<!-- Base64解码输入区域 -->
								<div id="base64Input" class="input-section" style="display: none;">
									<label>Base64编码内容：</label>
									<textarea class="converter-input" id="inputBase64" placeholder="在此处粘贴Base64编码的节点配置内容"></textarea>
								</div>
								
								<div class="converter-controls">
									<label>起始端口：</label>
									<input type="number" class="port-input" id="startPort" min="1" step="1" value="42000">
									<button class="convert-btn" id="processButton" onclick="processConversion()">🔄 生成SOCKS配置</button>
								</div>
								
								<div class="converter-output">
									<p><strong>节点信息：</strong><span id="infoDiv" style="color: #e74c3c;"></span></p>
									<textarea class="converter-input" id="outputYAML" placeholder="生成结果" readonly></textarea>
									<div id="outputDiv" class="download-section">
										<h4 style="margin-bottom: 15px; color: #495057;">📥 下载和复制选项</h4>
										<a href="#" download="socks-config.yaml" class="download-btn" id="downloadLink" style="pointer-events: none; opacity: 0.5;">📄 下载YAML文件</a>
										<button class="copy-text-btn" onclick="copySOCKSConfig()" disabled style="opacity: 0.5;">📋 复制配置文本</button>
										<div style="margin-top: 15px; padding: 10px; background: #e9ecef; border-radius: 6px; font-size: 13px; color: #6c757d;">
											<strong>使用说明：</strong><br>
											1. 下载生成的YAML文件并导入到Clash客户端<br>
											2. 启动Clash后，每个节点将在对应端口提供SOCKS5代理服务<br>
											3. 在需要代理的应用中配置SOCKS5代理：127.0.0.1:端口号
										</div>
									</div>
								</div>
							</div>
						</div>
					
						<!-- 订阅编辑器 -->
						<div class="card" data-pane="sources" hidden>
<h2 class="card-title">节点来源</h2>
							<div class="editor-container">
								${hasKV ? `
						<p>每行一条节点或上游订阅链接。只有点击保存才会更新节点来源。</p>
${ipSourceWarning(content)}
<button type="button" class="save-btn" onclick="checkSources(this)">检测已保存来源</button>
<pre id="sourceReport" aria-live="polite" style="white-space:pre-wrap"></pre>
<textarea class="editor" id="content" placeholder="每行一条链接">${escapeHtml(content)}</textarea>
<div class="save-container">
							<button class="save-btn" onclick="saveContent(this)">保存</button>
							<span class="save-status" id="saveStatus"></span>
						</div>
<div id="guestAccess">
<h3>访客可用来源</h3>
<p>勾选允许分享的来源。新增或更换链接后默认关闭。全部取消将停止提供访客节点，不影响个人订阅。</p>
<div id="guestList">${choices.map(guestOption).join('') || '请先保存节点来源'}</div>
<button class="save-btn" onclick="saveGuest(this)">保存访客权限</button>
<span id="guestStatus" role="status"></span>
						</div>
						` : '<p>请绑定 <strong>变量名称</strong> 为 <strong>KV</strong> 的KV命名空间</p>'}
				</div>
				
				</div></div>
<script>
function showTab(tab){
 if(!['subscriptions','sources','routing','tools'].includes(tab))tab='subscriptions';
 document.querySelectorAll('[data-pane]').forEach(el=>el.hidden=el.dataset.pane!==tab);
 document.querySelectorAll('[data-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.tab===tab)));
}
document.querySelectorAll('[data-tab]').forEach(el=>el.onclick=()=>{location.hash=el.dataset.tab});
window.addEventListener('hashchange',()=>showTab(location.hash.slice(1)));
showTab(location.hash.slice(1));
async function copyToClipboard(text,id){
 try {await navigator.clipboard.writeText(text);showToast('已复制')}catch{prompt('复制订阅链接',text)}
 const box=document.getElementById(id);
 document.querySelectorAll('.qr-container').forEach(el=>el.style.display='none');
 if(typeof QRCode==='undefined')return;
 box.replaceChildren();
 new QRCode(box,{text,width:192,height:192,correctLevel:QRCode.CorrectLevel.M});
 box.style.display='block';
}
// 添加链接功能
function addLink() {
	const nameInput = document.getElementById('linkName');
	const urlInput = document.getElementById('linkUrl');
	const status = document.getElementById('linkSaveStatus');
	const name = nameInput ? nameInput.value.trim() : '';
	const rawUrl = urlInput ? urlInput.value.trim() : '';
	const setStatus = (message, isError) => {
		if (!status) return;
		status.textContent = message;
		status.style.color = isError ? '#e74c3c' : '#198754';
	};

	if (!name || !rawUrl) {
		setStatus('请填写链接名称和链接地址。', true);
		return;
	}

	let parsedUrl;
	try {
		parsedUrl = new URL(rawUrl);
	} catch {
		setStatus('请输入有效的链接地址。', true);
		return;
	}
	if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
		setStatus('链接地址仅支持 http 或 https。', true);
		return;
	}

	let savedLinks;
	try {
		savedLinks = JSON.parse(localStorage.getItem('savedLinks') || '[]');
	} catch {
		savedLinks = [];
	}
	if (!Array.isArray(savedLinks)) savedLinks = [];

	const existingLink = savedLinks.find(link => link && link.name === name);
	if (existingLink) {
		existingLink.url = parsedUrl.href;
		existingLink.timestamp = new Date().toISOString();
		setStatus('同名链接已更新。', false);
	} else {
		savedLinks.push({
			name: name,
			url: parsedUrl.href,
			timestamp: new Date().toISOString()
		});
		setStatus('链接已保存。', false);
	}

	localStorage.setItem('savedLinks', JSON.stringify(savedLinks));
	displaySavedLinks();
	if (nameInput) nameInput.value = '';
	if (urlInput) urlInput.value = '';
}

// 导出链接功能
function exportLinks() {
	const savedLinks = JSON.parse(localStorage.getItem(\`savedLinks\`) || \`[]\`);
	if (savedLinks.length === 0) {
		alert(\`没有保存的链接\`);
		return;
	}
	
	const exportData = {
		version: \`1.0\`,
		exportTime: new Date().toISOString(),
		links: savedLinks
	};
	
	const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: \`application/json\` });
	const url = URL.createObjectURL(blob);
	const a = document.createElement(\`a\`);
	a.href = url;
	a.download = \`saved-links-\` + new Date().toISOString().split(\`T\`)[0] + \`.json\`;
	a.click();
	URL.revokeObjectURL(url);
}

// 导入链接功能
function importLinks() {
	const input = document.createElement(\`input\`);
	input.type = \`file\`;
	input.accept = \`.json\`;
	input.onchange = function(e) {
		const file = e.target.files[0];
		if (!file) return;
		
		const reader = new FileReader();
		reader.onload = function(e) {
			try {
				const importData = JSON.parse(e.target.result);
				const importedLinks = importData.links || [];
				
				if (!Array.isArray(importedLinks)) {
					alert(\`文件格式错误\`);
					return;
				}
				
				const savedLinks = JSON.parse(localStorage.getItem(\`savedLinks\`) || \`[]\`);
				let addedCount = 0;
				
				importedLinks.forEach(link => {
					if (link.name && link.url) {
						const existingIndex = savedLinks.findIndex(existing => existing.name === link.name);
						if (existingIndex >= 0) {
							savedLinks[existingIndex] = link;
						} else {
							savedLinks.push(link);
							addedCount++;
						}
					}
				});
				
				localStorage.setItem(\`savedLinks\`, JSON.stringify(savedLinks));
				displaySavedLinks();
				alert(\`成功导入 \` + importedLinks.length + \` 个链接\`);
			} catch (error) {
				alert(\`文件解析失败: \` + error.message);
			}
		};
		reader.readAsText(file);
	};
	input.click();
}

// 统一的轻量提示：复制成功不再弹出浏览器提示框
function showToast(message, type) {
	let container = document.getElementById('uiToastContainer');
	if (!container) {
		container = document.createElement('div');
		container.id = 'uiToastContainer';
		container.className = 'ui-toast-container';
		container.setAttribute('role', 'status');
		container.setAttribute('aria-live', 'polite');
		document.body.appendChild(container);
	}

	const toast = document.createElement('div');
	toast.className = 'ui-toast' + (type === 'error' ? ' is-error' : '');
	toast.textContent = message;
	container.appendChild(toast);

	window.requestAnimationFrame(() => toast.classList.add('is-visible'));
	window.setTimeout(() => {
		toast.classList.remove('is-visible');
		window.setTimeout(() => toast.remove(), 220);
	}, 1800);
}

function handleDeleteConfirmKeydown(event) {
	if (event.key === 'Escape') closeDeleteConfirm();
}

function closeDeleteConfirm() {
	const modal = document.getElementById('deleteConfirmModal');
	if (!modal) return;

	modal.classList.remove('is-open');
	modal.setAttribute('aria-hidden', 'true');
	document.body.classList.remove('modal-open');
	document.removeEventListener('keydown', handleDeleteConfirmKeydown);

	const previousFocus = modal._previousFocus;
	modal._onConfirm = null;
	modal._previousFocus = null;
	if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
}

function showDeleteConfirm(name, onConfirm) {
	const modal = document.getElementById('deleteConfirmModal');
	const message = document.getElementById('deleteConfirmMessage');
	const cancelButton = document.getElementById('deleteCancelBtn');
	const confirmButton = document.getElementById('deleteConfirmBtn');
	if (!modal || !message || !cancelButton || !confirmButton) {
		showToast('无法打开删除确认框，请刷新页面后重试。', 'error');
		return;
	}

	modal._previousFocus = document.activeElement;
	modal._onConfirm = onConfirm;
	message.textContent = '确定删除链接“' + name + '”吗？删除后无法恢复。';
	modal.classList.add('is-open');
	modal.setAttribute('aria-hidden', 'false');
	document.body.classList.add('modal-open');

	cancelButton.onclick = closeDeleteConfirm;
	confirmButton.onclick = function () {
		const action = modal._onConfirm;
		closeDeleteConfirm();
		if (typeof action === 'function') action();
	};
	modal.onclick = function (event) {
		if (event.target === modal) closeDeleteConfirm();
	};

	document.removeEventListener('keydown', handleDeleteConfirmKeydown);
	document.addEventListener('keydown', handleDeleteConfirmKeydown);
	window.setTimeout(() => cancelButton.focus(), 0);
}

// 复制链接到剪贴板
function copyLinkToClipboard(url) {
	navigator.clipboard.writeText(url).then(() => {
		showToast('已复制');
	}).catch(err => {
		console.error('复制失败:', err);
		showToast('复制失败，请手动复制', 'error');
	});
}

// 删除链接：使用屏幕中央的自定义确认框
function deleteLink(name) {
	showDeleteConfirm(name, function () {
		let savedLinks;
		try {
			savedLinks = JSON.parse(localStorage.getItem('savedLinks') || '[]');
		} catch {
			savedLinks = [];
		}
		if (!Array.isArray(savedLinks)) savedLinks = [];

		const filteredLinks = savedLinks.filter(link => link && link.name !== name);
		localStorage.setItem('savedLinks', JSON.stringify(filteredLinks));
		displaySavedLinks();
		showToast('链接已删除');
	});
}

// 抽象函数：解析YAML格式数据
function parseYAMLData(data) {
	try {
		const source = String(data || '').trim();
		if (!source) return [];

		const parseContent = (text) => {
			try {
				const parsed = jsyaml.load(text);
				if (parsed && Array.isArray(parsed.proxies)) {
					return parsed.proxies.filter(proxy => proxy && typeof proxy === 'object');
				}
			} catch (yamlError) {
				// 非 YAML 文本继续尝试逐行解析代理链接。
			}

			return text.split(/\\r?\\n/)
				.map(line => line.trim())
				.filter(line => line && !line.startsWith('#'))
				.map(line => parseProxyUrl(line))
				.filter(proxy => proxy !== null);
		};

		let proxies = parseContent(source);
		if (proxies.length > 0) return proxies;

		// 订阅服务常返回 Base64 编码的节点列表；先解码为 UTF-8，再解析 YAML 或节点链接。
		let compact = source.replace(/\\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
		if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) return [];
		compact = compact.replace(/=+$/, '');
		compact += '='.repeat((4 - compact.length % 4) % 4);

		try {
			const binary = atob(compact);
			const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
			const decoded = new TextDecoder('utf-8').decode(bytes);
			if (decoded.trim() && decoded !== source) {
				proxies = parseContent(decoded);
				if (proxies.length > 0) return proxies;
			}
		} catch (decodeError) {
			// 原始内容不是有效的 Base64。
		}

		return [];
	} catch (error) {
		throw new Error('YAML数据解析失败: ' + error.message);
	}
}

// 抽象函数：显示节点数量信息
function displayNodeCount(count, infoDiv, startPort) {
	if (infoDiv) {
		if (startPort !== undefined) {
			infoDiv.innerHTML = \`共 \${count} 个节点，端口范围：\${startPort} - \${startPort + count - 1}\`;
			infoDiv.style.color = \`#28a745\`;
		} else {
			infoDiv.textContent = \`成功转换 \${count} 个代理配置\`;
		}
	}
}

// 抽象函数：生成标准Clash YAML格式配置
function generateClashYAMLConfig(proxies, startPort) {
	// 生成标准Clash YAML格式的配置
	const clashProxies = proxies.map((proxy, index) => {
		// 如果是Clash格式，直接使用
		if (proxy.type && proxy.server) {
			return proxy;
		}
		// 如果是其他格式，转换为Clash格式
		return {
			name: \`proxy\${index}\`,
			...proxy
		};
	}).filter(p => p !== null);
	
	if (clashProxies.length === 0) {
		throw new Error(\`未找到有效的代理配置\`);
	}
	
	const socksConfig = {
		'allow-lan': true,
		dns: {
			'enable': true,
			'enhanced-mode': \`fake-ip\`,
			'fake-ip-range': \`198.18.0.1/16\`,
			'default-nameserver': [\`114.114.114.114\`],
			'nameserver': [\`https://doh.pub/dns-query\`]
		},
		'listeners': [],
		'proxies': clashProxies
	};
	
	// 生成监听器配置
	socksConfig.listeners = clashProxies.map((proxy, i) => ({
		name: \`mixed\${i}\`,
		type: \`mixed\`,
		port: startPort + i,
		proxy: proxy.name
	}));
	
	// 转换为YAML字符串
	const yamlConfig = jsyaml.dump(socksConfig);
	
	return {
		yamlConfig,
		clashProxies
	};
}

// 抽象函数：生成复制和下载链接
function setupCopyAndDownload(yamlConfig, copyBtn, downloadLink, outputDiv) {
	// 复制配置文本的函数
	const copyConfig = () => {
		const outputYAML = document.getElementById(\`outputYAML\`);
		let textToCopy = outputYAML ? outputYAML.value : \`\`;
		
		// 如果是Base64模式或有存储的配置文本，使用存储的配置文本
		if (yamlConfig) {
			textToCopy = yamlConfig;
		}
		
		if (!textToCopy.trim()) {
			showToast('没有可复制的内容', 'error');
			return;
		}
		
		navigator.clipboard.writeText(textToCopy).then(() => {
			showToast('已复制');
		}).catch(err => {
			console.error(\`复制失败:\`, err);
			showToast('复制失败，请手动复制', 'error');
		});
	};
	
	// 设置下载链接
	const downloadData = \`data:text/yaml;charset=utf-8,\${encodeURIComponent(yamlConfig)}\`;
	if (downloadLink) {
		downloadLink.href = downloadData;
		downloadLink.download = \`socks-config.yaml\`;
		downloadLink.style.pointerEvents = \`auto\`;
		downloadLink.style.opacity = \`1\`;
	}
	
	// 启用复制按钮并绑定事件
	if (copyBtn) {
		copyBtn.disabled = false;
		copyBtn.style.opacity = \`1\`;
		copyBtn.onclick = copyConfig;
	}
	
	// 存储配置文本用于复制（保持向后兼容）
	window.socksConfigText = yamlConfig;
	// 将复制函数也存储到全局，供HTML内联事件使用
	window.copySOCKSConfig = copyConfig;
	
	// 如果有outputDiv，生成详细的下载和复制选项
	if (outputDiv) {
		const blob = new Blob([yamlConfig], {type: \`text/yaml\`});
		const downloadUrl = URL.createObjectURL(blob);
		
		outputDiv.innerHTML = \`
			<h4 style="margin-bottom: 15px; color: #495057;">📥 下载和复制选项</h4>
			<a href="\${downloadUrl}" download="socks-config.yaml" class="download-btn">📄 下载YAML文件</a>
			<button class="copy-text-btn" onclick="window.copySOCKSConfig()">📋 复制配置文本</button>
			<div style="margin-top: 15px; padding: 10px; background: #e9ecef; border-radius: 6px; font-size: 13px; color: #6c757d;">
				<strong>使用说明：</strong><br>
				1. 下载生成的YAML文件并导入到Clash客户端<br>
				2. 启动Clash后，每个节点将在对应端口提供SOCKS5代理服务<br>
				3. 在需要代理的应用中配置SOCKS5代理：127.0.0.1:端口号
			</div>
		\`;
	}
}

// 获取订阅功能
function fetchSubscription() {
	const urlInput = document.getElementById('subscriptionUrl');
	const infoDiv = document.getElementById('infoDiv');
	const outputYAML = document.getElementById('outputYAML');
	const copyBtn = document.querySelector('.copy-text-btn');
	const downloadLink = document.getElementById('downloadLink');
	const startPortInput = document.getElementById('startPort');
	const url = urlInput ? urlInput.value.trim() : '';

	if (!url) {
		infoDiv.textContent = '请输入订阅链接';
		return;
	}

	let subscriptionUrl;
	try {
		subscriptionUrl = new URL(url);
	} catch {
		infoDiv.textContent = '订阅链接格式无效';
		return;
	}
	if (!['http:', 'https:'].includes(subscriptionUrl.protocol)) {
		infoDiv.textContent = '订阅链接仅支持 http 或 https';
		return;
	}

	infoDiv.textContent = '正在获取订阅内容...';

	// 通过当前 Worker 同源代理请求订阅，避免浏览器直接访问第三方链接时被 CORS 拦截。
	const proxyUrl = new URL(window.location.href);
	proxyUrl.searchParams.set('fetchSubscription', subscriptionUrl.href);

	fetch(proxyUrl.toString(), {
		headers: { 'Accept': 'text/plain, application/yaml, */*' }
	})
		.then(response => {
			if (!response.ok) {
				throw new Error('HTTP ' + response.status);
			}
			return response.text();
		})
		.then(data => {
			try {
				const proxies = parseYAMLData(data);
				const startPort = parseInt(startPortInput.value, 10) || 42000;

				if (proxies.length === 0) {
					throw new Error('未找到有效的代理配置。请确认订阅返回的是 Clash YAML 或 Base64/节点链接格式。');
				}

				const { yamlConfig, clashProxies } = generateClashYAMLConfig(proxies, startPort);
				if (outputYAML) outputYAML.value = yamlConfig;
				displayNodeCount(clashProxies.length, infoDiv);
				setupCopyAndDownload(yamlConfig, copyBtn, downloadLink);
			} catch (parseError) {
				infoDiv.textContent = '解析订阅失败: ' + parseError.message;
				if (outputYAML) outputYAML.value = '';
				if (copyBtn) {
					copyBtn.disabled = true;
					copyBtn.style.opacity = '0.5';
				}
				if (downloadLink) {
					downloadLink.style.pointerEvents = 'none';
					downloadLink.style.opacity = '0.5';
				}
			}
		})
		.catch(error => {
			infoDiv.textContent = '获取订阅失败: ' + error.message;
			if (outputYAML) outputYAML.value = '';
			if (copyBtn) {
				copyBtn.disabled = true;
				copyBtn.style.opacity = '0.5';
			}
			if (downloadLink) {
				downloadLink.style.pointerEvents = 'none';
				downloadLink.style.opacity = '0.5';
			}
		});
}

// 处理转换功能
function processConversion() {
	const mode = document.querySelector('input[name="conversionMode"]:checked').value;
	if (mode === 'yaml') {
		processYAMLConversion();
	} else {
		processBase64Conversion();
	}
}

// 处理YAML转换
function processYAMLConversion() {
	const inputYAML = document.getElementById('inputYAML').value.trim();
	const startPort = parseInt(document.getElementById('startPort').value);
	const infoDiv = document.getElementById('infoDiv');
	const outputYAML = document.getElementById('outputYAML');
	const outputDiv = document.getElementById('outputDiv');
	
	if (!inputYAML) {
		infoDiv.textContent = '请输入YAML配置内容';
		infoDiv.style.color = '#dc3545';
		return;
	}
	
	try {
		// 解析YAML
		const yamlData = jsyaml.load(inputYAML);
		
		if (!yamlData || !yamlData.proxies || !Array.isArray(yamlData.proxies)) {
			throw new Error('YAML格式错误：未找到有效的proxies数组');
		}
		
		// 使用抽象的YAML解析函数处理代理数据
		const proxies = yamlData.proxies;
		
		// 使用统一的generateClashYAMLConfig函数生成配置
		const result = generateClashYAMLConfig(proxies, startPort);
		const socksYAMLString = result.yamlConfig;
		
		outputYAML.value = socksYAMLString;
		
		// 使用抽象的节点数量显示函数
		displayNodeCount(result.clashProxies.length, infoDiv, startPort);
		
		// 使用抽象的复制和下载链接生成函数
		setupCopyAndDownload(socksYAMLString, null, null, outputDiv);
		
	} catch (error) {
		console.error('转换失败:', error);
		infoDiv.textContent = \`转换失败: \${error.message}\`;
		infoDiv.style.color = '#dc3545';
		outputYAML.value = '';
		outputDiv.innerHTML = '';
	}
}

// 处理Base64转换
function processBase64Conversion() {
	const base64InputElement = document.getElementById('inputBase64');
	if (!base64InputElement) {
		console.error('inputBase64 element not found');
		return;
	}
	
	const base64Input = base64InputElement.value?.trim();
	const infoDiv = document.getElementById('infoDiv');
	const outputYAML = document.getElementById('outputYAML');
	const copyBtn = document.querySelector('.copy-text-btn');
	const downloadLink = document.getElementById('downloadLink');
	
	if (!base64Input) {
		return;
	}
	
	try {
		// 使用抽象的YAML解析函数
		const proxies = parseYAMLData(base64Input);
		
		if (proxies.length === 0) {
			throw new Error('未找到有效的代理配置');
		}
		
		// 使用抽象的生成Clash YAML配置函数
		const { yamlConfig, clashProxies } = generateClashYAMLConfig(proxies, 10000);
		
		// 显示在输出区域
		if (outputYAML) {
			outputYAML.value = yamlConfig;
		}
		
		// 使用抽象的节点数量显示函数
		displayNodeCount(clashProxies.length, infoDiv);
		
		// 使用抽象的复制和下载链接生成函数
		setupCopyAndDownload(yamlConfig, copyBtn, downloadLink);
		
	} catch (error) {
		if (infoDiv) infoDiv.textContent = \`转换失败: \${error.message}\`;
		if (outputYAML) outputYAML.value = '';
		if (copyBtn) {
			copyBtn.disabled = true;
			copyBtn.style.opacity = '0.5';
		}
		if (downloadLink) {
			downloadLink.style.pointerEvents = 'none';
			downloadLink.style.opacity = '0.5';
		}
	}
}

// 复制SOCKS配置
// copySOCKSConfig函数已合并到setupCopyAndDownload中，通过window.copySOCKSConfig访问

// 显示保存的链接
function displaySavedLinks() {
	const container = document.getElementById('savedLinks');
	if (!container) return;

	let savedLinks;
	try {
		savedLinks = JSON.parse(localStorage.getItem('savedLinks') || '[]');
	} catch {
		savedLinks = [];
	}
	if (!Array.isArray(savedLinks)) savedLinks = [];

	container.innerHTML = '';
	if (savedLinks.length === 0) {
		const emptyMessage = document.createElement('p');
		emptyMessage.style.color = '#666';
		emptyMessage.style.textAlign = 'center';
		emptyMessage.style.padding = '20px';
		emptyMessage.textContent = '暂无保存的链接';
		container.appendChild(emptyMessage);
		return;
	}

	savedLinks.forEach(link => {
		if (!link || typeof link.name !== 'string' || typeof link.url !== 'string') return;

		const item = document.createElement('div');
		item.className = 'saved-link-item';

		const info = document.createElement('div');
		info.className = 'link-info';

		const name = document.createElement('div');
		name.className = 'link-name';
		name.textContent = link.name;

		const urlElement = document.createElement('div');
		urlElement.className = 'link-url';
		try {
			const parsedUrl = new URL(link.url);
			if (['http:', 'https:'].includes(parsedUrl.protocol)) {
				const anchor = document.createElement('a');
				anchor.href = parsedUrl.href;
				anchor.target = '_blank';
				anchor.rel = 'noopener noreferrer';
				anchor.textContent = link.url;
				urlElement.appendChild(anchor);
			} else {
				urlElement.textContent = link.url;
			}
		} catch {
			urlElement.textContent = link.url;
		}

		const time = document.createElement('div');
		time.className = 'link-time';
		const timestamp = link.timestamp ? new Date(link.timestamp) : null;
		const savedAt = timestamp && !Number.isNaN(timestamp.getTime())
			? timestamp.toLocaleString()
			: '未知';
		time.textContent = '保存时间: ' + savedAt;

		info.appendChild(name);
		info.appendChild(urlElement);
		info.appendChild(time);

		const actions = document.createElement('div');
		actions.className = 'link-actions';

		const copyButton = document.createElement('button');
		copyButton.type = 'button';
		copyButton.className = 'copy-link-btn';
		copyButton.title = '复制链接';
		copyButton.textContent = '📋';
		copyButton.addEventListener('click', () => copyLinkToClipboard(link.url));

		const deleteButton = document.createElement('button');
		deleteButton.type = 'button';
		deleteButton.className = 'delete-link-btn';
		deleteButton.textContent = '删除';
		deleteButton.addEventListener('click', () => deleteLink(link.name));

		actions.appendChild(copyButton);
		actions.appendChild(deleteButton);
		item.appendChild(info);
		item.appendChild(actions);
		container.appendChild(item);
	});
}

// 切换转换模式
function switchConversionMode() {
	const mode = document.querySelector(\`input[name="conversionMode"]:checked\`).value;
	const subscriptionInput = document.getElementById(\`subscriptionInput\`);
	const yamlInput = document.getElementById(\`yamlInput\`);
	const base64Input = document.getElementById(\`base64Input\`);
	
	if (mode === \`subscription\`) {
		subscriptionInput.style.display = \`block\`;
		yamlInput.style.display = \`none\`;
		base64Input.style.display = \`none\`;
	} else if (mode === \`yaml\`) {
		subscriptionInput.style.display = \`none\`;
		yamlInput.style.display = \`block\`;
		base64Input.style.display = \`none\`;
	} else {
		subscriptionInput.style.display = \`none\`;
		yamlInput.style.display = \`none\`;
		base64Input.style.display = \`block\`;
	}
}

// 解析代理URL
function parseProxyUrl(url) {
	try {
		if (url.startsWith('vmess://')) {
			// VMess协议解析
			const decoded = atob(url.substring(8));
			const config = JSON.parse(decoded);
			return {
				type: 'vmess',
				server: config.add,
				port: config.port,
				uuid: config.id,
				alterId: config.aid || 0,
				cipher: config.scy || 'auto',
				network: config.net || 'tcp',
				tls: config.tls === 'tls',
				'ws-opts': config.net === 'ws' ? {
					path: config.path || '/',
					headers: { Host: config.host || config.add }
				} : undefined
			};
		} else if (url.startsWith('vless://')) {
			// VLESS协议暂不支持，过滤掉
			return null;
		} else if (url.startsWith('ss://')) {
			// Shadowsocks协议解析
			const decoded = atob(url.substring(5).split('#')[0]);
			const [method, password] = decoded.split(':');
			const [server, port] = password.split('@')[1].split(':');
			return {
				type: 'shadowsocks',
				server: server,
				port: parseInt(port),
				method: method,
				password: password.split('@')[0]
			};
		} else if (url.startsWith('ssr://')) {
			// ShadowsocksR协议解析
			const decoded = atob(url.substring(6));
			const parts = decoded.split(':');
			if (parts.length >= 6) {
				const [server, port, protocol, method, obfs, passwordBase64] = parts;
				const password = atob(passwordBase64.split('/?')[0]);
				return {
					type: 'ssr',
					server: server,
					port: parseInt(port),
					method: method,
					password: password,
					protocol: protocol,
					obfs: obfs
				};
			}
		} else if (url.startsWith('trojan://')) {
			// Trojan协议解析
			const urlObj = new URL(url);
			return {
				type: 'trojan',
				server: urlObj.hostname,
				port: parseInt(urlObj.port) || 443,
				password: urlObj.username,
				sni: urlObj.searchParams.get('sni') || urlObj.hostname,
				'skip-cert-verify': urlObj.searchParams.get('allowInsecure') === '1',
				network: urlObj.searchParams.get('type') || 'tcp',
				'ws-opts': urlObj.searchParams.get('type') === 'ws' ? {
					path: urlObj.searchParams.get('path') || '/'
				} : undefined
			};
		} else if (url.startsWith('hysteria2://') || url.startsWith('hy2://')) {
			// Hysteria2协议解析
			const urlObj = new URL(url);
			return {
				type: 'hysteria2',
				server: urlObj.hostname,
				port: parseInt(urlObj.port) || 443,
				auth: urlObj.username || urlObj.searchParams.get('auth'),
				'skip-cert-verify': urlObj.searchParams.get('insecure') === '1',
				sni: urlObj.searchParams.get('sni') || urlObj.hostname,
				'up-speed': parseInt(urlObj.searchParams.get('upmbps')) || 100,
				'down-speed': parseInt(urlObj.searchParams.get('downmbps')) || 100
			};
		} else if (url.startsWith('tuic://')) {
			// TUIC协议解析
			const urlObj = new URL(url);
			return {
				type: 'tuic',
				server: urlObj.hostname,
				port: parseInt(urlObj.port) || 443,
				uuid: urlObj.username,
				password: urlObj.password,
				version: parseInt(urlObj.searchParams.get('version')) || 5,
				'skip-cert-verify': urlObj.searchParams.get('allow_insecure') === '1',
				sni: urlObj.searchParams.get('sni') || urlObj.hostname,
				alpn: urlObj.searchParams.get('alpn') ? [urlObj.searchParams.get('alpn')] : ['h3']
			};
		} else if (url.startsWith('snell://')) {
			// Snell协议解析
			const urlObj = new URL(url);
			return {
				type: 'snell',
				server: urlObj.hostname,
				port: parseInt(urlObj.port) || 6160,
				psk: urlObj.username,
				version: parseInt(urlObj.searchParams.get('version')) || 4,
				'obfs-opts': {
					mode: urlObj.searchParams.get('obfs') || 'http',
					host: urlObj.searchParams.get('obfs-host') || urlObj.hostname
				}
			};
		} else if (url.startsWith('http://') || url.startsWith('https://')) {
			// HTTP/HTTPS代理解析
			const urlObj = new URL(url);
			return {
				type: 'http',
				server: urlObj.hostname,
				port: parseInt(urlObj.port) || (url.startsWith('https://') ? 443 : 80),
				username: urlObj.username || undefined,
				password: urlObj.password || undefined,
				tls: url.startsWith('https://')
			};
		} else if (url.startsWith('socks5://') || url.startsWith('socks://')) {
			// SOCKS5代理解析
			const urlObj = new URL(url);
			return {
				type: 'socks5',
				server: urlObj.hostname,
				port: parseInt(urlObj.port) || 1080,
				username: urlObj.username || undefined,
				password: urlObj.password || undefined
			};
		}
		return null;
	} catch (error) {
		console.error('解析代理URL失败:', error, 'URL:', url);
		return null;
	}
}

// 转换代理为SOCKS配置
function convertProxyToSocks(proxyInfo, port) {
	if (proxyInfo.type === 'vmess') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy vmess {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    uuid \${proxyInfo.uuid}
    alter_id \${proxyInfo.alterId}
    cipher \${proxyInfo.cipher}
    network \${proxyInfo.network}
  }
}\`;
	} else if (proxyInfo.type === 'vless') {
		// VLESS协议暂不支持
		return null;
	} else if (proxyInfo.type === 'shadowsocks') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy shadowsocks {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    method \${proxyInfo.method}
    password \${proxyInfo.password}
  }
}\`;
	} else if (proxyInfo.type === 'ssr') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy ssr {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    method \${proxyInfo.method}
    password \${proxyInfo.password}
    protocol \${proxyInfo.protocol}
    obfs \${proxyInfo.obfs}
  }
}\`;
	} else if (proxyInfo.type === 'trojan') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy trojan {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    password \${proxyInfo.password}
    sni \${proxyInfo.sni}
    skip_cert_verify \${proxyInfo['skip-cert-verify'] || false}
    network \${proxyInfo.network}
  }
}\`;
	} else if (proxyInfo.type === 'hysteria2') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy hysteria2 {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    auth \${proxyInfo.auth}
    sni \${proxyInfo.sni}
    skip_cert_verify \${proxyInfo['skip-cert-verify'] || false}
    up_speed \${proxyInfo['up-speed']}mbps
    down_speed \${proxyInfo['down-speed']}mbps
  }
}\`;
	} else if (proxyInfo.type === 'tuic') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy tuic {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    uuid \${proxyInfo.uuid}
    password \${proxyInfo.password}
    version \${proxyInfo.version}
    sni \${proxyInfo.sni}
    skip_cert_verify \${proxyInfo['skip-cert-verify'] || false}
  }
}\`;
	} else if (proxyInfo.type === 'snell') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy snell {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    psk \${proxyInfo.psk}
    version \${proxyInfo.version}
    obfs_mode \${proxyInfo['obfs-opts']?.mode || 'http'}
    obfs_host \${proxyInfo['obfs-opts']?.host || proxyInfo.server}
  }
}\`;
	} else if (proxyInfo.type === 'http') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy http {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    username \${proxyInfo.username || ''}
    password \${proxyInfo.password || ''}
    tls \${proxyInfo.tls}
  }
}\`;
	} else if (proxyInfo.type === 'socks5') {
		return \`listener socks-\${port} {
  type socks
  port \${port}
  proxy socks5 {
    server \${proxyInfo.server}
    port \${proxyInfo.port}
    username \${proxyInfo.username || ''}
    password \${proxyInfo.password || ''}
  }
}\`;
	}
	return null;
}

// 文件拖拽功能
function setupFileDrop() {
	// 文件处理配置
	const fileConfigs = [
		{
			elementId: 'yamlInput',
			highlightColor: '#f0f8ff',
			borderColor: null,
			validateFile: () => true,
			onFileLoad: (content, element) => {
				element.value = content;
			}
		},
		{
			elementId: 'inputYAML',
			highlightColor: '#f8f9ff',
			borderColor: '#667eea',
			validateFile: (file) => {
				return file.type === 'text/yaml' || file.name.endsWith('.yaml') || file.name.endsWith('.yml');
			},
			onFileLoad: (content, element) => {
				element.value = content;
				document.querySelector('input[name="conversionMode"][value="yaml"]').checked = true;
				switchConversionMode();
			},
			onInvalidFile: () => {
				alert('请拖拽YAML文件（.yaml或.yml格式）');
			}
		}
	];
	
	// 批量设置拖拽功能
	fileConfigs.forEach(config => {
		const element = document.getElementById(config.elementId);
		if (element) {
			setupElementDrop(element, {
				highlightColor: config.highlightColor,
				borderColor: config.borderColor,
				validateFile: config.validateFile,
				onFileLoad: (content) => config.onFileLoad(content, element),
				onInvalidFile: config.onInvalidFile
			});
		}
	});
	
	// 设置文件上传按钮事件（复用inputYAML的配置）
	const yamlFileInput = document.getElementById('yamlFileInput');
	const inputYAML = document.getElementById('inputYAML');
	if (yamlFileInput && inputYAML) {
		const yamlConfig = fileConfigs.find(config => config.elementId === 'inputYAML');
		yamlFileInput.addEventListener('change', (e) => {
			const file = e.target.files[0];
			if (file) {
				if (yamlConfig.validateFile(file)) {
					const reader = new FileReader();
					reader.onload = (event) => {
						yamlConfig.onFileLoad(event.target.result, inputYAML);
					};
					reader.readAsText(file);
				} else {
					alert('请选择YAML文件（.yaml或.yml格式）');
				}
				// 清空文件输入，允许重复选择同一文件
				e.target.value = '';
			}
		});
	}
}

// 通用的元素拖拽设置函数
function setupElementDrop(element, options) {
	const {
		highlightColor,
		borderColor,
		validateFile,
		onFileLoad,
		onInvalidFile
	} = options;
	
	// 阻止默认行为
	function preventDefaults(e) {
		e.preventDefault();
		e.stopPropagation();
	}
	
	// 高亮显示
	function highlight() {
		if (highlightColor) {
			element.style.backgroundColor = highlightColor;
		}
		if (borderColor) {
			element.style.borderColor = borderColor;
		}
	}
	
	// 取消高亮
	function unhighlight() {
		element.style.backgroundColor = '';
		if (borderColor) {
			element.style.borderColor = '#e0e0e0';
		}
	}
	
	// 处理文件拖拽
	function handleDrop(e) {
		preventDefaults(e);
		unhighlight();
		
		const files = e.dataTransfer.files;
		if (files.length > 0) {
			const file = files[0];
			if (validateFile(file)) {
				const reader = new FileReader();
				reader.onload = (event) => {
					onFileLoad(event.target.result);
				};
				reader.readAsText(file);
			} else if (onInvalidFile) {
				onInvalidFile();
			}
		}
	}
	
	// 绑定事件
	['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
		element.addEventListener(eventName, preventDefaults, false);
	});
	
	['dragenter', 'dragover'].forEach(eventName => {
		element.addEventListener(eventName, highlight, false);
	});
	
	['dragleave', 'drop'].forEach(eventName => {
		element.addEventListener(eventName, unhighlight, false);
	});
	
	element.addEventListener('drop', handleDrop, false);
}


async function checkSources(button){
 const report=document.getElementById('sourceReport');
 button.disabled=true;
 report.textContent='正在检测已保存的上游订阅…';
 try{
  const res=await fetch(location.pathname+'?sourceStatus',{cache:'no-store'});
  if(!res.ok)throw Error();
  const rows=await res.json();
  report.textContent=rows.map(row=>'第 '+row.line+' 行 · '+(row.count?row.count+' 个节点':
   row.status===200?'未识别到节点链接':row.status?'HTTP '+row.status:'连接失败或超时')).join('\\n')||'没有上游订阅链接';
 }catch{report.textContent='检测失败，请稍后重试'}
 finally{button.disabled=false}
}

function guestInputs(){return Array.from(document.querySelectorAll('#guestList input'))}
function guestDirty(){return guestInputs().some(el=>el.checked!==el.defaultChecked)}
async function saveGuest(button){
 const input=document.getElementById('content'),status=document.getElementById('guestStatus');
 if(input.value!==input.defaultValue){status.textContent='请先保存节点来源';return}
 const selected=guestInputs().filter(el=>el.checked).map(el=>Number(el.value));
 button.disabled=true;
 try{
  const res=await fetch(location.pathname+'?guestSources',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({base:input.defaultValue,selected})});
  if(!res.ok||await res.text()!=='已保存')throw Error(res.status===409?'来源已变化，请刷新页面':'保存失败，请重试');
  guestInputs().forEach(el=>el.defaultChecked=selected.includes(Number(el.value)));
  document.getElementById('guestCount').textContent=selected.length;
  status.textContent='已保存 · 访客可用 '+selected.length+' 个来源';
 }catch(err){status.textContent=err.message}
 finally{button.disabled=false}
}
async function saveContent(button){
 const input=document.getElementById('content'),status=document.getElementById('saveStatus');
 const body=input.value;
 if(body===input.defaultValue){status.textContent='内容没有变化';return}
 if(guestDirty()&&!confirm('保存节点来源将重载列表，未保存的访客勾选会丢失。继续吗？'))return;
 if(!body.trim()&&!confirm('确定清空全部节点来源？'))return;
 button.disabled=true;status.textContent='正在保存…';
 try{
  const res=await fetch(location.pathname,{method:'POST',body,headers:{'Content-Type':'text/plain;charset=UTF-8'}});
  if(!res.ok||await res.text()!=='保存成功')throw Error('请检查网络后重试');
  input.defaultValue=body;status.textContent='已保存';guestInputs().forEach(el=>el.defaultChecked=el.checked);location.reload();
 }catch(err){status.textContent='保存失败 · '+err.message}
 finally{button.disabled=false}
}
window.addEventListener('beforeunload',event=>{
 const input=document.getElementById('content');
 if(guestDirty()||(input&&input.value!==input.defaultValue)){event.preventDefault();event.returnValue=''}
});
// 初始化函数
document.addEventListener('DOMContentLoaded', () => {
	displaySavedLinks();
	
	const modeRadios = document.querySelectorAll('input[name="conversionMode"]');
	modeRadios.forEach(radio => {
		radio.addEventListener('change', switchConversionMode);
	});
	
	switchConversionMode();
	setupFileDrop();
});
					</script>
									<div id="deleteConfirmModal" class="confirm-modal" aria-hidden="true">
						<div class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="deleteConfirmTitle" aria-describedby="deleteConfirmMessage">
							<h3 id="deleteConfirmTitle">确认删除链接</h3>
							<p id="deleteConfirmMessage">确定删除此链接吗？删除后无法恢复。</p>
							<div class="confirm-actions">
								<button type="button" id="deleteCancelBtn" class="confirm-action-btn confirm-cancel-btn">取消</button>
								<button type="button" id="deleteConfirmBtn" class="confirm-action-btn confirm-delete-btn">确认删除</button>
							</div>
						</div>
					</div>
</body>
			</html>
		`;

		return new Response(html, {
			headers: { "Content-Type": "text/html;charset=utf-8", "Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer", "X-Frame-Options":"DENY" }
		});
	} catch (error) {
		console.error('处理请求时发生错误:', error);
		return new Response('服务器错误: ' + error.message, {
			status: 500,
			headers: { "Content-Type": "text/plain;charset=utf-8" }
		});
	}
}


const ROUTE_KEY = 'v2rayN-routing-v1.json';
const INITIAL_RULES = [
  {
    "Port": "443",
    "Network": "udp",
    "OutboundTag": "block",
    "Enabled": true,
    "Remarks": "阻断udp443"
  },
  {
    "OutboundTag": "direct",
    "Domain": [
      "full:persistent.oaistatic.com"
    ],
    "Enabled": true,
    "Remarks": "OpenAI persistent assets direct"
  },
  {
    "OutboundTag": "proxy",
    "Domain": [
      "geosite:google"
    ],
    "Enabled": true,
    "Remarks": "代理Google"
  },
  {
    "OutboundTag": "direct",
    "Ip": [
      "geoip:private"
    ],
    "Enabled": true,
    "Remarks": "绕过局域网IP"
  },
  {
    "OutboundTag": "direct",
    "Domain": [
      "geosite:private"
    ],
    "Enabled": true,
    "Remarks": "绕过局域网域名"
  },
  {
    "OutboundTag": "direct",
    "Ip": [
      "223.5.5.5",
      "223.6.6.6",
      "2400:3200::1",
      "2400:3200:baba::1",
      "119.29.29.29",
      "1.12.12.12",
      "120.53.53.53",
      "2402:4e00::",
      "2402:4e00:1::",
      "180.76.76.76",
      "2400:da00::6666",
      "114.114.114.114",
      "114.114.115.115",
      "114.114.114.119",
      "114.114.115.119",
      "114.114.114.110",
      "114.114.115.110",
      "180.184.1.1",
      "180.184.2.2",
      "101.226.4.6",
      "218.30.118.6",
      "123.125.81.6",
      "140.207.198.6",
      "1.2.4.8",
      "210.2.4.8",
      "52.80.66.66",
      "117.50.22.22",
      "2400:7fc0:849e:200::4",
      "2404:c2c0:85d8:901::4",
      "117.50.10.10",
      "52.80.52.52",
      "2400:7fc0:849e:200::8",
      "2404:c2c0:85d8:901::8",
      "117.50.60.30",
      "52.80.60.30"
    ],
    "Enabled": true,
    "Remarks": "绕过中国公共DNSIP"
  },
  {
    "OutboundTag": "direct",
    "Domain": [
      "domain:alidns.com",
      "domain:doh.pub",
      "domain:dot.pub",
      "domain:360.cn",
      "domain:onedns.net"
    ],
    "Enabled": true,
    "Remarks": "绕过中国公共DNS域名"
  },
  {
    "OutboundTag": "direct",
    "Ip": [
      "geoip:cn"
    ],
    "Enabled": true,
    "Remarks": "绕过中国IP"
  },
  {
    "OutboundTag": "direct",
    "Domain": [
      "geosite:cn"
    ],
    "Enabled": true,
    "Remarks": "绕过中国域名"
  }
];
const escapeHtml = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

async function routeKey(secret) {
 const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('v2rayN-routing-v1\0' + secret));
 return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('');
}

function validateRoutes(items) {
 if (!Array.isArray(items) || !items.length || items.length > 512) throw Error('请保留 1 至 512 条规则');
 const arrays = ['Ip','Domain','Protocol','Process','InboundTag'];
 const keys = [...arrays,'Port','Network','OutboundTag','Enabled','Remarks','Id'];
 items.forEach((r,i) => {
  function fail(msg){throw Error('第 '+(i+1)+' 条规则 · '+msg)}
  if (!r || typeof r !== 'object' || Array.isArray(r)) fail('需要规则对象');
  for (const k of Object.keys(r)) if(!keys.includes(k)) fail('不支持字段 '+k);
  if(!['proxy','direct','block'].includes(r.OutboundTag)) fail('请选择代理、直连或阻断');
  if(typeof r.Enabled !== 'boolean') fail('启用状态错误');
  for(const k of ['Remarks','Id','Port','Network']) if(k in r && typeof r[k]!=='string') fail(k+' 需要文本');
  for(const k of arrays) if(k in r && (!Array.isArray(r[k]) || !r[k].length || r[k].some(v=>typeof v!=='string'||!v.trim()))) fail(k+' 需要非空文本列表');
  if(r.Network && !['udp','tcp','tcp,udp','udp,tcp'].includes(r.Network)) fail('网络类型无效');
  if(r.Port && r.Port.split(',').some(v=>{
    if(!/^\d{1,5}(-\d{1,5})?$/.test(v))return true;
    const [a,b=a]=v.split('-').map(Number);
    return a<1||b>65535||a>b;
  })) fail('端口须在 1 至 65535 之间');
  if(!r.Port && !r.Network && !arrays.some(k=>r[k])) fail('缺少匹配条件');
 });
 return items;
}

async function routingResponse(request,env,url,owner,guest) {
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 const fail=(msg,status)=>new Response(msg,{status,headers});
 const token=url.searchParams.get('token');
 const admin=owner && (token===owner || url.pathname==='/'+owner);
 const read=admin || (guest && token===guest) || (owner && url.searchParams.get('key')===await routeKey(owner));
 if(!read) return fail('未授权',403);
 const write=request.method==='POST';
 if(write && (!admin || request.headers.get('Origin')!==url.origin || request.headers.get('X-Route-Editor')!=='1'))return fail('仅管理员可保存',403);
 if(!write && !['GET','HEAD'].includes(request.method))return fail('不支持此操作',405);
 if(!env.KV) return fail('未绑定 KV',503);
 try {
  const raw=await env.KV.get(ROUTE_KEY);
  let rules=raw===null ? INITIAL_RULES : validateRoutes(JSON.parse(raw));
  if(write){
   if(Number(request.headers.get('Content-Length'))>524288)return fail('内容过大',413);
   const body=await request.text();
   if(body.length>524288)return fail('内容过大',413);
   try{
    const change=JSON.parse(body);
    if(JSON.stringify(change.base)!==JSON.stringify(rules))return fail('规则已更新，请刷新后重试',409);
    rules=validateRoutes(change.rules);
   }catch(error){return fail(error.message,400)}
   await env.KV.put(ROUTE_KEY,JSON.stringify(rules));
  }
  headers['Content-Type']='application/json; charset=utf-8';
  if(!write) headers['Content-Disposition']="attachment; filename=CF-routing.json; filename*=UTF-8''"+encodeURIComponent('CF-智能分流.json');
  return new Response(request.method==='HEAD'?null:JSON.stringify(rules,null,2),{headers});
 }catch{return fail('规则存储暂不可用，请稍后重试',503)}
}
const ROUTE_EDITOR = String.raw`
function routeEditor() {
 const $=id=>document.getElementById(id), panel=$('routePanel'), list=$('routeList'), msg=$('routeMsg');
 const link=new URL(panel.dataset.read,location.origin).href;
 let base, rules, busy=false;
 const labels={direct:'直连',proxy:'代理',block:'阻断'};
 function report(text,error=false){msg.textContent=text;msg.style.color=error?'#b63833':'#126753'}
 function btn(name,run,desc=name){
  const el=document.createElement('button');el.type='button';el.textContent=name;el.title=desc;el.setAttribute('aria-label',desc);el.onclick=run;return el;
 }
 function render(){
  list.replaceChildren();
  rules.forEach((r,i)=>{
   const row=document.createElement('div');row.className='ruleRow';row.dataset.kind=r.OutboundTag;
   const name=document.createElement('div'), small=document.createElement('small'), tag=document.createElement('span');
   name.textContent=r.Remarks||'未命名规则';
   const matches=[r.Network,r.Port,...(r.Domain||[]),...(r.Ip||[]),...(r.Protocol||[]),...(r.Process||[]),...(r.InboundTag||[])].filter(Boolean);
   small.textContent=matches.slice(0,2).join(' · ')+(matches.length>2?' 等 '+matches.length+' 项':'');
   name.append(small);tag.textContent=r.Enabled?labels[r.OutboundTag]:'停用';
   const move=offset=>{rules.splice(i+offset,0,...rules.splice(i,1));render()};
   const up=btn('↑',()=>move(-1),'上移第 '+(i+1)+' 条'),down=btn('↓',()=>move(1),'下移第 '+(i+1)+' 条');
   up.disabled=i===0;down.disabled=i===rules.length-1;
   const seq=document.createElement('b');seq.textContent=String(i+1).padStart(2,'0');row.append(seq,name,tag,up,down,btn('编辑',()=>edit(i)));
   list.append(row);
  });
  const dirty=JSON.stringify(base)!==JSON.stringify(rules);
  $('routeTotal').textContent=rules.length+' 条规则';
  $('routeSave').disabled=$('routeUndo').disabled=!dirty;
  $('routeCopy').disabled=$('routeDownload').disabled=dirty;
  report(dirty?'尚未发布，保存后可下载或复制链接。':'已加载当前版本');
 }
 let index;
 function edit(i){
  index=i;
  const r=rules[i]||{Enabled:true,OutboundTag:'direct'};
  $('ruleTitle').textContent=rules[i]?'编辑第 '+(i+1)+' 条规则':'新增规则';
  for(const k of ['Remarks','OutboundTag','Network','Port','Domain','Ip','Protocol','Process','InboundTag']){
   $('r'+k).value=Array.isArray(r[k])?r[k].join('\n'):r[k]||'';
  }
  $('rEnabled').checked=r.Enabled;$('ruleDelete').hidden=!rules[i];$('ruleError').textContent='';$('ruleDialog').showModal();
 }
 $('ruleForm').onsubmit=e=>{
  e.preventDefault();
  const r={Enabled:$('rEnabled').checked};
  for(const k of ['Remarks','OutboundTag','Network','Port','Domain','Ip','Protocol','Process','InboundTag']){
   const val=$('r'+k).value.trim();
   if(val)r[k]=['Remarks','OutboundTag','Network','Port'].includes(k)?val:val.split('\n').map(x=>x.trim()).filter(Boolean);
  }
  try{validateRoutes([r])}catch(err){$('ruleError').textContent=err.message;return}
  rules[index]=r;$('ruleDialog').close();render();
 };
 $('ruleDelete').onclick=()=>{
  if(rules.length===1){$('ruleError').textContent='至少保留一条规则';return}
  if(confirm('从草稿中删除此规则？')){rules.splice(index,1);$('ruleDialog').close();render()}
 };
 $('routeAdd').onclick=()=>edit(rules.length);
 $('routeUndo').onclick=()=>{if(confirm('撤销全部未保存的修改？')){rules=structuredClone(base);render()}};
 $('routeCopy').onclick=async()=>{try{await navigator.clipboard.writeText(link);report('已复制只读链接，可在 v2rayN 中从 URL 导入')}catch{prompt('复制只读链接',link)}};
 $('routeDownload').onclick=()=>{
  const a=document.createElement('a');a.download='CF-智能分流.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(base,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 };
 async function sync(save){
  if(busy)return;
  busy=true;$('routeBody').inert=true;report(save?'正在发布…':'正在读取…');
  try{
   const res=await fetch(save?location.pathname+'?routing':link,save?{method:'POST',headers:{'X-Route-Editor':'1','Content-Type':'application/json'},body:JSON.stringify({base,rules})}:{cache:'no-store'});
   if(!res.ok)throw Error((await res.text()).slice(0,140));
   base=validateRoutes(await res.json());rules=structuredClone(base);render();
   $('routeBody').hidden=false;$('routeRetry').hidden=true;
   if(save)report('已保存。各地缓存同步可能有延迟，请稍后在 v2rayN 重新导入。');
  }catch(e){report('操作失败 · '+e.message,true);$('routeRetry').hidden=!!base}
  finally{busy=false;$('routeBody').inert=false}
 }
 $('routeSave').onclick=()=>sync(true);$('routeRetry').onclick=()=>sync(false);
 window.addEventListener('beforeunload',e=>{if(JSON.stringify(base)!==JSON.stringify(rules)){e.preventDefault();e.returnValue=''}});
 sync(false);
}
`;

function subscriptionCards(origin,secret,guest) {
 const formats=[['自适应','remarks=ala-vps','按客户端选择格式'],['Base64','b64','v2rayN 普通节点'],['Clash','clash','Mihomo 配置'],['sing-box','sb','原生 JSON 配置'],['Surge','surge','外部转换'],['Loon','loon','外部转换']];
 const prefix=guest?origin+'/sub?token='+encodeURIComponent(secret)+'&':origin+'/'+secret+'?';
 return '<div class="subscription-grid">'+formats.map(([title,q,note],i)=>
  '<button class="sub-item" data-url="'+escapeHtml(prefix+q)+'" onclick="copyToClipboard(this.dataset.url,this.lastElementChild.id)">'+title+'<small>'+note+'</small><span class="qr-container" id="'+(guest?'guest_':'qrcode_')+i+'"></span></button>'
 ).join('')+'</div>';
}
