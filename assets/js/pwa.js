(()=>{'use strict';
 const button=document.getElementById('install-app');
 let promptEvent=null,refreshing=false;
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const sync=()=>{button.hidden=standalone();};
 sync();
 addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;sync();});
 addEventListener('appinstalled',()=>{promptEvent=null;button.hidden=true;});
 button.addEventListener('click',async()=>{
  if(promptEvent){const event=promptEvent;promptEvent=null;await event.prompt();await event.userChoice;return;}
  alert(/iPad|iPhone|iPod/.test(navigator.userAgent)?'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.':'Abra o menu do navegador e escolha Instalar aplicativo ou Adicionar à tela inicial.');
 });
 if('serviceWorker' in navigator){
  const hadController=Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController&&!refreshing){refreshing=true;location.reload();}});
  addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js',{scope:'./'}).then(r=>r.update()).catch(()=>{}));
 }
})();
