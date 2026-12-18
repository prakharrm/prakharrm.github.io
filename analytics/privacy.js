const off=document.cookie.split('; ').includes('pm_off=1')
const toggle=document.getElementById('toggle')
toggle.textContent=off?'Allow analytics again':'Disable analytics across this domain'
toggle.onclick=()=>{
  function set(key,age){
    document.cookie='pm_'+key+'=1; Domain=prakharmahant.me; Path=/; Secure; SameSite=Lax; Max-Age='+age
  }
  set('off',off?0:31536000)
  if(!off){set('v',0);set('s',0)}
  location.reload()
}
