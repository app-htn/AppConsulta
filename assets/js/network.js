/* HTN Consulta Web: mesma sequência HTTP do APK, usando PHP em vez de Android Bridge. */
(() => {
  'use strict';
  const endpoint = new URL('./api/consulta-proxy-v5.php', document.baseURI);
  let statusPromise = null;
  let lastSuccess = 0;
  async function status() {
    if (navigator.onLine === false) throw new Error('Sem conexão com a internet.');
    if (!/^https?:$/.test(location.protocol)) {
      throw new Error('Abra index.php pela hospedagem PHP. file:// e Live Server não executam PHP.');
    }
    if (Date.now() - lastSuccess < 15000) return {ok:true};
    if (statusPromise) return statusPromise;
    statusPromise = (async () => {
      let response;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try { response = await fetch(endpoint.href + '?action=status', {cache:'no-store',credentials:'same-origin', signal:ctrl.signal}); }
      catch (e) { throw new Error(e?.name === 'AbortError' ? 'O servidor PHP demorou mais de 8 segundos para responder.' : 'Não foi possível abrir api/proxy.php na hospedagem. Confira os arquivos e a execução do PHP.'); }
      finally { clearTimeout(timer); }
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(`api/proxy.php retornou HTTP ${response.status} sem JSON. PHP não está executando ou a hospedagem redirecionou a requisição.`);
      }
      let json;
      try { json = await response.json(); }
      catch { throw new Error('api/proxy.php retornou resposta inválida. Verifique erros do PHP.'); }
      if (!response.ok || json.htn_php_ready !== true) {
        throw new Error(json.error || json.message || `Transporte PHP indisponível (HTTP ${response.status}). É necessário PHP com cURL ou allow_url_fopen.`);
      }
      lastSuccess = Date.now();
      return {ok:true, transport:json.transport, version:json.version};
    })();
    try { return await statusPromise; }
    finally { statusPromise = null; }
  }
  async function resolve(original) {
    await status();
    let url;
    try { url = new URL(original); } catch { throw new Error('Endereço da API HTN inválido.'); }
    if (!['http:','https:'].includes(url.protocol)) throw new Error('Somente APIs HTTP/HTTPS são suportadas.');
    const dest = new URL(endpoint.href);
    dest.searchParams.set('target',url.href);
    return dest.href;
  }
  function mediaUrl(original){try{const u=new URL(original);return u.protocol==='https:'&&(u.hostname==='htn.com.br'||u.hostname.endsWith('.htn.com.br'))?u.href:'';}catch{return '';}}
  function reset() {lastSuccess=0;statusPromise=null;}
  window.HTN_WEB_GATEWAY={check:status,resolve,mediaUrl,reset};
})();
