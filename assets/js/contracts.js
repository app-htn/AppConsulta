/* API contracts recovered from the original HTN 29.0 Hermes bundle.
 * Query values are encoded exactly once; SQL-shaped filters are fixed templates,
 * never arbitrary text passed to the server as a raw expression. */
((g)=>{
'use strict';
const enc=v=>encodeURIComponent(String(v??'')).replace(/'/g,'%27');
const val=(v,label='Campo')=>{v=String(v??'').trim();if(!v)throw Error(label+' obrigatório.');return v;};
const num=(v,label='Código')=>{v=val(v,label);if(!/^\d+$/.test(v))throw Error(label+' deve conter apenas números.');return v;};
const safe=(v,label='Filtro')=>{v=val(v,label);if(/[\u0000-\u001f'";&<>]/.test(v))throw Error(label+' contém caracteres inválidos.');return v;};
const optional=v=>String(v??'').trim();
const iso=v=>{v=val(v,'Data');if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v)))throw Error('Data inválida.');return v;};
const br=v=>iso(v).split('-').reverse().join('/');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const now=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
const range=(a,b)=>{a=iso(a);b=iso(b);if(a>b)throw Error('A data inicial deve ser anterior ou igual à final.');return [a,b];};
const branch=v=>num(v,'Filial');
const uid=v=>num(v,'Usuário');
const page=v=>num(v??0,'Página');
const q=(root,pairs)=>root+'?'+pairs.map(([k,v])=>v===undefined?encodeURI(k).replace(/#/g,'%23'):enc(k)+'='+enc(v)).join('&');
const raw=(s)=>enc(s);
const filialList=u=>q('/filial/regional',[['cod_usuario',uid(u)]]);
const regionalList=(r,f,u)=>q('/filial/regional',[['regional_cod',num(r,'Regional')],['filial_cod',branch(f)],['cod_usuario',uid(u)]]);
const parseBarcode=b=>{b=val(b,'Código de barras');if(!/^\d{7,14}$/.test(b))throw Error('Informe um código numérico HTN entre 7 e 14 dígitos.');return {marca:b.slice(0,4),produto:b.slice(4,b.length===9?8:7)};};
const product=(f,m,p)=>q('/produto',[['marca_cod',num(m,'Marca')],['produto_cod',num(p,'Produto')],['filial_cod',branch(f)]]);
const similar=(f,o={})=>q('/produto_similar',[['e.filial_cod',branch(f)],...Object.entries({'e.estoque_num::text':o.numero,'p.linha_cod':o.linha,'p.modelo_cod':o.modelo,'p.tipo_cod':o.tipo,produto_cor:o.cor}).filter(([,v])=>optional(v)).map(([k,v])=>[k,safe(v)])]);
g.HTNContracts=Object.freeze({q,product,similar,parseBarcode,uid,branch});
})(window);
