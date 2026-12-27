<?php
declare(strict_types=1);
ini_set('display_errors','0');
/**
 * HTN Consulta — gateway somente de leitura para catálogo, grade, proximidades e foto.
 * A autenticação HTN é exclusivamente do servidor. Nenhum URL remoto é aceito do navegador.
 */
define('HTN_CONSULTA_SERVER', true);
define('HTN_CONSULTA_BUILD', '20261219.4');
$cfg = require __DIR__ . '/consulta34-config.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private, max-age=0');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-HTN-Consulta-Build: '.HTN_CONSULTA_BUILD);

final class ConsultaError extends RuntimeException {
    public int $status;
    public function __construct(string $message, int $status=502) { parent::__construct($message); $this->status=$status; }
}
function fail(string $message, int $status=400): void { throw new ConsultaError($message, $status); }
function sendJson($data, int $status=200): void {
    http_response_code($status);
    echo json_encode($status===200?['ok'=>true,'build'=>HTN_CONSULTA_BUILD,'data'=>$data]:['ok'=>false,'build'=>HTN_CONSULTA_BUILD,'message'=>$data], JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_INVALID_UTF8_SUBSTITUTE);
}
function param(string $name, string $default=''): string {
    $v=$_GET[$name]??$default;
    if(!is_string($v)) fail('Parâmetro inválido.');
    return trim($v);
}
function digits(string $value, int $max, string $label): string {
    if(!preg_match('/^\d{1,'.$max.'}$/D',$value)) fail($label.' inválido.');
    return $value;
}
function branchCode($v): string {
    return is_scalar($v)&&preg_match('/^\d{1,8}$/D',trim((string)$v))?(string)(int)$v:'';
}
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
function collection($value, array $extra=[], int $depth=0): array {
    if($depth>10)return [];
    $value=decodeData($value);
    if(!is_array($value)||!$value)return [];
    if(array_is_list($value)){
        if(count($value)===1){
            $first=decodeData($value[0]);
            if(is_array($first)&&array_is_list($first))return collection($first,$extra,$depth+1);
            if(is_array($first)&&!array_is_list($first)){
                $n=array_change_key_case($first,CASE_LOWER);
                foreach(array_merge($extra,['listhelper','data','result','rows','items','itens','lista','dados','resultados','payload']) as $k)
                    if(isset($n[$k])&&(is_array($n[$k])||is_string($n[$k])))return collection($n[$k],$extra,$depth+1);
            }
        }
        return array_values(array_filter(array_map(static function($r){$r=decodeData($r);return is_array($r)&&!array_is_list($r)?$r:null;},$value)));
    }
    $n=array_change_key_case($value,CASE_LOWER);
    if(!empty($n['erro'])||!empty($n['error'])||($n['success']??null)===false||($n['ok']??null)===false)fail('O serviço recusou a consulta.',502);
    foreach(array_merge($extra,['listhelper','data','result','rows','items','itens','lista','dados','resultados','payload','collection','content']) as $k){
        if(array_key_exists($k,$n)&&(is_array($n[$k])||is_string($n[$k])||$n[$k]===null))return collection($n[$k],$extra,$depth+1);
    }
    return [$value];
}
function safeUrl(string $url): string {
    global $cfg;
    $url=trim($url," \t\r\n\"'");
    $u=parse_url($url);if(!is_array($u)||!isset($u['scheme'],$u['host'])||!in_array(strtolower($u['scheme']),['http','https'],true)||isset($u['user'])||isset($u['pass'])||isset($u['fragment']))fail('Endereço HTN não autorizado.',502);
    $host=strtolower($u['host']);$domain=strtolower($cfg['allowed_domain']);
    $port=$u['port']??(strtolower($u['scheme'])==='https'?443:80);
    if(($host!==$domain&&!str_ends_with($host,'.'.$domain)&&!in_array($host,$cfg['additional_hosts'],true))||!in_array((int)$port,$cfg['allowed_ports'],true))fail('Host HTN não autorizado no servidor.',502);
    return $url;
}
function queryString(array $pairs): string { return http_build_query($pairs,'','&',PHP_QUERY_RFC3986); }
function transport(string $url, string $method='GET', string $token='', ?array $body=null): array {
    global $cfg;
    $url=safeUrl($url);
    $headers=['Accept: application/json, text/plain, */*'];
    if($token!==''){
        if(strlen($token)>16384||!preg_match('/^[A-Za-z0-9._~+\/=-]+$/D',$token))fail('Sessão HTN inválida.',502);
        $headers[]='Authorization: Bearer '.$token;
    }
    $payload=$body===null?null:json_encode($body,JSON_UNESCAPED_SLASHES);
    if($payload!==null)$headers[]='Content-Type: application/json';
    $limit=(int)$cfg['max_response_bytes'];$response='';$status=0;$contentType='';
    if(extension_loaded('curl')){
        $ch=curl_init($url);
        if($ch===false)fail('Conexão HTN indisponível.',502);
        curl_setopt_array($ch,[
            CURLOPT_RETURNTRANSFER=>false,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CUSTOMREQUEST=>$method,
            CURLOPT_CONNECTTIMEOUT=>(int)$cfg['connect_timeout'],CURLOPT_TIMEOUT=>(int)$cfg['request_timeout'],
            CURLOPT_HTTPHEADER=>$headers,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_ENCODING=>'',
            CURLOPT_HEADERFUNCTION=>static function($h,$line)use(&$contentType){if(stripos($line,'content-type:')===0)$contentType=trim(substr($line,13));return strlen($line);},
            CURLOPT_WRITEFUNCTION=>static function($h,$chunk)use(&$response,$limit){if(strlen($response)+strlen($chunk)>$limit)return 0;$response.=$chunk;return strlen($chunk);},
        ]);
        if($payload!==null)curl_setopt($ch,CURLOPT_POSTFIELDS,$payload);
        $ok=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);curl_close($ch);
        if($ok===false)fail('Não foi possível alcançar a API HTN pela hospedagem.',502);
    }elseif(ini_get('allow_url_fopen')){
        $headers[]='Connection: close';
        $opts=['http'=>['method'=>$method,'header'=>implode("\r\n",$headers),'ignore_errors'=>true,'follow_location'=>0,'max_redirects'=>0,'timeout'=>(int)$cfg['request_timeout']],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true]];
        if($payload!==null)$opts['http']['content']=$payload;
        $stream=@fopen($url,'rb',false,stream_context_create($opts));
        if($stream===false)fail('Não foi possível alcançar a API HTN pela hospedagem.',502);
        $meta=stream_get_meta_data($stream);foreach((array)($meta['wrapper_data']??[])as $line){if(preg_match('/^HTTP\/\S+\s+(\d{3})/i',$line,$m))$status=(int)$m[1];if(stripos($line,'content-type:')===0)$contentType=trim(substr($line,13));}
        $response=stream_get_contents($stream,$limit+1);fclose($stream);
        if($response===false||strlen($response)>$limit)fail('Resposta HTN inválida ou extensa.',502);
    }else fail('PHP precisa de cURL ou allow_url_fopen.',503);
    if(in_array($status,[204,205],true))return [$status,[]];
    if($status<200||$status>=300)return [$status,null];
    if(preg_match('/^image\/(jpeg|png|webp|gif)/i',$contentType,$m))return [$status,'data:image/'.strtolower($m[1]).';base64,'.base64_encode($response)];
    $decoded=json_decode($response,true);
    return [$status,json_last_error()===JSON_ERROR_NONE?decodeData($decoded):$response];
}
function findToken($v,int $d=0): string {
    if($d>6)return '';
    if(is_string($v)){
        $v=preg_replace('/^Bearer\s+/i','',trim($v));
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
function authSession(bool $refresh=false,string $attempt='primary'): array {
    global $cfg;
    $old=$_SESSION['htn_auth']??null;
    $id=trim((string)$cfg['htn_id']);$identity=hash('sha256',$id);
    if(!$refresh&&is_array($old)&&($old['expires']??0)>time()+25&&hash_equals((string)($old['identity']??''),$identity))return $old;if($id===''||!preg_match('/^[A-Za-z0-9_-]{3,128}$/D',$id))fail('Identificador de acesso não configurado no servidor.',503);
    $token='';$body=null;
    $urls=array_values($cfg['login_urls']);$url=$urls[$attempt==='failover'?1:0]??$urls[0];
    foreach([$url]as $url){
        try{[$status,$body]=transport($url,'POST','',['htn_id'=>$id]);}
        catch(ConsultaError $e){fail('Autenticação: a hospedagem não conseguiu alcançar o servidor HTN ('.$attempt.').',$e->status);}
        if(in_array($status,[401,403],true))fail('A autenticação HTN recusou o ID configurado (HTTP '.$status.'). Verifique se é o mesmo ID de acesso válido do HTN Consulta original.',403);
        if($status>=200&&$status<300&&($token=findToken($body))!=='')break;
    }
    if($token==='')fail('Autenticação: resposta sem token válido ('.$attempt.', HTTP '.$status.').',502);
    $claim=jwtPayload($token);$sources=[$claim,is_array($body)?($body['usuario']??[]):[],is_array($body)?($body['user']??[]):[],is_array($body)?($body['data']??[]):[],is_array($body)?($body['payload']??[]):[],is_array($body)?$body:[]];
    $uid='';$filial='';$primary='';$failover='';
    foreach($sources as $source){
        if(!is_array($source))continue;
        if($uid==='')$uid=scalar($source,['cod_usuario','codigoUsuario','usuario_cod','user_id','userId','usuario_id','id','sub']);
        if($filial==='')$filial=branchCode(scalar($source,['filial','filial_cod','cod_filial','codFilial','userFilial']));
        foreach($source as $k=>$svc)if(strtolower((string)$k)==='servicos'){
            if($primary==='')$primary=serviceUrl($svc,'HTN_API');
            if($failover==='')$failover=serviceUrl($svc,'HTN_API_FAILOVER');
        }
        if($primary==='')$primary=serviceUrl($source,'HTN_API');
        if($failover==='')$failover=serviceUrl($source,'HTN_API_FAILOVER');
    }
    if($primary==='')$primary=originalBase($claim)?:originalBase($body);
    if($primary==='')fail('A sessão HTN não retornou a base do serviço de API.',502);
    $primary=rtrim(safeUrl($primary),'/');$failover=$failover!==''?rtrim(safeUrl($failover),'/'):'';
    if(parse_url($primary,PHP_URL_QUERY)!==null||($failover!==''&&parse_url($failover,PHP_URL_QUERY)!==null))fail('Base HTN inválida.',502);
    $expiry=min(time()+(int)$cfg['session_ttl'],isset($claim['exp'])&&is_numeric($claim['exp'])?(int)$claim['exp']:time()+(int)$cfg['session_ttl']);
    if($expiry<=time())fail('A credencial retornou uma sessão expirada.',403);
    $auth=['identity'=>$identity,'token'=>$token,'uid'=>$uid,'filial'=>$filial,'base'=>$primary,'failover'=>$failover,'expires'=>$expiry];
    $_SESSION['htn_auth']=$auth;
    unset($_SESSION['htn_access'],$_SESSION['photo_paths'],$_SESSION['last_product']);
    return $auth;
}
function remoteGet(array $auth,string $route,array $params=[]){
    // All routes are fixed by the switch below, not accepted from the HTTP client.
    $suffix=$route.($params?'?'.queryString($params):'');
    $attempt=$GLOBALS['htn_attempt']??'primary';
    $base=$attempt==='failover'&&$auth['failover']!==''?$auth['failover']:$auth['base'];
    $bases=[$base];
    $last=502;
    foreach($bases as $base){
        try{[$status,$data]=transport($base.$suffix,'GET',$auth['token']);}
        catch(ConsultaError $e){$last=$e->status;continue;}
        if($status>=200&&$status<300)return $data;
        if($status===401||$status===403)fail('A sessão HTN não tem acesso a esta consulta.',$status);
        if($status<500)fail($status===404?'Registro não encontrado.':'A API HTN recusou os parâmetros da consulta.',$status>=400?$status:502);
        $last=$status;
    }
    fail('O serviço HTN está temporariamente indisponível.',$last>=500&&$last<=599?$last:502);
}

function cleanCatalog($v,int $depth=0){
    if($depth>20)return null;
    if(!is_array($v))return $v;
    $out=[];
    foreach($v as $k=>$item){
        if(is_string($k)&&preg_match('/token|senha|password|authorization|secret|cookie|htn_id|cpf|cnpj|email|telefone|celular/i',$k))continue;
        $out[$k]=cleanCatalog($item,$depth+1);
    }
    return $out;
}
function collectPhotos($v,array &$paths,int $depth=0): void{
    if($depth>20||!is_array($v)||count($paths)>=1600)return;
    foreach($v as $k=>$item){
        if(is_string($k)&&in_array(strtolower($k),['produto_caminhofoto','produto_caminho_foto','caminho_foto','caminhofoto'],true)&&is_string($item)&&strlen($item)<=1024&&$item!=='')$paths[hash('sha256',$item)]=$item;
        elseif(is_array($item))collectPhotos($item,$paths,$depth+1);
    }
}
function stashPhotos($data):void{
    $paths=$_SESSION['photo_paths']??[];collectPhotos($data,$paths);
    $_SESSION['photo_paths']=count($paths)>1200?array_slice($paths,-1200,null,true):$paths;
}
function sameCode(string $a,string $b):bool {
    return preg_match('/^\d+$/D',$a)&&preg_match('/^\d+$/D',$b)&&ltrim($a,'0')===ltrim($b,'0');
}
function productMatches(string $marca,string $produto,array $last):bool{
    return sameCode($marca,(string)($last['marca']??''))&&sameCode($produto,(string)($last['produto']??''));
}
try{
    if(($_SERVER['REQUEST_METHOD']??'')!=='GET')fail('Método não permitido.',405);
    if(isset($_SERVER['HTTP_SEC_FETCH_SITE'])&&!in_array($_SERVER['HTTP_SEC_FETCH_SITE'],['same-origin','none'],true))fail('Origem não autorizada.',403);
    if($cfg['allowed_client_ips']&&!in_array($_SERVER['REMOTE_ADDR']??'', $cfg['allowed_client_ips'],true))fail('Acesso não autorizado pela hospedagem.',403);
    $op=param('op');
    $allowed=[
      'status'=>['op'],'probe'=>['op'],'bootstrap'=>['op','reconnect','attempt'],'filial'=>['op','attempt'],
      'product'=>['op','marca','produto','attempt'],'proximity'=>['op','marca','produto','attempt'],
      'similar'=>['op','produto','attempt'],'photo'=>['op','path','attempt']
    ];
    if(!isset($allowed[$op]))fail('Operação não disponível.',404);
    foreach(array_keys($_GET)as $k)if(!in_array($k,$allowed[$op],true))fail('Parâmetro não permitido.');
    if($op==='status'||$op==='probe'){
        $transport=extension_loaded('curl')?'curl':(ini_get('allow_url_fopen')?'streams':'none');
        $result=['filial'=>'34','php_ready'=>$transport!=='none','transport'=>$transport,'php_version'=>PHP_VERSION];
        if($op==='probe'){
            $result['servers']=[];
            foreach($cfg['login_urls'] as $i=>$url){
                $host=parse_url($url,PHP_URL_HOST);$port=parse_url($url,PHP_URL_PORT)?:80;
                $at=microtime(true);$number=0;$message='';
                $sock=@fsockopen($host,$port,$number,$message,3);
                $ok=is_resource($sock);if($ok)fclose($sock);
                $result['servers'][]=['name'=>$i===0?'Principal':'Alternativo','tcp_open'=>$ok,'time_ms'=>(int)((microtime(true)-$at)*1000)];
            }
        }
        sendJson($result);exit;
    }
    session_name('HTN_CONSULTA_SID');
    ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');
    session_set_cookie_params(['lifetime'=>0,'path'=>rtrim(dirname(dirname($_SERVER['SCRIPT_NAME']??'/api/consulta-original34.php')),'/').'/','secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','httponly'=>true,'samesite'=>'Strict']);
    if(!@session_start())fail('Sessão PHP indisponível. Confira session.save_path na hospedagem.',503);
    $rate=$_SESSION['htn_rate']??['at'=>time(),'count'=>0];if(time()-$rate['at']>=60)$rate=['at'=>time(),'count'=>0];if(++$rate['count']>120)fail('Limite de consultas atingido. Aguarde um minuto.',429);$_SESSION['htn_rate']=$rate;
    $reconnect=$op==='bootstrap'&&param('reconnect')==='1';
    if($reconnect)unset($_SESSION['htn_auth'],$_SESSION['photo_paths'],$_SESSION['last_product']);
    $attempt=param('attempt','primary');if(!in_array($attempt,['primary','failover'],true))fail('Servidor inválido.');
    $GLOBALS['htn_attempt']=$attempt;
    $auth=authSession($reconnect,$attempt);
    // Same start-up sequence as the first ZIP: /auth, then product or filial query.
    // The product API itself decides what the authorized identity can see.
    if($op==='bootstrap'){sendJson(['filial'=>'34','similar'=>true]);exit;}
    if($op==='filial'){sendJson(cleanCatalog(remoteGet($auth,'/filial',['f.filial_cod'=>'34'])));exit;}
    if($op==='product'||$op==='proximity'){
        $marca=digits(param('marca'),8,'Marca');$produto=digits(param('produto'),14,'Produto');
        if($op==='product'){
            $data=remoteGet($auth,'/produto',['marca_cod'=>$marca,'filial_cod'=>'34','produto_cod'=>$produto]);
            $_SESSION['photo_paths']=[];
            unset($_SESSION['last_product']);
            $rows=collection($data,['produtos','registros','results','produto']);
            if($rows)$_SESSION['last_product']=['marca'=>$marca,'produto'=>$produto];
        }else{
            $last=$_SESSION['last_product']??[];
            if(!productMatches($marca,$produto,$last))fail('Consulte primeiro o produto da filial 34.',403);
            // Original proximity method: product-specific query without branch constraint.
            // Never accepts a store code or arbitrary query from the browser.
            $data=remoteGet($auth,'/produto',['marca_cod'=>$marca,'produto_cod'=>$produto]);
        }
        $data=cleanCatalog($data);stashPhotos($data);sendJson($data);exit;
    }
    if($op==='similar'){
        $produto=digits(param('produto'),14,'Produto');
        $last=$_SESSION['last_product']??[];
        if(!sameCode($produto,(string)($last['produto']??'')))fail('Consulte primeiro o produto da filial 34.',403);
        $data=cleanCatalog(remoteGet($auth,'/produto_similar',['e.filial_cod'=>'34','produto_cod'=>$produto]));
        stashPhotos($data);sendJson($data);exit;
    }
    if($op==='photo'){
        $path=param('path');$stored=$_SESSION['photo_paths'][hash('sha256',$path)]??null;
        if($path===''||strlen($path)>1024||$stored!==$path)fail('Foto não vinculada à consulta.',403);
        sendJson(cleanCatalog(remoteGet($auth,'/produto_foto',['produto_caminhofoto'=>$stored])));exit;
    }
}catch(ConsultaError $e){
    if(session_status()===PHP_SESSION_ACTIVE&&$e->status===401)unset($_SESSION['htn_auth'],$_SESSION['photo_paths'],$_SESSION['last_product']);
    sendJson($e->getMessage(),$e->status);
}catch(Throwable $e){error_log('HTN Consulta: '.get_class($e).' em '.basename($e->getFile()).':'.$e->getLine());sendJson('Falha interna no PHP da consulta. Confira o log do PHP-FPM.',500);}
