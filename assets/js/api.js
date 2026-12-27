(() => {
  'use strict';

  const CONFIG = window.HTN_CONFIG;

  class HTNApiError extends Error {
    constructor(message, options = {}) {
      super(message);
      this.name = 'HTNApiError';
      Object.assign(this, options);
    }
  }

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function safeJsonParse(text) {
    try { return JSON.parse(text); } catch { return null; }
  }

  function decodeJwt(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    try {
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=');
      const decoded = decodeURIComponent(
        atob(padded)
          .split('')
          .map(c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
          .join('')
      );
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }

  function looksLikeToken(value) {
    return typeof value === 'string' && value.length > 24 && (
      value.split('.').length === 3 || /^Bearer\s+/i.test(value)
    );
  }

  function normalizeToken(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/^Bearer\s+/i, '').trim();
  }

  function findTokenDeep(value, depth = 0) {
    if (depth > 5 || value == null) return '';
    if (looksLikeToken(value)) return normalizeToken(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findTokenDeep(item, depth + 1);
        if (found) return found;
      }
      return '';
    }
    if (typeof value !== 'object') return '';

    const preferred = [
      'token', 'access_token', 'accessToken', 'jwt', 'JWT', 'BearerToken',
      'bearerToken', 'authorization', 'Authorization'
    ];
    for (const key of preferred) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const found = findTokenDeep(value[key], depth + 1);
        if (found) return found;
      }
    }
    for (const item of Object.values(value)) {
      const found = findTokenDeep(item, depth + 1);
      if (found) return found;
    }
    return '';
  }

  function normalizeBaseUrl(url) {
    if (!url || typeof url !== 'string') return '';
    let value = url.trim().replace(/^['"]|['"]$/g, '');
    if (!/^https?:\/\//i.test(value)) return '';
    return value.replace(/\/+$/, '');
  }

  function findApiBaseDeep(value, depth = 0) {
    if (depth > 5 || value == null) return '';
    if (typeof value === 'string') return normalizeBaseUrl(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findApiBaseDeep(item, depth + 1);
        if (found) return found;
      }
      return '';
    }
    if (typeof value !== 'object') return '';

    const preferred = [
      'HTN_API', 'htn_api', 'API', 'api', 'api_url', 'url_api', 'URL_API',
      'baseURL', 'baseUrl', 'base_url', 'url', 'URL'
    ];
    for (const key of preferred) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const direct = normalizeBaseUrl(value[key]);
        if (direct) return direct;
        const nested = findApiBaseDeep(value[key], depth + 1);
        if (nested) return nested;
      }
    }
    return '';
  }

  // O APK antigo possui as chaves Servicos, Servico, URL e AMBIENTE e
  // explicitamente trata erro de JSON.parse de Servicos. Na prática o campo
  // pode chegar como JSON serializado, array de serviços ou objeto agrupado.
  function parseMaybeJson(value, depth = 0) {
    if (depth > 3 || value == null) return value;
    if (typeof value !== 'string') return value;
    const text = value.trim();
    if (!text) return value;
    if (!/^[\[{]/.test(text)) return value;
    const parsed = safeJsonParse(text);
    if (parsed == null) return value;
    return typeof parsed === 'string' ? parseMaybeJson(parsed, depth + 1) : parsed;
  }

  function normalizeServicesCandidate(value) {
    let parsed = parseMaybeJson(value);
    if (parsed && typeof parsed === 'object') {
      // Alguns retornos encapsulam novamente em Servicos/servicos.
      const nested = parsed.Servicos ?? parsed.servicos;
      if (nested !== undefined && nested !== parsed) {
        const normalizedNested = normalizeServicesCandidate(nested);
        if (normalizedNested) return normalizedNested;
      }
      return parsed;
    }
    return null;
  }

  function findServices(payload = {}, response = {}) {
    const candidates = [
      payload?.Servicos, payload?.servicos,
      response?.Servicos, response?.servicos,
      response?.data?.Servicos, response?.data?.servicos,
      response?.payload?.Servicos, response?.payload?.servicos
    ];
    for (const candidate of candidates) {
      const normalized = normalizeServicesCandidate(candidate);
      if (normalized) return normalized;
    }
    return {};
  }

  function normalizeEnvironmentCode(value) {
    const env = String(value || '').trim().toUpperCase();
    if (!env) return '';
    if (['P','PRD','PROD','PRODUCAO','PRODUÇÃO','PRODUCTION'].includes(env)) return 'P';
    if (['H','HML','HOMOLOG','HOMOLOGACAO','HOMOLOGAÇÃO','HOMOLOGATION'].includes(env)) return 'H';
    return env;
  }

  function readEnvironment(payload = {}, response = {}, selectedEnvironment = '') {
    const raw = pick(payload, ['AMBIENTE','ambiente','environment','Environment'], '') ||
      pick(response, ['AMBIENTE','ambiente','environment','Environment'], '') ||
      pick(response?.data, ['AMBIENTE','ambiente','environment','Environment'], '');
    const value = normalizeEnvironmentCode(raw);
    if (value) return value;
    return normalizeEnvironmentCode(CONFIG.SERVICE_ENVIRONMENTS?.[selectedEnvironment] ||
      (selectedEnvironment === 'homologation' ? 'H' : 'P'));
  }

  function serviceRowUrl(row, name, environment = '') {
    if (!row || typeof row !== 'object') return '';
    const serviceName = String(pick(row, ['Servico','servico','SERVICO','service','Service','nome','Nome'], '')).trim();
    const rowEnv = normalizeEnvironmentCode(pick(row, ['AMBIENTE','ambiente','Environment','environment','env'], ''));
    if (serviceName && serviceName.toUpperCase() !== String(name).toUpperCase()) return '';
    if (environment && rowEnv && rowEnv !== normalizeEnvironmentCode(environment)) return '';
    return normalizeBaseUrl(pick(row, ['URL','Url','url','URI','uri','Endereco','endereco','host'], ''));
  }

  function getServiceUrl(services, name, environment = '') {
    services = normalizeServicesCandidate(services) || services;
    if (!services || typeof services !== 'object') return '';

    // Formato do APK antigo: [{ Servico, URL, AMBIENTE }, ...].
    if (Array.isArray(services)) {
      const exact = services.find(row => serviceRowUrl(row, name, environment));
      if (exact) return serviceRowUrl(exact, name, environment);
      const anyEnv = services.find(row => serviceRowUrl(row, name, ''));
      if (anyEnv) return serviceRowUrl(anyEnv, name, '');
      return '';
    }

    // Alguns backends serializam array como objeto com índices numéricos.
    const numericRows = Object.keys(services).every(k => /^\d+$/.test(k)) ? Object.values(services) : [];
    if (numericRows.length) {
      const fromRows = getServiceUrl(numericRows, name, environment);
      if (fromRows) return fromRows;
    }

    // Formatos modernos/alternativos: servicos.P.HTN_API ou HTN_API direto.
    const env = normalizeEnvironmentCode(environment);
    const groups = [
      env ? services?.[env] : null,
      services?.P, services?.H,
      services?.production, services?.producao,
      services?.homologation, services?.homologacao,
      services
    ].filter(v => v && typeof v === 'object' && !Array.isArray(v));

    for (const group of groups) {
      const direct = normalizeBaseUrl(group?.[name]);
      if (direct) return direct;
      const lower = Object.entries(group).find(([key]) => key.toUpperCase() === String(name).toUpperCase());
      const lowerUrl = normalizeBaseUrl(lower?.[1]);
      if (lowerUrl) return lowerUrl;
      const rowUrl = serviceRowUrl(group, name, environment);
      if (rowUrl) return rowUrl;
    }
    return '';
  }

  function pick(obj, keys, fallback = '') {
    if (!obj || typeof obj !== 'object') return fallback;
    for (const key of keys) {
      const value = obj[key];
      if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
    return fallback;
  }

  function normalizeUser(payload = {}, response = {}) {
    const sources = [payload, response?.usuario, response?.user, response?.data, response].filter(Boolean);
    const get = keys => {
      for (const src of sources) {
        const value = pick(src, keys, undefined);
        if (value !== undefined) return value;
      }
      return '';
    };
    return {
      id: get(['cod_usuario', 'codigoUsuario', 'usuario_cod', 'user_id', 'userId', 'id', 'sub']),
      name: get(['usuario_nome', 'nome_usuario', 'nome', 'name', 'username', 'usuario', 'user']),
      username: get(['htn_user', 'login', 'username', 'usuario', 'user']),
      filial: get(['filial_cod', 'cod_filial', 'filial', 'userFilial']),
      filialName: get(['filial_nome', 'filial_fantasia', 'nome_filial']),
      department: get(['usu_departamento', 'departamento', 'department']),
      role: get(['perfil', 'role', 'nivel', 'tipo_usuario'])
    };
  }

  // O frontend continua em JavaScript, mas o transporte e feito pelo PHP na mesma origem.
  // Nao use o destino remoto diretamente: CORS/mixed content bloquearia a consulta.
  async function browserRequestUrl(original) {
    return window.HTN_WEB_GATEWAY?.resolve ? await window.HTN_WEB_GATEWAY.resolve(original) : original;
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new HTNApiError('Tempo esgotado ao conectar com a API.', { kind: 'timeout', url, cause: error });
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function parseResponse(response) {
    const contentType = response.headers.get('content-type') || '';
    if(/^image\/(jpeg|png|webp|gif|avif)/i.test(contentType)){
      const bytes=new Uint8Array(await response.arrayBuffer());let raw='';
      for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return 'data:'+contentType.split(';')[0]+';base64,'+btoa(raw);
    }
    const text = await response.text();
    if (!text) return null;
    if (contentType.includes('application/json')) {
      return safeJsonParse(text) ?? text;
    }
    return safeJsonParse(text) ?? text;
  }

  function extractApiMessage(data, fallback = 'Erro na requisição.') {
    if (data && typeof data === 'object') {
      return data.Erro || data.Mensagem || data.message || data.msg || data.error || fallback;
    }
    return String(data || '').trim() || fallback;
  }

  class HTNApiClient {
    constructor() {
      this.session = null;
      this.environment = CONFIG.ENVIRONMENT_DEFAULT;
      this.apiBaseOverride = '';
      this.clearSession();
    }

    restoreSession() {
      const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.session) || sessionStorage.getItem(CONFIG.STORAGE_KEYS.session);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        if (!parsed?.token) return null;
        const payload = decodeJwt(parsed.token);
        if (payload?.exp && Date.now() >= Number(payload.exp) * 1000) {
          this.clearSession();
          return null;
        }
        const finalPayload = payload || parsed.payload || {};
        const services = findServices(finalPayload, parsed.rawResponse || parsed);
        const serviceEnvironment = parsed.serviceEnvironment || readEnvironment(finalPayload, parsed, parsed.environment || this.environment);
        const apiBase = this.apiBaseOverride || getServiceUrl(services, 'HTN_API', serviceEnvironment) || normalizeBaseUrl(parsed.apiBase);
        const apiFailover = getServiceUrl(services, 'HTN_API_FAILOVER', serviceEnvironment) || normalizeBaseUrl(parsed.apiFailover);
        this.session = { ...parsed, payload: finalPayload, services, serviceEnvironment, apiBase: apiBase || parsed.apiBase || '', apiFailover };
        return this.session;
      } catch {
        this.clearSession();
        return null;
      }
    }

    persistSession(session, remember = true) {
      const key = CONFIG.STORAGE_KEYS.session;
      this.session=session;
      const serializable = { ...session };
      delete serializable.rawResponse;
      if (remember) {
        localStorage.setItem(key, JSON.stringify(serializable));
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, JSON.stringify(serializable));
        localStorage.removeItem(key);
      }
    }

    clearSession() {
      this.session = null;
      localStorage.removeItem(CONFIG.STORAGE_KEYS.session);
      sessionStorage.removeItem(CONFIG.STORAGE_KEYS.session);
    }

    setEnvironment(environment) {
      if (!CONFIG.LOGIN[environment]) return;
      this.environment = environment;
      localStorage.setItem(CONFIG.STORAGE_KEYS.environment, environment);
    }

    setApiBaseOverride(value) {
      this.apiBaseOverride = normalizeBaseUrl(value);
      if (this.apiBaseOverride) localStorage.setItem(CONFIG.STORAGE_KEYS.apiOverride, this.apiBaseOverride);
      else localStorage.removeItem(CONFIG.STORAGE_KEYS.apiOverride);
    }

    getLoginHosts() {
      return CONFIG.LOGIN[this.environment] || CONFIG.LOGIN.production;
    }

    get apiBase() {
      return this.apiBaseOverride || this.session?.apiBase || '';
    }

    get apiFailover() {
      return this.session?.apiFailover || '';
    }

    getService(name) {
      return getServiceUrl(
        this.session?.services || this.session?.payload?.Servicos || this.session?.payload?.servicos || {},
        name,
        this.session?.serviceEnvironment || readEnvironment(this.session?.payload || {}, {}, this.environment)
      );
    }

    assertBrowserCanCall(baseUrl) {
      if (!baseUrl) throw new HTNApiError('URL da API não definida.', { kind: 'config' });
      if (location.protocol === 'https:' && /^http:\/\//i.test(baseUrl)) {
        throw new HTNApiError(
          'A chamada nao passou pelo servidor PHP. Confira a hospedagem e o arquivo api/proxy.php.',
          { kind: 'mixed-content', url: baseUrl }
        );
      }
    }

    async login(username, password, { remember = true, environment = this.environment } = {}) {
      this.setEnvironment(environment);
      const hosts = this.getLoginHosts();
      const attempts = [hosts.primary];
      if (hosts.failover && hosts.failover !== hosts.primary) attempts.push(hosts.failover);

      let lastError = null;
      for (let i = 0; i < attempts.length; i++) {
        const host = attempts[i];
        const url = `${host}${CONFIG.LOGIN.path}`;
        try {
          const fetchUrl = await browserRequestUrl(url);
          this.assertBrowserCanCall(fetchUrl);
          const response = await fetchWithTimeout(fetchUrl, {
            method: 'POST',
            headers: {
              'Accept': 'application/json, text/plain, */*',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ htn_user: username, htn_pass: password }),
            credentials: 'same-origin',
            cache: 'no-store'
          }, 18000);

          const body = await parseResponse(response);

          if (response.status === 401 || response.status === 403) {
            throw new HTNApiError('Usuário ou senha inválidos.', { status: response.status, kind: 'credentials', response: body, url });
          }

          if (!response.ok) {
            const message = typeof body === 'object' && body
              ? (body.message || body.msg || body.error || `Erro HTTP ${response.status}`)
              : (String(body || '').trim() || `Erro HTTP ${response.status}`);
            throw new HTNApiError(message, { status: response.status,
              kind: body?.code === 'host_denied' ? 'host-denied' : body?.code === 'upstream_unreachable' ? 'upstream-unreachable' : 'http', response: body, url });
          }

          const token = findTokenDeep(body);
          if (!token) {
            throw new HTNApiError('O login respondeu, mas nenhum token de autenticação foi encontrado.', { kind: 'token', response: body, url });
          }

          const payload = decodeJwt(token) || {};
          const services = findServices(payload, body || {});
          const serviceEnvironment = readEnvironment(payload, body || {}, environment);
          const serviceApi = getServiceUrl(services, 'HTN_API', serviceEnvironment);
          const serviceFailover = getServiceUrl(services, 'HTN_API_FAILOVER', serviceEnvironment);
          // Não use o host de login como API por padrão: no APK antigo login e HTN_API são serviços distintos.
          const apiBase = this.apiBaseOverride || serviceApi || findApiBaseDeep(payload) || findApiBaseDeep(body);
          const user = normalizeUser(payload, body || {});
          if (!user.username) user.username = username;
          if (!user.name) user.name = username;

          const session = {
            token,
            apiBase: normalizeBaseUrl(apiBase),
            apiFailover: normalizeBaseUrl(serviceFailover),
            services,
            serviceEnvironment,
            environment,
            loginHost: host,
            createdAt: Date.now(),
            payload,
            user
          };
          this.session = session;
          this.persistSession(session, remember);
          return { ...session, rawResponse: body };
        } catch (error) {
          lastError = this.normalizeNetworkError(error, url);
          const shouldFailover = i < attempts.length - 1 && (
            lastError.kind === 'network' || lastError.kind === 'timeout' ||
            lastError.kind === 'mixed-content' || (lastError.status && lastError.status >= 500)
          );
          if (!shouldFailover) throw lastError;
          await sleep(250);
        }
      }
      throw lastError || new HTNApiError('Falha ao realizar login.', { kind: 'unknown' });
    }

    async loginWithId(htnId, { remember = true, environment = this.environment } = {}) {
      this.setEnvironment(environment);
      const hosts = this.getLoginHosts();
      const attempts = [hosts.primary, hosts.failover].filter((v, i, a) => v && a.indexOf(v) === i);
      let lastError = null,primaryError=null;
      for (let i = 0; i < attempts.length; i++) {
        const host = attempts[i];
        const url = `${host}${CONFIG.LOGIN.path}`;
        try {
          const fetchUrl = await browserRequestUrl(url);
          this.assertBrowserCanCall(fetchUrl);
          const response = await fetchWithTimeout(fetchUrl, {
            method: 'POST',
            headers: { 'Accept':'application/json, text/plain, */*', 'Content-Type':'application/json' },
            body: JSON.stringify({ htn_id: htnId }),
            credentials: 'same-origin',
            cache: 'no-store'
          }, 18000);
          const body = await parseResponse(response);
          const effectiveStatus=body?.gateway_build==='20261219.5'?Number(body.gateway_http_status)||response.status:response.status;
          if (!response.ok||effectiveStatus>=400) {
            const kind = body?.code === 'host_denied' ? 'host-denied' :
              body?.code === 'upstream_unreachable' ? 'upstream-unreachable' : 'http';
            throw new HTNApiError(extractApiMessage(body, `Erro HTTP ${response.status}`),
              {status:effectiveStatus, kind, response:body, url});
          }
          const token = findTokenDeep(body);
          if (!token) throw new HTNApiError('O login respondeu, mas nenhum token foi encontrado.', {kind:'token', response:body, url});
          const payload = decodeJwt(token) || {};
          const services = findServices(payload, body || {});
          const serviceEnvironment = readEnvironment(payload, body || {}, environment);
          const apiBase = this.apiBaseOverride || getServiceUrl(services,'HTN_API', serviceEnvironment) || findApiBaseDeep(payload) || findApiBaseDeep(body);
          const apiFailover = getServiceUrl(services,'HTN_API_FAILOVER', serviceEnvironment);
          const user = normalizeUser(payload, body || {});
          if (!user.username) user.username = htnId;
          if (!user.name) user.name = htnId;
          const session = { token, apiBase:normalizeBaseUrl(apiBase), apiFailover:normalizeBaseUrl(apiFailover), services, serviceEnvironment, environment, loginHost:host, createdAt:Date.now(), payload, user };
          this.session = session;
          this.persistSession(session, remember);
          return { ...session, rawResponse: body };
        } catch (error) {
          lastError = this.normalizeNetworkError(error, url);
          if(i===0)primaryError=lastError;
          const retry = i < attempts.length - 1 && (['network','timeout','mixed-content'].includes(lastError.kind) || (lastError.status && lastError.status >= 500));
          if (!retry) {if(i>0&&primaryError)throw new HTNApiError('Principal: '+primaryError.message+' | Alternativo: '+lastError.message,{status:lastError.status,kind:lastError.kind});throw lastError;}
          await sleep(250);
        }
      }
      throw lastError || new HTNApiError('Falha ao realizar login por HTN ID.', {kind:'unknown'});
    }

    normalizeNetworkError(error, url = '') {
      if (error instanceof HTNApiError) return error;
      const message = String(error?.message || error || 'Erro de rede');
      if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
        return new HTNApiError(
          'Falha ao conectar à API pelo PHP. Confira diagnostico.php e o acesso da hospedagem à rede HTN.',
          { kind: 'network', url, cause: error }
        );
      }
      return new HTNApiError(message, { kind: 'unknown', url, cause: error });
    }

    buildUrl(path, baseOverride = '') {
      if (/^https?:\/\//i.test(path)) return path;
      const base = baseOverride || this.apiBase;
      if (!base) throw new HTNApiError('A base HTN_API não foi encontrada em Servicos/servicos do token.', { kind: 'config' });
      return `${base.replace(/\/+$/, '')}/${String(path || '').replace(/^\/+/, '')}`;
    }

    async requestOnce(base, path, options = {}) {
      const url = this.buildUrl(path, base);
      const fetchUrl = await browserRequestUrl(url);
      this.assertBrowserCanCall(fetchUrl);
      const method = String(options.method || 'GET').toUpperCase();
      const headers = new Headers(options.headers || {});
      headers.set('Accept', 'application/json, text/plain, */*');
      headers.set('Authorization', `Bearer ${this.session.token}`);

      let body = options.body;
      if (body && !(body instanceof FormData) && typeof body !== 'string') {
        headers.set('Content-Type', 'application/json');
        body = JSON.stringify(body);
      }

      const response = await fetchWithTimeout(fetchUrl, {
        method,
        headers,
        body: ['GET', 'HEAD'].includes(method) ? undefined : body,
        credentials: 'same-origin',
        cache: options.cache || 'no-store'
      }, options.timeout || 30000);

      const data = response.status === 204 ? [] : await parseResponse(response);
      const effectiveStatus=data?.gateway_build==='20261219.5'?Number(data.gateway_http_status)||response.status:response.status;
      if (effectiveStatus === 401 || effectiveStatus === 403) {
        throw new HTNApiError('Token ausente, inválido ou sem permissão.', { status: effectiveStatus, kind: 'auth', response: data, url });
      }
      if (!response.ok||effectiveStatus>=400) {
        throw new HTNApiError(extractApiMessage(data, `Erro HTTP ${effectiveStatus}`), { status: effectiveStatus, kind: 'http', response: data, url });
      }
      return { data, status: response.status, url, headers: response.headers };
    }

    async request(path, options = {}) {
      if (!this.session?.token) throw new HTNApiError('Usuário não autenticado.', { kind: 'auth' });

      const bases = [this.apiBase];
      if (this.apiFailover && this.apiFailover !== this.apiBase) bases.push(this.apiFailover);
      let lastError = null;

      for (let i = 0; i < bases.length; i++) {
        try {
          return await this.requestOnce(bases[i], path, options);
        } catch (error) {
          lastError = this.normalizeNetworkError(error, this.buildUrl(path, bases[i]));
          const canFailover = i < bases.length - 1 && (
            ['network','timeout','mixed-content'].includes(lastError.kind) ||
            (lastError.status && lastError.status >= 500)
          );
          if (!canFailover) throw lastError;
          await sleep(180);
        }
      }
      throw lastError || new HTNApiError('Erro na requisição.', { kind:'unknown' });
    }

    get(path, options = {}) { return this.request(path, { ...options, method: 'GET' }); }
    post(path, body, options = {}) { return this.request(path, { ...options, method: 'POST', body }); }
    put(path, body, options = {}) { return this.request(path, { ...options, method: 'PUT', body }); }
    patch(path, body, options = {}) { return this.request(path, { ...options, method: 'PATCH', body }); }
    delete(path, body, options = {}) { return this.request(path, { ...options, method: 'DELETE', body }); }

    async healthCheck() {
      const base = this.apiBase;
      if (!base || !this.session?.token) return { ok: false, reason: 'no-session' };
      try {
        const result = await this.get('/acesso_mobile?id=' + encodeURIComponent(this.session.user?.id || ''), { timeout: 8000 });
        return { ok: true, result };
      } catch (error) {
        return { ok: false, error };
      }
    }
  }

  window.HTNApiError = HTNApiError;
  window.HTNApiUtils = { decodeJwt, findTokenDeep, findApiBaseDeep, findServices, getServiceUrl, readEnvironment, normalizeEnvironmentCode, normalizeUser, normalizeBaseUrl, parseMaybeJson };
  window.HTNApi = new HTNApiClient();
})();
