<?php
declare(strict_types=1);
ini_set('display_errors','0');
define('HTN_ORIGINAL_PROXY',true);
header('X-HTN-Consulta-Build: 20261219.5');
/*Gerencia a api correta da sua filial
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, private');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function fail(int $status, string $reason, string $code = 'gateway_error'): never {
    // Keep structured PHP errors visible even if a hosting CDN replaces 5xx responses.
    http_response_code($status>=500?200:$status);
    echo json_encode(['ok' => false, 'error' => $reason, 'code' => $code, 'gateway_http_status'=>$status, 'gateway_build'=>'20261219.5'], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
if ($method === 'OPTIONS') {
    header('Allow: GET, POST');
    http_response_code(204);
    exit;
}
if (!in_array($method, ['GET','POST'], true)) {
    fail(405, 'Método não permitido.');
}
if ($method === 'GET' && (($_GET['action'] ?? '') === 'status')) {
    echo json_encode([
      'ok' => true,
      'version' => '20261219.5',
      'htn_php_ready' => extension_loaded('curl') || (bool)ini_get('allow_url_fopen'),
      'transport_ready' => extension_loaded('curl') || (bool)ini_get('allow_url_fopen'),
      'transport' => extension_loaded('curl') ? 'curl' : ((bool)ini_get('allow_url_fopen') ? 'streams' : 'none'),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$cfg = require __DIR__ . '/consulta34-config.php';

if ($method === 'GET' && (($_GET['action'] ?? '') === 'probe')) {
    if (empty($cfg['diagnostics_enabled'])) fail(403, 'Diagnóstico de rede desativado.');
    $targets = [
      ['name'=>'Principal (apps2)', 'host'=>'apps2.htn.com.br', 'port'=>9500],
      ['name'=>'Alternativo (apps)', 'host'=>'apps.htn.com.br', 'port'=>9500],
    ];
    $results = [];
    foreach ($targets as $t) {
      $errno=0; $errstr='';
      $start=microtime(true);
      $sock=@fsockopen($t['host'], $t['port'], $errno, $errstr, 4);
      $connected=($sock !== false);
      if ($connected) fclose($sock);
      $results[] = [
        'name'=>$t['name'], 'host'=>$t['host'], 'port'=>$t['port'],
        'tcp_open'=>$connected, 'time_ms'=>round((microtime(true)-$start)*1000),
        'reason'=>$connected?'TCP conectado':'Conexão TCP indisponível (DNS, firewall ou VPN)'
      ];
    }
    $reachable=false;
    foreach ($results as $item) if ($item['tcp_open']) { $reachable=true; break; }
    echo json_encode(['ok'=>$reachable, 'status'=>$reachable?'Pelo menos um servidor HTN acessível pela hospedagem':'A hospedagem não alcança nenhum dos servidores de login HTN', 'results'=>$results], JSON_UNESCAPED_UNICODE);
    exit;
}

$target = $_GET['target'] ?? null;
if (!is_string($target) || strlen($target) > 4096 || preg_match('/[\x00-\x1f\x7f]/', $target)) {
    fail(400, 'Destino da API inválido.');
}
$u = parse_url($target);
if (!is_array($u) || !isset($u['scheme'], $u['host']) || isset($u['user']) || isset($u['pass']) || isset($u['fragment'])) {
    fail(400, 'URL da API inválida.');
}
$scheme = strtolower((string)$u['scheme']);
$host = strtolower(rtrim((string)$u['host'], '.'));
$port = (int)($u['port'] ?? ($scheme === 'https' ? 443 : 80));
$domain = strtolower((string)$cfg['allowed_domain']);
$additional = array_map('strtolower', (array)($cfg['additional_hosts'] ?? []));
$allowedHost = ($host === $domain || str_ends_with($host, '.' . $domain) || in_array($host, $additional, true));
if (!in_array($scheme, ['http','https'], true) || !$allowedHost || !in_array($port, (array)$cfg['allowed_ports'], true)) {
    fail(403, 'Host ou porta não autorizado no proxy PHP. Confira api/config.php.', 'host_denied');
}
if (!preg_match('/^[a-z0-9.:-]+$/i', $host)) fail(403, 'Host inválido.');
$path = $u['path'] ?? '/';
if (!is_string($path) || str_contains($path, chr(92)) || preg_match('/[\x00-\x1f\x7f]/', $path)) fail(400, 'Caminho inválido.');
if ($path === '') $path = '/';

$maxRequest = max(1, (int)$cfg['max_request_bytes']);
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $maxRequest) fail(413, 'Requisição muito grande.');
$input = file_get_contents('php://input', false, null, 0, $maxRequest + 1);
if ($input === false || strlen($input) > $maxRequest) fail(413, 'Requisição muito grande.');

function scalar($obj, array $keys, string $default=''): string {
    if(!is_array($obj))return $default;
    $obj=array_change_key_case($obj,CASE_LOWER);
    foreach($keys as $k){$v=$obj[strtolower($k)]??null;if(is_scalar($v)&&trim((string)$v)!=='')return trim((string)$v);}
    return $default;
}
function decodeData($data, int $depth=0) {
    if($depth>4||!is_string($data))return $data;
    $s=trim($data);
    if($s==='')return [];
    if($s[0]==='{'||$s[0]==='['||$s[0]==='"'){
        $v=json_decode($s,true);
        if(json_last_error()===JSON_ERROR_NONE)return decodeData($v,$depth+1);
    }
    return $data;
}
function findToken($v,int $d=0): string {
    if($d>6)return '';
    if(is_string($v)){
        $decoded=decodeData($v);if(is_array($decoded))return findToken($decoded,$d+1);
        $bearer=preg_match('/^Bearer\s+/i',trim($v))===1;
        $v=preg_replace('/^Bearer\s+/i','',trim($v));
        if($bearer&&strlen($v)>24&&preg_match('/^[A-Za-z0-9._~+\/=-]+$/D',$v))return $v;
        if(strlen($v)>24&&preg_match('/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/D',$v))return $v;
        return '';
    }
    if(!is_array($v))return '';
    foreach(['token','access_token','accessToken','jwt','JWT','BearerToken','authorization','Authorization']as $key){if(isset($v[$key])&&($t=findToken($v[$key],$d+1))!=='')return $t;}
    foreach($v as $x){if(($t=findToken($x,$d+1))!=='')return $t;}
    return '';
}
function jwtPayload(string $token): array {
    $part=explode('.',$token)[1]??'';$part=strtr($part,'-_','+/');
    $value=base64_decode(str_pad($part,(int)ceil(strlen($part)/4)*4,'='),true);
    $data=$value===false?null:json_decode($value,true);
    return is_array($data)?$data:[];
}
function serviceUrl($services,string $name,int $depth=0): string {
    if($depth>7)return '';
    $services=decodeData($services);
    if(!is_array($services))return '';
    $n=array_change_key_case($services,CASE_LOWER);
    if(isset($n['servicos'])&&($v=serviceUrl($n['servicos'],$name,$depth+1))!=='')return $v;
    $env=strtoupper(scalar($n,['ambiente','environment','env']));
    $prod=$env===''||in_array($env,['P','PRD','PROD','PRODUCAO','PRODUÇÃO','PRODUCTION'],true);
    if(!$prod)return '';
    $label=strtoupper(scalar($n,['servico','service','nome']));
    if($label===strtoupper($name)&&($url=scalar($n,['url','uri','endereco','host']))!=='')return $url;
    $direct=$n[strtolower($name)]??null;
    if(is_string($direct)&&preg_match('/^https?:\/\//i',$direct))return $direct;
    if(is_array($direct)&&($url=scalar($direct,['url','uri','endereco','host']))!=='')return $url;
    foreach(['p','production','producao']as $k){if(isset($n[$k])&&($v=serviceUrl($n[$k],$name,$depth+1))!=='')return $v;}
    if(array_is_list($services)||count(array_filter(array_keys($services),'is_int'))===count($services)){
        foreach($services as $row){if(($v=serviceUrl($row,$name,$depth+1))!=='')return $v;}
    }
    return '';
}
function originalBase($value,int $depth=0): string {
    if($depth>5)return '';
    if(is_string($value))return preg_match('/^https?:\/\//i',trim($value))?trim($value):'';
    if(!is_array($value))return '';
    $n=array_change_key_case($value,CASE_LOWER);
    foreach(['htn_api','api','api_url','url_api','baseurl','base_url','url']as $key)
        if(isset($n[$key])&&($v=originalBase($n[$key],$depth+1))!=='')return $v;
    if(array_is_list($value))foreach($value as $item)if(($v=originalBase($item,$depth+1))!=='')return $v;
    return '';
}

function safeBase(string $url):string{
    global $cfg;
    $url=rtrim(trim(trim($url),chr(34).chr(39)),'/');$u=parse_url($url);
    if(!is_array($u)||!isset($u['scheme'],$u['host'])||isset($u['user'])||isset($u['pass'])||isset($u['query'])||isset($u['fragment']))return '';
    $host=strtolower($u['host']);$domain=strtolower($cfg['allowed_domain']);$scheme=strtolower($u['scheme']);$port=(int)($u['port']??($scheme==='https'?443:80));
    if(!in_array($scheme,['http','https'],true)||($host!==$domain&&!str_ends_with($host,'.'.$domain)&&!in_array($host,$cfg['additional_hosts'],true))||!in_array($port,$cfg['allowed_ports'],true))return '';
    return $url;
}
function splitOriginalQuery(string $q):array{
    $r=[];if($q==='')return $r;foreach(explode('&',$q)as $part){$p=explode('=',$part,2);$k=rawurldecode($p[0]);$v=rawurldecode($p[1]??'');if(isset($r[$k])||strlen($k)>80||strlen($v)>1024)fail(400,'Parâmetro inválido.');$r[$k]=$v;}return $r;
}
function exactKeys(array $q,array $keys):bool{sort($keys);$a=array_keys($q);sort($a);return $a===$keys;}
function numCode($v,int $len):bool{return is_string($v)&&preg_match('/^\d{1,'.$len.'}$/D',$v)===1;}
function sameCode($a,$b):bool{return numCode($a,14)&&numCode($b,14)&&ltrim($a,'0')===ltrim($b,'0');}
function b64url(string $s):string{return rtrim(strtr(base64_encode($s),'+/','-_'),'=');}
function photoPaths($v,array &$paths,int $depth=0):void{
    if($depth>18||!is_array($v)||count($paths)>1200)return;
    foreach($v as $k=>$item){
      if(is_string($k)&&in_array(strtolower($k),['produto_caminhofoto','produto_caminho_foto','caminho_foto','caminhofoto'],true)&&is_string($item)&&$item!==''&&strlen($item)<=1024)$paths[hash('sha256',$item)]=$item;
      elseif(is_array($item))photoPaths($item,$paths,$depth+1);
    }
}
function initConsultaSession():void{
    session_name('HTN_CONSULTA_ORIGINAL');
    ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');
    session_set_cookie_params(['lifetime'=>0,'path'=>rtrim(dirname(dirname($_SERVER['SCRIPT_NAME']??'/api/consulta-proxy-v5.php')),'/').'/','secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','httponly'=>true,'samesite'=>'Strict']);
    if(!@session_start())fail(503,'Não foi possível iniciar sessão no PHP. Confira session.save_path.','session_error');
    $rate=$_SESSION['rate']??['at'=>time(),'count'=>0];if(time()-$rate['at']>=60)$rate=['at'=>time(),'count'=>0];if(++$rate['count']>120)fail(429,'Aguarde um minuto. Limite de consultas atingido.','rate_limit');$_SESSION['rate']=$rate;
}

if(isset($_SERVER['HTTP_SEC_FETCH_SITE'])&&!in_array($_SERVER['HTTP_SEC_FETCH_SITE'],['same-origin','none'],true))fail(403,'Origem não autorizada.','origin_denied');
$login=$method==='POST'&&in_array($target,['http://apps2.htn.com.br:9500/auth','http://apps.htn.com.br:9500/auth'],true);
if(!$login&&$method!=='GET')fail(405,'Somente consulta de leitura é permitida.','method_denied');
initConsultaSession();
$route='';$q=splitOriginalQuery($u['query']??'');
if($login){
    $input=json_encode(['htn_id'=>$cfg['htn_id']],JSON_UNESCAPED_SLASHES);
    $_SERVER['CONTENT_TYPE']='application/json';
    unset($_SESSION['upstream'],$_SESSION['last_product'],$_SESSION['photos']);
}else{
    $s=$_SESSION['upstream']??null;
    $provided=(string)($_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'');
    if(!is_array($s)||($s['expires']??0)<=time()||!hash_equals('Bearer '.($s['local']??''),$provided))fail(401,'Sessão de consulta expirada.','auth');
    foreach($s['bases'] as $base){
       foreach(['/produto','/produto_similar','/produto_foto','/filial']as $candidate){
          if(explode('?',$target,2)[0]===rtrim($base,'/').$candidate){$route=$candidate;break 2;}
       }
    }
    if($route==='')fail(403,'Endpoint não autorizado para Consulta Produto.','route_denied');
    $last=$_SESSION['last_product']??[];
    if($route==='/produto'){
       if(exactKeys($q,['marca_cod','produto_cod','filial_cod'])&&($q['filial_cod']??'')==='34'&&numCode($q['marca_cod'],8)&&numCode($q['produto_cod'],14)){
           $routeMode='product';
       }elseif(exactKeys($q,['marca_cod','produto_cod'])&&sameCode($q['marca_cod']??null,$last['marca_cod']??null)&&sameCode($q['produto_cod']??null,$last['produto_cod']??null)){
           $routeMode='proximity';
       }else fail(403,'Consulta restrita à filial 34 e ao produto atual.','branch_denied');
    }elseif($route==='/produto_similar'){
       if(!exactKeys($q,['e.filial_cod','produto_cod'])||($q['e.filial_cod']??'')!=='34'||!sameCode($q['produto_cod']??null,$last['produto_cod']??null))fail(403,'Similaridade restrita ao produto atual.','branch_denied');
    }elseif($route==='/produto_foto'){
       $p=$q['produto_caminhofoto']??'';if(!exactKeys($q,['produto_caminhofoto'])||$p===''||($_SESSION['photos'][hash('sha256',$p)]??null)!==$p)fail(403,'Foto desvinculada da consulta.','photo_denied');
    }elseif($route==='/filial'){
       if(!exactKeys($q,['f.filial_cod'])||$q['f.filial_cod']!=='34')fail(403,'Filial fixa em 34.','branch_denied');
    }
}

$headers = ['Accept: application/json, text/plain, */*'];
if ($method !== 'GET' && $method !== 'HEAD') {
    $ct = (string)($_SERVER['CONTENT_TYPE'] ?? 'application/json');
    if (!preg_match('/^(application\/(?:json|x-www-form-urlencoded)|text\/plain)(?:\s*;[^\r\n]{0,100})?$/i', $ct)) {
        fail(415, 'Tipo de conteúdo não permitido.');
    }
    $headers[] = 'Content-Type: ' . $ct;
}
$auth = $login?'':'Bearer '.$s['token'];
if ($auth !== '') {
    if (strlen($auth) > 8192 || !preg_match('/^Bearer [A-Za-z0-9._~+\/=-]+$/i', $auth)) {
        fail(400, 'Cabeçalho de autenticação inválido.');
    }
    $headers[] = 'Authorization: ' . $auth;
}

// Preserve apenas a URL validada e a query original. Nao siga redirecionamentos.
// A comparacao do host impede usar o proxy como um proxy aberto.
if (!extension_loaded('curl') && !(bool)ini_get('allow_url_fopen')) {
    fail(503, 'PHP precisa da extensão cURL ou de allow_url_fopen habilitado.', 'php_transport_missing');
}
$timeout = max(4, min(60, (int)$cfg['request_timeout']));
$connectTimeout = max(2, min(20, (int)$cfg['connect_timeout']));
$maxResponse = max(1024, (int)$cfg['max_response_bytes']);
$status = 0; $responseBody = ''; $responseContentType = 'application/json; charset=utf-8'; $error = '';
if (extension_loaded('curl')) {
    $ch = curl_init($target);
    if ($ch === false) fail(502, 'Não foi possível iniciar a conexão HTTP.', 'upstream_error');
    $respHeaders = [];
    curl_setopt_array($ch, [
      CURLOPT_RETURNTRANSFER => false,
      CURLOPT_FOLLOWLOCATION => false,
      CURLOPT_CONNECTTIMEOUT => $connectTimeout,
      CURLOPT_TIMEOUT => $timeout,
      CURLOPT_HTTPHEADER => $headers,
      CURLOPT_CUSTOMREQUEST => $method,
      CURLOPT_SSL_VERIFYPEER => true,
      CURLOPT_SSL_VERIFYHOST => 2,
      CURLOPT_ENCODING => '',
      CURLOPT_HEADERFUNCTION => static function($ch, $line) use (&$responseContentType) {
          if (stripos($line, 'content-type:') === 0) $responseContentType = trim(substr($line, 13));
          return strlen($line);
      },
      CURLOPT_WRITEFUNCTION => static function($ch, $chunk) use (&$responseBody, $maxResponse) {
          if (strlen($responseBody) + strlen($chunk) > $maxResponse) return 0;
          $responseBody .= $chunk;
          return strlen($chunk);
      },
    ]);
    if ($method !== 'GET' && $method !== 'HEAD') curl_setopt($ch, CURLOPT_POSTFIELDS, $input);
    $result = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    $curlNo = curl_errno($ch);
    curl_close($ch);
    if ($result === false) {
        if ($curlNo === CURLE_WRITE_ERROR) fail(502, 'Resposta da API excedeu o tamanho permitido.', 'response_too_large');
        fail(502, 'Não foi possível alcançar a API HTN pelo servidor PHP: ' . ($error ?: 'falha de rede'), 'upstream_unreachable');
    }
} else {
    $ctx = stream_context_create(['http' => [
      'method' => $method,
      'header' => implode("\r\n", $headers) . "\r\n",
      'content' => in_array($method, ['GET','HEAD'], true) ? '' : $input,
      'timeout' => $timeout,
      'ignore_errors' => true,
      'follow_location' => 0,
      'max_redirects' => 0,
      'protocol_version' => 1.1,
    ], 'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
    $stream = @fopen($target, 'rb', false, $ctx);
    if ($stream === false) fail(502, 'Não foi possível alcançar a API HTN pelo servidor PHP (DNS, rota de rede ou porta bloqueada).', 'upstream_unreachable');
    $metadata = stream_get_meta_data($stream);
    $respHeaders = $metadata['wrapper_data'] ?? [];
    foreach ($respHeaders as $line) {
        if (preg_match('/^HTTP\/\S+\s+(\d{3})/i', (string)$line, $m)) $status = (int)$m[1];
        if (stripos((string)$line,'Content-Type:') === 0) $responseContentType = trim(substr((string)$line,13));
    }
    $responseBody = stream_get_contents($stream, $maxResponse + 1);
    fclose($stream);
    if ($responseBody === false) fail(502, 'Erro ao ler resposta da API HTN.', 'upstream_error');
    if (strlen($responseBody) > $maxResponse) fail(502, 'Resposta da API excedeu o tamanho permitido.', 'response_too_large');
}
if ($status < 100 || $status > 599) fail(502, 'Resposta HTTP inválida da API.', 'upstream_error');
if ($status >= 300 && $status < 400) fail(502, 'A API tentou redirecionar a requisição. Redirecionamentos não são seguidos por segurança.', 'redirect_blocked');

if($login){
    if($status<200||$status>=300)fail($status,'Autenticação principal/alternativa retornou HTTP '.$status.'.','auth_upstream');
    $body=json_decode($responseBody,true);
    if(json_last_error()!==JSON_ERROR_NONE)$body=$responseBody;
    $token=findToken($body);
    if($token==='')fail(502,'A autenticação respondeu HTTP '.$status.', porém não retornou token no formato original.','token_missing');
    $claim=jwtPayload($token);$sources=[$claim,is_array($body)?($body['data']??[]):[],is_array($body)?($body['payload']??[]):[],is_array($body)?$body:[]];
    $primary='';$fallback='';
    foreach($sources as $src){
      if(!is_array($src))continue;
      foreach($src as $k=>$svc)if(strtolower((string)$k)==='servicos'){
        if($primary==='')$primary=serviceUrl($svc,'HTN_API');
        if($fallback==='')$fallback=serviceUrl($svc,'HTN_API_FAILOVER');
      }
      if($primary==='')$primary=serviceUrl($src,'HTN_API');
      if($fallback==='')$fallback=serviceUrl($src,'HTN_API_FAILOVER');
    }
    if($primary==='')$primary=originalBase($claim)?:originalBase($body);
    $primary=safeBase($primary);$fallback=safeBase($fallback);
    if($primary==='')fail(502,'Login HTN aceito, mas o serviço HTN_API não foi identificado ou autorizado.','service_missing');
    $expires=min(time()+1800,isset($claim['exp'])&&is_numeric($claim['exp'])?(int)$claim['exp']:time()+1800);
    if($expires<=time())fail(401,'Sessão HTN retornou expirada.','auth_expired');
    $serviceRows=[['Servico'=>'HTN_API','AMBIENTE'=>'P','URL'=>$primary]];
    if($fallback!=='')$serviceRows[]=['Servico'=>'HTN_API_FAILOVER','AMBIENTE'=>'P','URL'=>$fallback];
    $payload=['Servicos'=>$serviceRows,'AMBIENTE'=>'P','filial_cod'=>'34','exp'=>$expires,'jti'=>bin2hex(random_bytes(16))];
    $unsigned=b64url('{"alg":"HS256","typ":"JWT"}').'.'.b64url(json_encode($payload,JSON_UNESCAPED_SLASHES));
    $local=$unsigned.'.'.b64url(hash_hmac('sha256',$unsigned,random_bytes(32),true));
    $_SESSION['upstream']=['local'=>$local,'token'=>$token,'bases'=>array_values(array_unique(array_filter([$primary,$fallback]))),'expires'=>$expires];
    header('Content-Type: application/json; charset=utf-8');echo json_encode(['token'=>$local],JSON_UNESCAPED_SLASHES);exit;
}
if($status>=500)fail($status,'A API HTN retornou HTTP '.$status.' na consulta.','upstream_http');
if($status>=200&&$status<300){
    $data=json_decode($responseBody,true);
    if(($routeMode??'')==='product'){
        unset($_SESSION['last_product']);$_SESSION['photos']=[];
        if(is_array($data)&&$data)$_SESSION['last_product']=['marca_cod'=>$q['marca_cod'],'produto_cod'=>$q['produto_cod']];
    }
    if(is_array($data)&&in_array($route,['/produto','/produto_similar'],true)){
        $photos=$_SESSION['photos']??[];photoPaths($data,$photos);$_SESSION['photos']=$photos;
    }
}

// Evita que conteudo remoto se passe por HTML executavel no dominio deste site.
if (!preg_match('~^(application/(?:json|[a-z0-9.+-]+\+json)|text/plain|image/(?:jpeg|png|webp|gif|avif))(?:\s*;.*)?$~i', $responseContentType)) {
    $responseContentType = 'application/octet-stream';
}
http_response_code($status);
header('Content-Type: ' . $responseContentType);
header('Content-Security-Policy: sandbox');
if ($method !== 'HEAD') echo $responseBody;
