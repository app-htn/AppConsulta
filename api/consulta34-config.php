<?php
/**
 * Configuracao do proxy. Nao exiba este arquivo ao publico.
 * Permite dominios htn.com.br (e subdominios), com portas especificadas.
 * Se a API devolvida no token usar IP/rede interna, insira SOMENTE o endereco
 * exato autorizado na lista additional_hosts. Nao adicione coringas ou redes inteiras.
 *
 * Opcional: crie api/config.local.php retornando array com as chaves abaixo.
 */
if (!defined('HTN_ORIGINAL_PROXY')) { http_response_code(404); exit; }
return [
    'htn_id' => getenv('HTN_CONSULTA_ID') ?: '9C94939D82',
    'filial' => '34',
    'allowed_domain' => 'htn.com.br',
    'allowed_ports' => [80, 443, 8991, 9500, 3000, 8080, 8081, 9000, 9001, 9002, 9501],
    'additional_hosts' => [],
    'connect_timeout' => 4,
    'request_timeout' => 12,
    'max_request_bytes' => 1048576,
    'max_response_bytes' => 33554432,
    // Configure enderecos extras SOMENTE em config.local.php depois de confirmar o endpoint.
    'diagnostics_enabled' => true,
];
