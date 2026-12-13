'use strict';
(()=>{
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],store={get(k,d=''){try{return localStorage.getItem('cabin6:'+k)||d}catch{return d}},set(k,v){try{localStorage.setItem('cabin6:'+k,v)}catch{}}};let role=store.get('role','shanshan'),data,cart=new Map(),filter='all',memoryMode='photos',syncing=null,queuedRefresh=null,isLoggedIn=false,leaving=false,settingsDirty=false,toastTimer,lastActivity=Date.now();
const backupRoutes={config:'/config',messages:'/messages',wishlist:'/wishlist',diary:'/diary',decisions:'/decisions',polaroids:'/polaroids',menu:'/food/menu',orders:'/food/orders',next:'/v2/state'};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const toast=t=>{const n=$('#toast');n.textContent=t;n.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.classList.remove('show'),3800)};
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const date=t=>{const d=new Date(t);return Number.isFinite(d.getTime())?d.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric'}):'珍藏的回忆'};
const daysBetween=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
const name=r=>r==='zuzhe'?(data?.config.config_partner_a||'陈祖哲'):(data?.config.config_partner_b||'白珊珊');
async function api(route,method='GET',body){if(method!=='GET'&&navigator.onLine===false)throw Error('当前离线，请联网后重试；本次内容仍保留在页面中。');let r;try{r=await fetch('/api'+route,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)})}catch{throw Error('连接暂时没有回应，请检查网络后再试')};let d;try{d=await r.json()}catch{throw Error('小屋正在恢复连接，请稍后重试')};if(r.status===401&&route!=='/v2/login'){lock();throw Error('请重新输入小屋口令')}if(!r.ok)throw Error(d.error||'这次没有保存成功，请重试');return d}
function lock(){gameRequest++;dailyGame=undefined;chosenPhoto=undefined;$('#duo-print img').removeAttribute('src');$('#duo-options').replaceChildren();$('#duo-result').textContent='';clearChat();isLoggedIn=false;$('#login-form').hidden=false;$('#login-retry').hidden=true;$('#app').hidden=true;$('#login-view').hidden=false;data=undefined;all('dialog[open]').forEach(d=>d.close());$('#login-status').textContent='输入共享口令，回到我们的小屋。'}
function button(text,action,cls='text-button'){const b=el('button',text,cls);b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await action()}catch(e){toast(e.message)}finally{b.disabled=false}});return b}
function empty(target,text){target.replaceChildren(el('p',text,'empty'))}
function open(id){const dialog=$('#'+id);dialog.showModal();setTimeout(()=>(dialog.querySelector('input:not([type=file]),textarea,select')||dialog.querySelector('button'))?.focus(),0)}
all('[data-open]').forEach(b=>b.addEventListener('click',()=>open(b.dataset.open)));all('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));all('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
function navigate(){const id=location.hash.slice(1);const page=['today','memories','chat','letters','wishes','kitchen','settings'].includes(id)?id:'today';all('[data-panel]').forEach(n=>n.hidden=n.dataset.panel!==page);all('[data-page]').forEach(n=>{const active=n.dataset.page===page;n.classList.toggle('active',active);if(active)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current')});document.title=({chat:'双人聊天',today:'今天',memories:'回忆相册',letters:'悄悄话',wishes:'心愿清单',kitchen:'两人食堂',settings:'小屋设置'}[page])+' · 时光小屋'}
const chatForm=$('#chat-form'),inputChat=chatForm.querySelector('textarea'),logChat=$('#chat-log'),stateChat=$('#chat-state');
let versionChat='',pendingChat,readingChat=false,chatRole,chatSession=0;
const jumpChat=$('#chat-jump'),faces=$('#chat-emoji'),faceButton=$('#chat-face');
const sendChat=chatForm.querySelector('.primary'),chatLimit=$('#chat-limit');
let chatRows=[],quoteId=null,photoData='',typingUntil=0,serverOffset=0,uploadMode='',chatRead=0;
const previewChat=$('#chat-preview'),fileChat=$('#chat-file');
const peerButton=$('#peer-avatar');
let patTimer,patBusy=false,patTime=0;
function shakeAvatar(el){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 el.animate([0,-13,11,-8,6,-3,0].map(angle=>({transform:'rotate('+angle+'deg)'})),{duration:530,easing:'ease-out'});
}
peerButton.onclick=async e=>{
 if(patBusy||!isLoggedIn||role!==chatRole)return;
 const now=Date.now();
 if(e.detail!==0&&now-patTime>420){
  patTime=now;
  clearTimeout(patTimer);
  patTimer=setTimeout(()=>toast('双击头像，拍一拍'+name(role==='zuzhe'?'shanshan':'zuzhe')),430);
  return;
 }
 clearTimeout(patTimer);patTime=0;patBusy=true;
 const session=chatSession;
 shakeAvatar(peerButton);
 try{
  await api('/v2/chat','POST',{id:crypto.randomUUID(),role,kind:'pat'});
  if(session===chatSession){jumpChat.click();updateChat()}
 }catch(err){toast(err.message)}
 finally{setTimeout(()=>{patBusy=false},900)}
};
const patInput=$('#pat-input'),patDialog=$('#pat-dialog'),patEdit=$('#pat-edit');
let patOwner;
patInput.oninput=()=>{
 $('#pat-example').textContent='对方看到：我拍了拍「'+name(patOwner)+'」'+patInput.value.trim();
};
patEdit.onclick=async()=>{
 patEdit.disabled=true;
 const session=chatSession;
 patOwner=role;
 try{
  const settings=await api('/v2/chat/pat-settings','POST',{role:patOwner});
  if(session!==chatSession||role!==patOwner||location.hash!=='#chat')return;
  $('#pat-heading').textContent=name(patOwner)+'的拍一拍';
  patInput.value=settings.suffix;patInput.oninput();open('pat-dialog');
 }catch(err){toast(err.message)}finally{patEdit.disabled=false}
};
$('#pat-form').onsubmit=async e=>{
 e.preventDefault();
 const save=e.currentTarget.querySelector('[type=submit]');
 if(save.disabled||role!==patOwner)return;
 save.disabled=true;
 try{
  await api('/v2/chat/pat-settings','POST',{role:patOwner,suffix:patInput.value.trim()});
  patDialog.close();toast('拍一拍文案已保存');
 }catch(err){$('#pat-example').textContent=err.message}finally{save.disabled=false}
};
function patText(m){
 return (m.role===role?'我拍了拍「'+name(role==='zuzhe'?'shanshan':'zuzhe')+'」':'「'+name(m.role)+'」拍了拍我')+(m.suffix||'');
}
const describeChat=m=>m?.kind==='pat'?patText(m):!m?'消息已超出最近 100 条':m.kind==='recalled'?'消息已撤回':m.kind==='heart'?'♥ 想你了':m.kind==='photo'?'[图片] '+m.text:m.text;
function showPreview(){
 const quoted=chatRows.find(m=>m.id===quoteId);
 previewChat.hidden=!photoData&&!quoteId;
 previewChat.querySelector('span').textContent=quoteId?'回复 '+(quoted?name(quoted.role)+'：':'')+describeChat(quoted):'图片 · 可以加一句话';
 const img=previewChat.querySelector('img');
 img.hidden=!photoData;
 if(photoData)img.src=photoData;else img.removeAttribute('src');
 sizeComposer();
}
previewChat.querySelector('button').onclick=()=>{photoData='';quoteId=null;showPreview()};
function chatAvatar(el,r,stamp){
 const key=r+':'+stamp;
 if(el.dataset.key===key)return;
 el.dataset.key=key;el.textContent=name(r).slice(-1);
 if(stamp){
  const img=new Image();img.alt=name(r);img.src='/api/v2/chat/image?id=avatar_'+r+'&v='+stamp;
  img.onload=()=>{if(el.dataset.key===key)el.replaceChildren(img)};
 }
}
function pickChatImage(mode){uploadMode=mode;fileChat.value='';fileChat.click()}
$('#chat-photo').onclick=()=>pickChatImage('photo');
$('#my-avatar').onclick=()=>pickChatImage('avatar');
fileChat.onchange=async()=>{
 const file=fileChat.files[0],session=chatSession,avatar=uploadMode==='avatar';
 if(!file)return;
 try{
  if(file.size>20000000)throw Error('请选择 20 MB 以内的图片');
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const ratio=Math.min(1,(avatar?240:1440)/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  let image;
  for(const q of [.86,.7,.5,.32]){image=canvas.toDataURL('image/jpeg',q);if(image.length<900000)break}
  if(session!==chatSession)return;
  if(image.length>=900000)throw Error('图片过大，请换一张试试');
  if(avatar){
   await api('/v2/chat','POST',{role,kind:'avatar',id:crypto.randomUUID(),image});toast('头像已更新');updateChat();
  }else{photoData=image;showPreview();jumpChat.click()}
 }catch(e){toast(e.message||'图片读取失败')}
};
$('#chat-heart').onclick=async e=>{
 const btn=e.currentTarget;btn.disabled=true;
 try{await api('/v2/chat','POST',{id:crypto.randomUUID(),role,kind:'heart'});jumpChat.click();updateChat()}
 catch(err){toast(err.message)}finally{btn.disabled=false}
};
function decorateMessage(row,m,bubble){
 if(m.kind==='recalled'){bubble.textContent=(m.role===role?'你':name(m.role))+'撤回了一条消息';row.classList.add('recalled');return}
 if(m.reply){
  const quote=document.createElement('button');quote.className='quoted-chat';
  const source=chatRows.find(item=>item.id===m.reply);
  quote.textContent='↳ '+describeChat(source);quote.disabled=!source;
  quote.onclick=()=>document.getElementById(m.reply)?.scrollIntoView({block:'center'});
  row.append(quote);
 }
 if(m.kind==='photo'){
  const img=new Image();img.alt='聊天图片';img.loading='lazy';img.src='/api/v2/chat/image?id='+m.id;
  const view=()=>{$('#lightbox-image').src=img.src;$('#lightbox-caption').textContent=m.text;open('lightbox')};
  img.tabIndex=0;img.onclick=view;img.onkeydown=e=>{if(e.key==='Enter')view()};bubble.prepend(img);
 }
 if(m.kind==='heart'){bubble.textContent='♥ 想你了';bubble.className='love-note'}
 const actions=document.createElement('div');actions.className='chat-actions';actions.hidden=true;
 const reply=document.createElement('button');reply.textContent='回复';
 reply.onclick=()=>{quoteId=m.id;showPreview();actions.hidden=true;inputChat.focus()};
 actions.append(reply);
 if(m.role===role&&m.own){
  const recall=document.createElement('button');recall.textContent='撤回';
  recall.onclick=async()=>{
   try{await api('/v2/chat/recall','POST',{role,id:m.id});actions.hidden=true;updateChat()}catch(e){toast(e.message)}
  };actions.append(recall);
 }
 bubble.tabIndex=0;bubble.setAttribute('aria-label',describeChat(m)+'，点击回复或管理');
 bubble.onclick=e=>{
  if(e.target!==bubble)return;
  const wasOpen=!actions.hidden;
  logChat.querySelectorAll('.chat-actions').forEach(a=>a.hidden=true);
  if(actions.children[1])actions.children[1].hidden=Date.now()+serverOffset-m.timestamp>120000;
  actions.hidden=wasOpen;
  if(!wasOpen)actions.scrollIntoView({block:'nearest'});
 };
 bubble.onkeydown=e=>{if(e.target===bubble&&e.key==='Enter')bubble.click()};
 row.append(bubble,actions);
}
let sendingChat=false,unreadChat=0;
function sizeComposer(){
 const follow=atEnd();
 const remaining=inputChat.maxLength-inputChat.value.length;
 chatLimit.hidden=remaining>100;
 chatLimit.textContent='还可输入 '+remaining+' 字';
 sendChat.disabled=sendingChat||(!inputChat.value.trim()&&!photoData);
 if(!sendingChat)sendChat.textContent=pendingChat?.text===inputChat.value.trim()?'重试':'发送';
 inputChat.style.height='auto';
 inputChat.style.height=Math.min(120,inputChat.scrollHeight+2)+'px';
 if(follow)logChat.scrollTop=logChat.scrollHeight;
}
inputChat.addEventListener('input',()=>{typingUntil=inputChat.value.trim()?Date.now()+4000:0;sizeComposer()});
sendChat.onmousedown=e=>{if(document.activeElement===inputChat)e.preventDefault()};
document.addEventListener('pointerdown',e=>{
 if(!faces.hidden&&!faces.contains(e.target)&&e.target!==faceButton)toggleFaces(false);
});
chatForm.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!faces.hidden){toggleFaces(false);faceButton.focus()}
});
function toggleFaces(open){
 faces.hidden=!open;faceButton.setAttribute('aria-expanded',String(open));
}
faceButton.onclick=()=>toggleFaces(faces.hidden);
inputChat.onfocus=()=>toggleFaces(false);
for(const emoji of ['❤️','🥰','😘','🤗','🥺','😂','😴','🫶']){
 const key=document.createElement('button');
 key.type='button';key.textContent=emoji;
 key.onclick=()=>{
  if(inputChat.value.length+emoji.length-inputChat.selectionEnd+inputChat.selectionStart<=1000)
   inputChat.setRangeText(emoji,inputChat.selectionStart,inputChat.selectionEnd,'end');
  toggleFaces(false);sizeComposer();inputChat.focus();
 };
 faces.append(key);
}
function atEnd(){return logChat.scrollHeight-logChat.scrollTop-logChat.clientHeight<55}
jumpChat.onclick=()=>{unreadChat=0;logChat.scrollTop=logChat.scrollHeight;jumpChat.hidden=true};
logChat.onscroll=()=>{if(atEnd()){unreadChat=0;jumpChat.hidden=true}};
function clearChat(){$("#find-results").replaceChildren();
 toggleFaces(false);jumpChat.hidden=true;
 clearTimeout(patTimer);patTime=0;
 chatRows=[];photoData='';quoteId=null;typingUntil=0;chatRead=0;showPreview();
 for(const el of [$('#my-avatar'),$('#peer-avatar')]){el.replaceChildren();delete el.dataset.key}
 chatSession++; versionChat=''; pendingChat=null; inputChat.value=''; logChat.replaceChildren();stateChat.textContent='';unreadChat=0;sizeComposer();
}
function updateChat(){
 if(!isLoggedIn||!data||document.hidden||location.hash!=='#chat')return;
 if(chatRole!==role){clearChat();chatRole=role}
 $('#chat-title').textContent='和'+name(role==='zuzhe'?'shanshan':'zuzhe')+'聊天';
 readChat();
}
async function readChat(){
 if(readingChat)return;
 readingChat=true;
 const session=chatSession;
 try{
  const seen=atEnd()&&document.hasFocus()?chatRows.findLast(m=>m.role!==role)?.id:null;
  const result=await api('/v2/chat/sync','POST',{role,version:versionChat,seen,typing:Date.now()<typingUntil});
  if(session!==chatSession)return;
  serverOffset=result.now-Date.now();
  const status=name(role)+' · '+(result.typing?'对方正在输入…':result.online?'对方在线':'对方暂离');
  if(stateChat.textContent!==status)stateChat.textContent=status;
  chatAvatar($('#my-avatar'),role,result.avatar);
  chatAvatar($('#peer-avatar'),role==='zuzhe'?'shanshan':'zuzhe',result.peerAvatar);
  chatRead=result.read;
  if(!result.messages)showRead();
  if(!result.messages)return;
  const follow=!versionChat||atEnd();
  const incomingPat=result.messages.findLast(m=>m.kind==='pat'&&m.role!==role&&result.now-m.timestamp<10000&&!chatRows.some(old=>old.id===m.id));
  if(versionChat&&incomingPat&&location.hash==='#chat'&&!document.hidden){
   shakeAvatar($('#my-avatar'));
   if(!follow)toast(patText(incomingPat));
  }
  const anchor=follow?null:[...logChat.children].find(n=>n.getBoundingClientRect().bottom>logChat.getBoundingClientRect().top);
  const y=anchor?.getBoundingClientRect().top;
  const changed=new Set(result.messages.filter(m=>chatRows.some(o=>o.id===m.id&&o.kind!==m.kind)).map(m=>m.id));
  chatRows=result.messages;if($('#find-dialog').open)findChats();
  if(quoteId&&changed.has(quoteId))showPreview();
  versionChat=result.version;
  const existing=new Map([...logChat.children].map(n=>[n.id,n]));
  const nodes=[];
  let previous;
  for(const m of result.messages){
   const old=existing.get(m.id);
   if(old&&!changed.has(m.id)&&!changed.has(m.reply)&&(previous?old.previousElementSibling?.id===previous.id:!old.previousElementSibling)){
    nodes.push(old);previous=m;continue;
   }
   if(!old&&!follow&&m.role!==role)unreadChat++;
   const date=new Date(m.timestamp);
   const newDay=!previous||date.toDateString()!==new Date(previous.timestamp).toDateString();
   const pause=newDay||m.timestamp-previous.timestamp>=300000;
   const row=document.createElement('div'),bubble=document.createElement('p');
   row.id=m.id;
   row.classList.toggle('mine',m.role===role);
   if(pause){
    const time=document.createElement('small');
    const day=date.toDateString()===new Date().toDateString()?'今天':date.toLocaleDateString('zh-CN');
    time.textContent=day+'  '+date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    row.append(time);
   }else if(previous.kind!=='pat'&&m.kind!=='pat'&&previous.role===m.role)row.classList.add('continued');
   bubble.textContent=m.text;bubble.title=name(m.role)+' · '+date.toLocaleString('zh-CN');
   if(m.kind==='pat'){
    row.classList.add('chat-pat');
    bubble.textContent=patText(m);bubble.title=date.toLocaleString('zh-CN');
    row.append(bubble);nodes.push(row);previous=m;continue;
   }
   decorateMessage(row,m,bubble);
   if(m.kind==='recalled')row.append(bubble);
   if(m.kind==='photo'){
    const more=document.createElement('button');more.className='photo-actions';more.textContent='•••';more.setAttribute('aria-label','图片消息操作');more.onclick=()=>bubble.click();row.insertBefore(more,bubble.nextSibling);
   }
   nodes.push(row);previous=m;
  }
  if(!existing.size)logChat.replaceChildren();
  const keep=new Set(nodes);
  for(const row of existing.values())if(!keep.has(row))row.remove();
  nodes.forEach((row,i)=>{
   if(row!==logChat.children[i])logChat.insertBefore(row,logChat.children[i]||null);
  });
  showRead();
  if(!nodes.length)logChat.textContent='还没有消息，跟对方打个招呼吧。';
  if(follow)jumpChat.click();
  else{
   const kept=anchor&&document.getElementById(anchor.id);
   if(kept)logChat.scrollTop+=kept.getBoundingClientRect().top-y;
   jumpChat.textContent=unreadChat?unreadChat+' 条新消息 ↓':'回到底部 ↓';
   jumpChat.hidden=false;
  }
 }catch(e){if(session===chatSession)stateChat.textContent='暂时断开，正在重连…'}finally{readingChat=false}
}
function showRead(){
 const last=chatRows.findLast(m=>m.role===role&&m.kind!=='recalled'&&m.kind!=='pat');
 const previous=logChat.querySelector('.chat-receipt');
 if(previous&&previous.parentNode.id!==last?.id)previous.remove();
 if(!last)return;
 const row=document.getElementById(last.id);
 if(!row)return;
 let label=row.querySelector('.chat-receipt');
 if(!label){label=document.createElement('span');label.className='chat-receipt';row.append(label)}
 const state=chatRead>=last.timestamp?'已读':'已发送';
 if(label.textContent!==state)label.textContent=state;
}
chatForm.onsubmit=async e=>{
 e.preventDefault();const text=inputChat.value.trim(),button=chatForm.querySelector('.primary');
 if((!text&&!photoData)||button.disabled)return;
 const session=chatSession;
 if(pendingChat?.text!==text||pendingChat.image!==photoData||pendingChat.reply!==quoteId)
  pendingChat={id:crypto.randomUUID(),role,text,kind:photoData?'photo':'text',image:photoData,reply:quoteId};
 typingUntil=0;
 sendingChat=true;toggleFaces(false);button.disabled=true;button.textContent='发送中';
 try{
  await api('/v2/chat','POST',pendingChat);
  if(session!==chatSession)return;
  if(inputChat.value.trim()===text)inputChat.value='';
  if(photoData===pendingChat.image)photoData='';
  if(quoteId===pendingChat.reply)quoteId=null;
  pendingChat=null;showPreview();jumpChat.click();if(location.hash==='#chat'&&document.activeElement===document.body)inputChat.focus({preventScroll:true});updateChat();
 }catch(err){toast(err.message)}finally{sendingChat=false;sizeComposer()}
};
inputChat.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){e.preventDefault();chatForm.requestSubmit()}};
setInterval(updateChat,2000);
document.addEventListener('visibilitychange',updateChat);
window.addEventListener('hashchange',()=>requestAnimationFrame(()=>{toggleFaces(false);if(location.hash==='#chat'){sizeComposer();updateChat()}}));
window.addEventListener('hashchange',()=>{navigate();window.scrollTo({top:0,behavior:'instant'})});navigate();
let dailyGame,gameRequest=0,chosenPhoto,gameBusy=false;
function drawGame(){
 if(!dailyGame||!data)return;
 const {prompt,answers,answered}=dailyGame;
 const mine=answered.includes(role);
 $('#duo-score').textContent=answered.length+' / 2 已答';
 $('#duo-prompt').textContent=prompt[0];
 $('#duo-options').replaceChildren(...prompt.slice(1).map((label,i)=>{
  const item=button(label,()=>loadGame(i),'duo-choice');
  item.disabled=mine||gameBusy;
  if(answers){
   const who=answered.filter(r=>answers[r]===i).map(name);
   if(who.length)item.append(el('strong',who.join(' · ')));
  }
  return item;
 }));
 $('#duo-result').textContent=answers?(answers.shanshan===answers.zuzhe?'选到一起了！':'这次不一样，聊聊为什么吧。'):mine?'已答，等对方选好就揭晓。':name(role)+'，选好后不能修改。';
}
async function loadGame(choice){
 if(!data||!isLoggedIn||gameBusy)return;
 const post=Number.isInteger(choice);
 if(!post&&(document.hidden||!['','#today'].includes(location.hash)))return;
 const id=++gameRequest;
 if(post){gameBusy=true;drawGame()}
 try{
  const game=await api('/v2/daily',post?'POST':'GET',post?{role,choice,day:dailyGame.day}:undefined);
  if(id===gameRequest&&data&&(JSON.stringify(game)!==JSON.stringify(dailyGame)||$('#duo-result button'))){dailyGame=game;drawGame()}
 }catch(e){
  if(id!==gameRequest)return;
  if(post){toast(e.message);return}
  $('#duo-result').replaceChildren(button('重新同步题目',()=>loadGame()));
 }finally{if(post){gameBusy=false;if(id===gameRequest)drawGame()}}
}
setInterval(()=>{if(!dailyGame?.answers||dailyGame.day!==day())loadGame()},15000);
window.addEventListener('hashchange',()=>loadGame());
document.addEventListener('visibilitychange',()=>loadGame());
function flipPhoto(next){
 const pool=photoSources().filter(p=>safeImage(p.src));
 const current=pool.findIndex(p=>p.src===chosenPhoto?.src);
 let i=current;
 if(i<0)i=Math.floor(Date.parse(day())/86400000)%pool.length;
 else if(next&&pool.length>1)i=(i+1+Math.floor(Math.random()*(pool.length-1)))%pool.length;
 chosenPhoto=pool[i];
 $('.duo-memory').hidden=!chosenPhoto;
 if(!chosenPhoto)return;
 $('#duo-next').disabled=pool.length<2;
 const img=$('#duo-print img');
 const src=safeImage(chosenPhoto.src);
 if(img.src!==src)img.src=src;
 $('#duo-print span').textContent=(chosenPhoto.timestamp?date(chosenPhoto.timestamp)+' · ':'')+(chosenPhoto.caption||'我们的照片');
}
$('#duo-next').onclick=()=>flipPhoto(true);
$('#duo-print').onclick=()=>{
 $('#lightbox-image').src=safeImage(chosenPhoto.src);$('#lightbox-image').alt=chosenPhoto.caption||'照片';
 $('#lightbox-caption').textContent=$('#duo-print span').textContent;open('lightbox');
};
const selectedMonth={photos:'',diary:'',letters:''};
function monthOf(item){
 const value=item.timestamp||item.date||(Number(item.id)>1e11?Number(item.id):null);
 if(!value)return '未标日期';
 const t=new Date(/^\d{13}$/.test(value)?Number(value):value);
 return isNaN(t)?'未标日期':new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'Asia/Shanghai'}).format(t);
}
function byMonth(type,items){
 const months=[...new Set(items.map(monthOf))].sort().reverse();
 if(!months.includes(selectedMonth[type]))selectedMonth[type]='';
 if(type==='letters'||type===memoryMode){
  const strip=$(type==='letters'?'#letter-month':'#memory-month');
  strip.hidden=!months.length;
  strip.replaceChildren(...['',...months].map(month=>{
   const b=button(month||'全部月份',()=>{
    selectedMonth[type]=month;
    ({letters,photos,diary:diaries})[type]();
   },'month-key');
   b.setAttribute('aria-pressed',String(month===selectedMonth[type]));return b;
  }));
 }
 return selectedMonth[type]?items.filter(item=>monthOf(item)===selectedMonth[type]):items;
}
function picker(target,label,items,describe,action){
 const box=$(target);
 box.hidden=!items.length;
 let index=-1;
 const result=el('span');result.setAttribute('aria-live','polite');
 const pick=button(label,()=>{
  index=index<0?Math.floor(Math.random()*items.length):(index+1+Math.floor(Math.random()*Math.max(1,items.length-1)))%items.length;
  const chosen=items[index];result.textContent=describe(chosen);
  if(action)result.append(button('加入餐单',()=>action(chosen)));
 },'secondary');
 box.replaceChildren(pick,result);
}
function addMeal(dish){
 const count=cart.get(dish.id)||0;
 if(count>=20)return toast('这道菜已经选了 20 份');
 cart.set(dish.id,count+1);persistDrafts();renderCart();toast(dish.name+' 已加入餐单');
}
function findChats(){
 const key=$('#find-key').value.trim();
 const results=$('#find-results');
 const hits=chatRows.filter(m=>m.kind!=='recalled'&&matches(key,describeChat(m),name(m.role))).reverse();
 results.replaceChildren(...hits.map(m=>{
  const hit=button('',()=>{
   const row=document.getElementById(m.id);
   if(!row)return toast('消息已不在最近记录中');
   $('#find-dialog').close();row.scrollIntoView({block:'center'});
   row.classList.add('chat-hit');setTimeout(()=>row.classList.remove('chat-hit'),2200);
  },'find-entry');
  hit.append(el('small',name(m.role)+' · '+date(m.timestamp)),el('span',describeChat(m)));return hit;
 }));
 if(!hits.length)results.textContent='最近 100 条里没有找到。';
}
$('#chat-find').onclick=()=>{$('#find-key').value='';findChats();open('find-dialog')};
$('#find-key').oninput=findChats;
function roleUI(){updateChat();if(!gameBusy)drawGame();$('#role-button').textContent='我是 '+name(role)+' ⇄';$('#greeting').textContent=name(role)+'，今天也想和你一起。'}
$('#role-button').addEventListener('click',()=>{role=role==='shanshan'?'zuzhe':'shanshan';store.set('role',role);roleUI();toast('现在以 '+name(role)+' 的身份记录日常')});
function upcoming(){const today=day(),meet=data.config.config_meet_date||'2024-05-03',year=Number(today.slice(0,4));const source=[...data.next.events,{id:'anniversary',title:'我们的恋爱周年纪念日',day:meet,yearly:true}];const configured=data.config.config_countdown_target;if(/^\d{4}-\d{2}-\d{2}$/.test(configured||''))source.push({id:'legacy-countdown',title:data.config.config_countdown_title||'下一次期待',day:configured,yearly:false});return source.filter(e=>Number.isFinite(Date.parse(e.day))).map(e=>{let target=e.day;if(e.yearly){target=year+e.day.slice(4);if(!Number.isFinite(Date.parse(target))||new Date(target).toISOString().slice(0,10)!==target)target=year+'-02-28';if(target<today)target=(year+1)+target.slice(4)}return {...e,target,remaining:daysBetween(today,target)}}).sort((a,b)=>a.remaining-b.remaining).filter(e=>e.remaining>=0)}
function moodUI(){const icons={'开心':'☀','平静':'☁','想你':'♡','疲惫':'☾','需要抱抱':'🫂'};$('#mood-pair').replaceChildren(...['zuzhe','shanshan'].map(r=>{const m=data.next.moods.find(m=>m.role===r&&m.day===day()),card=el('article',undefined,'mood-card'),body=document.createElement('div');body.append(el('h3',name(r)),el('p',m?m.mood:'还没记录今天的心情'),el('p',m?.note||'把今天的小心事，慢慢说给我听。'));card.append(el('span',icons[m?.mood]||'♡','mood-icon'),body);return card}))}
function home(){flipPhoto(false);$('#house-banner').textContent=data.config.config_custom_announcement||'';$('#house-banner').hidden=!data.config.config_custom_announcement;roleUI();$('#couple-names').textContent=name('zuzhe')+' & '+name('shanshan');const meet=data.config.config_meet_date||'2024-05-03';const together=daysBetween(meet,day());$('#love-days').textContent=Number.isFinite(together)?Math.max(0,together):'—';$('#love-since').textContent='SINCE '+meet.replaceAll('-',' / ');const dates=upcoming(),next=dates[0];$('#next-event-title').textContent=next?.title||'把下次见面写在这里';$('#next-event-days').textContent=next?.remaining??'—';$('#next-event-date').textContent=next?next.target+(next.remaining===0?' · 就是今天':''):'';
 $('#event-list').replaceChildren(...dates.slice(0,6).map(e=>{const card=el('article',undefined,'event-mini');card.append(el('strong',e.title),el('p',e.target+' · '+(e.remaining===0?'就是今天':'还有 '+e.remaining+' 天')));if(e.id.startsWith('v2_event:'))card.append(button('移除',async()=>{if(!confirm('移除这个纪念日？'))return;data.next=await api('/v2/events?id='+encodeURIComponent(e.id),'DELETE');home()}));return card}));
 const timeline=[...data.messages.map(x=>({title:(x.author||'我们')+' 留下一句话',text:x.text,t:x.timestamp||Date.parse(x.date)||Number(x.id)||0,icon:'✉'})),...data.diary.map(x=>({title:x.title||'记下普通又特别的一天',text:x.content,t:x.timestamp,icon:'✎'})),...data.polaroids.map(x=>({title:x.title||x.msg||'收藏一个新瞬间',text:'一张属于我们的照片',t:x.timestamp,icon:'▧'}))].sort((a,b)=>b.t-a.t).slice(0,4);
 $('#home-timeline').replaceChildren(...timeline.map(x=>{const row=el('article',undefined,'timeline-item'),body=document.createElement('div');body.append(el('h3',x.title),el('p',(x.text||'').slice(0,75)));row.append(el('span',x.icon,'timeline-icon'),body,el('time',date(x.t)));return row}));if(!timeline.length)empty($('#home-timeline'),'故事刚刚开始，写下今天的第一句话吧。');moodUI();$('#wish-summary').textContent='已实现 '+data.wishlist.filter(x=>x.completed).length+' 个共同心愿';
}
function photoSources(){let configured=[];try{const val=data.config.config_photo_list;configured=Array.isArray(val)?val:val?JSON.parse(val):[]}catch{}const base=configured.length?configured:[{src:'/images/1.jpg',caption:'我们的甜蜜约定'},{src:'/images/2.jpg',caption:'两颗心贴得更近'},...['124425','124443','124500','124528','124546'].map((t,i)=>({src:'/images/IMG_20260206_'+t+'.webp',caption:['美好的一天','眼里都是你','温柔流淌的时光','爱意溢出屏幕','想陪你走过四季'][i]})),{src:'/images/mmexport1770353248593.jpg',caption:'定格在这一刻'}];return [...data.polaroids.map(x=>({...x,src:x.imgData||x.image||x.src,caption:x.title||x.msg||'我们的回忆',uploaded:true})),...base]}
function safeImage(src){if(typeof src!=='string')return '';if(/^data:image\/(jpeg|png|webp);base64,/i.test(src))return src;try{const u=new URL(src,location.origin+'/');return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}}
function photos(){$('#photo-grid').replaceChildren(...byMonth('photos',photoSources()).filter(p=>matches($('#memory-search').value,p.caption)).map(p=>{const card=el('article',undefined,'photo-item'),b=el('button',undefined,'photo-open'),img=el('img');img.alt=p.caption||'我们的回忆';img.loading='lazy';img.src=safeImage(p.src);img.addEventListener('error',()=>{img.removeAttribute('src');img.alt='照片暂时无法加载'}, {once:true});b.append(img);b.addEventListener('click',()=>{$('#lightbox-image').src=safeImage(p.src);$('#lightbox-image').alt=p.caption;$('#lightbox-caption').textContent=p.caption;open('lightbox')});img.decoding='async';img.width=450;img.height=600;b.setAttribute('aria-label','查看照片：'+(p.caption||'我们的回忆'));card.append(b,el('p',p.caption),el('small',p.timestamp?date(p.timestamp):'OUR PRECIOUS MOMENT'));if(p.uploaded)card.append(button('移除照片',async()=>{if(!confirm('从云相册删除这张照片？'))return;await api('/polaroids?id='+encodeURIComponent(p.id),'DELETE');await refreshAfterSave();toast('照片已移除')},'delete'));return card}));if(memoryMode==='photos')$('#memory-count').textContent='共 '+photoSources().length+' 张照片 · 匹配 '+$('#photo-grid').children.length+' 张';if(!$('#photo-grid').children.length)empty($('#photo-grid'),'没有找到相关照片，换个关键词试试。')}
function diaries(){$('#diary-list').replaceChildren(...byMonth('diary',[...data.diary]).sort((a,b)=>b.timestamp-a.timestamp).filter(d=>matches($('#memory-search').value,d.title,d.content,d.author)).map(d=>{const card=el('article',undefined,'diary-entry');card.append(el('p',(d.author||d.role||'我们')+' · '+date(d.timestamp),'entry-meta'),el('h2',d.title||'今天的小故事'),el('p',d.content||d.text||''),button('删除这篇日记',async()=>{if(!confirm('确定删除这篇日记？'))return;await api('/diary?id='+encodeURIComponent(d.id),'DELETE');await refreshAfterSave()},'delete'));return card}));const found=$('#diary-list').children.length;if(!found)empty($('#diary-list'),data.diary.length?'没有找到相关日记，换个关键词试试。':'写下第一次记录，未来一定会很喜欢现在的你们。');if(memoryMode==='diary')$('#memory-count').textContent='共 '+data.diary.length+' 篇日记 · 匹配 '+found+' 篇'}
function letters(){$('#letter-grid').replaceChildren(...byMonth('letters',[...data.messages]).reverse().filter(n=>matches($('#letter-search').value,n.text,n.author)).map(n=>{const card=el('article',undefined,'letter');card.append(el('span','♡','letter-heart'),el('p',n.text),el('div',(n.author||'给你')+' · '+date(n.timestamp||n.date||Number(n.id)),'entry-meta'),button('移除便签',async()=>{if(!confirm('确定移除这张便签？'))return;await api('/messages?id='+encodeURIComponent(n.id),'DELETE');await refreshAfterSave()},'delete'));return card}));if(!$('#letter-grid').children.length)empty($('#letter-grid'),data.messages.length?'没有找到这张便签，试试别的关键词。':'这里的每一句话，都只写给你。')}
const categories={daily:'日常小事',travel:'一起出发',food:'关于美食',special:'特别纪念'};
function wishes(){picker('#wish-picker','抽个未完成心愿',data.wishlist.filter(w=>!w.completed),w=>w.title);const done=data.wishlist.filter(x=>x.completed).length;$('#wish-progress').max=Math.max(1,data.wishlist.length);$('#wish-progress').value=done;$('#wish-progress-label').textContent='已经一起完成 '+done+' / '+data.wishlist.length+' 个心愿，下一件也慢慢来。';const list=data.wishlist.filter(w=>(filter==='all'||(filter==='done'?w.completed:!w.completed))&&matches($('#wish-search').value,w.title,categories[w.category]));$('#wish-list').replaceChildren(...list.map(w=>{const row=el('article',undefined,'wish-row'+(w.completed?' done':'')),info=document.createElement('div');const b=button(w.completed?'✓':'',async()=>{data.wishlist=(await api('/v2/wishes','POST',{action:'toggle',id:w.id,completed:!w.completed})).items;wishes();home()},'wish-check'+(w.completed?' checked':''));b.setAttribute('aria-label',(w.completed?'取消完成：':'完成心愿：')+w.title);b.setAttribute('aria-pressed',String(!!w.completed));info.append(el('h3',w.title),el('small',categories[w.category]||'我们的心愿'));row.append(b,info,button('移除',async()=>{if(!confirm('移除这个心愿？'))return;data.wishlist=(await api('/v2/wishes','POST',{action:'delete',id:w.id})).items;wishes();home()},'delete'));return row}));if(!list.length)empty($('#wish-list'),filter==='done'?'下一个完成的心愿，会是怎样的惊喜？':'新的愿望，留给我们一起填写。');$('#decision-list').replaceChildren(...[...data.decisions].reverse().slice(0,15).map(d=>el('p',date(d.timestamp)+' · '+(d.result||d.choice||d.text||d.title||'一起做了一个选择'))))}
function kitchen(){const meals=data.menu.filter(d=>d.available!==false&&matches($('#menu-search').value,d.name,d.desc,d.tag));picker('#meal-picker','随机挑一道',meals,d=>d.name,addMeal);$('#menu-grid').replaceChildren(...meals.map(d=>{const card=el('article',undefined,'dish');card.append(el('span',d.emoji||'🍽'),el('h3',d.name),el('p',d.desc||d.tag||'爱意是最好的调味'),button('＋ 放进餐单',()=>addMeal(d),'secondary'));return card}));if(!$('#menu-grid').children.length)empty($('#menu-grid'),'没有找到这道菜，换个关键词看看。');renderCart();const statuses={pending:'待接单',cooking:'正在做',delivering:'准备开饭',completed:'已完成'};$('#order-list').replaceChildren(...[...data.orders].sort((a,b)=>b.timestamp-a.timestamp).map(o=>{const card=el('article',undefined,'order-card');card.append(el('h3',(o.customer||o.author||o.name||'我们的餐单')+' · '+date(o.timestamp)),el('p',(o.items||[]).map(x=>(x.name||'心意料理')+' × '+(x.quantity||x.qty||1)).join(' / ')||'一份特别的心意'));if(o.note||o.remark)card.append(el('p',o.note||o.remark,'muted'));card.append(el('span',statuses[o.status]||'状态待更新','order-status status-'+(o.status||'pending')));return card}));if(!data.orders.length)empty($('#order-list'),'今晚吃什么？让喜欢的人来点一道菜。')}
function renderCart(){let unavailable=false;$('#cart-list').replaceChildren(...[...cart].map(([id,quantity])=>{const dish=data.menu.find(d=>d.id===id&&d.available!==false),row=el('div',undefined,'cart-line');if(!dish)unavailable=true;row.append(el('span',dish?.name||'已下架的菜品',dish?undefined:'cart-unavailable'),button('−',()=>{if(quantity<=1)cart.delete(id);else cart.set(id,quantity-1);persistDrafts();renderCart()}),el('b','× '+quantity));return row}));if(!cart.size)$('#cart-list').append(el('p','餐盘还空着，选一道喜欢的吧。','muted'));$('#place-order').disabled=!cart.size||unavailable;if(unavailable)$('#cart-list').append(el('p','有菜品已下架，请先移除再下单。','cart-unavailable'))}

function settings(force=false){if(!force&&(settingsDirty||$('#settings-form').contains(document.activeElement)))return;$('#partner-a').value=name('zuzhe');$('#partner-b').value=name('shanshan');$('#meet-date').value=data.config.config_meet_date||'2024-05-03';$('#countdown-title').value=data.config.config_countdown_title||'';$('#countdown-day').value=data.config.config_countdown_target||'';$('#house-note').value=data.config.config_custom_announcement||''}
function matches(query,...values){return values.filter(v=>v!=null).join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())}
function syncBanner(message){$('#sync-banner').hidden=!message;$('#sync-banner-text').textContent=message||''}
function changed(old,next,keys){return !old||keys.some(key=>JSON.stringify(old[key])!==JSON.stringify(next[key]))}
function renderSnapshot(next){const old=data;data=next;if(!old||dailyGame?.day!==day())loadGame();all('[data-private-src]').forEach(img=>{if(!img.getAttribute('src'))img.src=img.dataset.privateSrc});
 if(changed(old,next,['config','messages','diary','polaroids','wishlist','next']))home();
 if(changed(old,next,['config','polaroids']))photos();if(changed(old,next,['diary']))diaries();if(changed(old,next,['messages']))letters();if(changed(old,next,['wishlist','decisions']))wishes();if(changed(old,next,['menu','orders']))kitchen();if(changed(old,next,['config']))settings();
 $('#app').hidden=false;$('#login-view').hidden=true;
}
async function performSync(quiet){$('#sync-label').textContent='同步中';$('#sync-button').setAttribute('aria-busy','true');try{
 const next=await api('/v2/snapshot');renderSnapshot(next);$('#sync-label').textContent='已同步';$('#cloud-status').textContent='● 已连接云端 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});syncBanner('');
}catch(e){$('#sync-label').textContent='重试同步';$('#cloud-status').textContent='连接中断 · 内容未清空';syncBanner(navigator.onLine===false?'当前离线，未发送内容仍保留在页面；联网后可以重新同步。':'暂时未能同步，已有内容仍保留，请稍后重试。');if(!data){$('#login-status').textContent=e.message;$('#login-retry').hidden=false;$('#login-form').hidden=isLoggedIn}if(!quiet)toast(e.message);throw e}finally{$('#sync-button').removeAttribute('aria-busy')}}
function reload({force=true,quiet=false}={}){if(syncing){if(!force)return syncing;if(!queuedRefresh)queuedRefresh=syncing.catch(()=>{}).then(()=>{queuedRefresh=null;return reload({force:false,quiet})});return queuedRefresh}syncing=performSync(quiet).finally(()=>syncing=null);return syncing}
async function refreshAfterSave(){try{await reload({force:true,quiet:true})}catch{syncBanner('内容已保存到云端，列表暂时未同步；请点「重新同步」，无需重复提交。')}}

async function form(selector,fn){$(selector).addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;const old=b.textContent;b.textContent='正在保存…';$(selector).querySelector('.form-error')?.remove();try{await fn();clearDraft(selector);const d=b.closest('dialog');if(d)d.close()}catch(err){let message=$(selector).querySelector('.form-error');if(!message){message=el('p',undefined,'form-error');message.setAttribute('role','alert');$(selector).append(message)}message.textContent=err.message;toast(err.message);if(selector==='#login-form')$('#login-status').textContent=err.message}finally{b.disabled=false;b.textContent=old}})}
form('#login-form',async()=>{await api('/v2/login','POST',{password:$('#login-password').value});$('#login-password').value='';isLoggedIn=true;await reload();const next=new URLSearchParams(location.search).get('next');if(next&&next.startsWith('/')&&!next.startsWith('//'))location.assign(next)});
form('#mood-form',async()=>{data.next=await api('/v2/mood','PUT',{role,mood:$('#mood-choice').value,note:$('#mood-note').value.trim()});moodUI();toast('心情已经放到对方看得到的地方')});
form('#event-form',async()=>{data.next=await api('/v2/events','POST',{title:$('#event-title').value.trim(),day:$('#event-day').value,yearly:$('#event-yearly').checked});$('#event-form').reset();home();toast('这个日子，我们一起记住')});
form('#letter-form',async()=>{await sendLetter($('#letter-text').value.trim());$('#letter-form').reset();toast('便签已经贴好，对方刷新就能看到')});
async function sendLetter(text,key='#letter-form'){const payload={text,author:name(role)};await api('/messages','POST',{id:requestId(key,payload,true),text,author:name(role),date:new Date().toISOString(),timestamp:Date.now(),emoji:'♡',color:'#f7e5d0',x:20,y:20});delete pendingIds[key];persistDrafts();await refreshAfterSave()}
form('#diary-form',async()=>{await api('/diary','POST',{id:requestId('#diary-form',{title:$('#diary-title').value,content:$('#diary-content').value,role}),title:$('#diary-title').value.trim(),content:$('#diary-content').value.trim(),author:name(role),role,mood:'❤️',date:day(),timestamp:Date.now()});$('#diary-form').reset();await refreshAfterSave();toast('今天的故事，已经好好收起来了')});
async function imageData(file){if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw Error('请选择 15MB 内的 JPG、PNG 或 WebP 照片');const url=URL.createObjectURL(file),img=new Image();try{img.src=url;await img.decode();const scale=Math.min(1,1400/img.naturalWidth,1400/img.naturalHeight),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const result=canvas.toDataURL('image/jpeg',.8);if(result.length>2000000)throw Error('这张照片压缩后仍较大，请缩小后再试');return result}finally{URL.revokeObjectURL(url)}}
form('#photo-form',async()=>{const imgData=await imageData($('#photo-file').files[0]);await api('/polaroids','POST',{id:requestId('#photo-form',{caption:$('#photo-caption').value,file:$('#photo-file').files[0].name,size:$('#photo-file').files[0].size,modified:$('#photo-file').files[0].lastModified}),imgData,title:$('#photo-caption').value.trim(),msg:$('#photo-caption').value.trim(),date:day(),timestamp:Date.now()});$('#photo-form').reset();await refreshAfterSave();toast('新照片已上传，另一台设备也能看到')});
form('#wish-form',async()=>{data.wishlist=(await api('/v2/wishes','POST',{action:'add',title:$('#wish-title').value.trim(),category:$('#wish-category').value})).items;$('#wish-form').reset();wishes();home();toast('又多了一件想和你一起做的事')});
form('#settings-form',async()=>{await api('/config','POST',{config_partner_a:$('#partner-a').value.trim(),config_partner_b:$('#partner-b').value.trim(),config_meet_date:$('#meet-date').value,config_countdown_title:$('#countdown-title').value.trim(),config_countdown_target:$('#countdown-day').value,config_custom_announcement:$('#house-note').value.trim()});data.config={...data.config,config_partner_a:$('#partner-a').value.trim(),config_partner_b:$('#partner-b').value.trim(),config_meet_date:$('#meet-date').value,config_countdown_title:$('#countdown-title').value.trim(),config_countdown_target:$('#countdown-day').value,config_custom_announcement:$('#house-note').value.trim()};settingsDirty=false;home();toast('小屋设置已同步')});
form('#password-form',async()=>{await api('/v2/password','PUT',{currentPassword:$('#old-password').value,password:$('#new-password').value});$('#password-form').reset();clearAllDrafts();lock();toast('口令已修改，请用新口令重新登录')});
$('#place-order').addEventListener('click',async()=>{const b=$('#place-order');b.disabled=true;try{const items=[...cart].map(([id,quantity])=>({id,quantity}));if(!items.length)throw Error('先选择想吃的菜吧');const payload={role,note:$('#order-note').value.trim(),items};await api('/v2/orders','POST',{id:'ord_'+requestId('order',payload),...payload});cart.clear();$('#order-note').value='';delete pendingIds.order;persistDrafts();await refreshAfterSave();toast('餐单已送达，同一份餐单重复重试也只记一次')}catch(e){toast(e.message)}finally{renderCart()}});

$('#open-event').addEventListener('click',()=>open('event-dialog'));$('#open-mood').addEventListener('click',()=>open('mood-dialog'));$('#open-diary').addEventListener('click',()=>open('diary-dialog'));$('#send-heart').addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{await sendLetter('♡ 今天的心动也留给你。我想你啦。','#send-heart');toast('一颗心，已经送到对方的信箱')}catch(e){toast(e.message)}finally{b.disabled=false}});
const ideas=['一起散步，拍下路上最好看的一片天空','一起做一道没试过的菜，失败了也算快乐','各选一首歌，交换一段最近的心情','找一部老电影，准备最喜欢的零食','给对方写一张三句话的小纸条','挑一家小店，把今天当作第一次约会','一起整理十张旧照片，聊聊当时的故事','认真说出对方最近做得很棒的三件小事'];async function pickDate(){try{const result=ideas[crypto.getRandomValues(new Uint32Array(1))[0]%ideas.length];await api('/decisions','POST',{id:crypto.randomUUID(),type:'date',result,author:name(role),timestamp:Date.now()});$('#date-idea').textContent=result;toast(result);data.decisions=await api('/decisions');wishes()}catch(e){toast(e.message)}}$('#pick-date').addEventListener('click',pickDate);$('#pick-date-again').addEventListener('click',pickDate);
$('#memory-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(!b)return;memoryMode=b.dataset.mode;all('[data-mode]').forEach(n=>n.classList.toggle('active',n===b));$('#photo-view').hidden=memoryMode!=='photos';$('#diary-view').hidden=memoryMode!=='diary';if(memoryMode==='diary')diaries();else photos()});$('#wish-filters').addEventListener('click',e=>{const b=e.target.closest('[data-filter]');if(!b)return;filter=b.dataset.filter;all('[data-filter]').forEach(n=>n.classList.toggle('active',n===b));wishes()});
$('#sync-button').addEventListener('click',()=>reload().catch(()=>{}));if(store.get('theme')==='dark')document.body.classList.add('dark');$('#theme-button').addEventListener('click',()=>{document.body.classList.toggle('dark');store.set('theme',document.body.classList.contains('dark')?'dark':'light')});
$('#export-button').addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{const records=Object.fromEntries(await Promise.all(Object.entries(backupRoutes).map(async([key,path])=>[key,await api(path)])));const next=records.next;delete records.next;const backup={version:6,exportedAt:new Date().toISOString(),data:{...records,food_menu:records.menu,food_orders:records.orders},shared:next};const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='我们的时光小屋-'+day()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('备份已导出，请保存在私密位置')}catch(e){toast(e.message)}finally{b.disabled=false}});
$('#logout-button').addEventListener('click',async()=>{try{await api('/v2/logout','POST');clearAllDrafts();leaving=true;if('caches'in window)for(const key of await caches.keys())if(key.startsWith('love-cabin-'))await caches.delete(key);location.assign('/')}catch(e){toast(e.message)}});
$('#today-label').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).format(new Date());
for(const event of ['pointerdown','keydown','scroll'])window.addEventListener(event,()=>lastActivity=Date.now(),{passive:true});setInterval(()=>{if(data&&!document.hidden&&Date.now()-lastActivity<180000)reload({force:false,quiet:true}).catch(()=>{})},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&data){lastActivity=Date.now();reload({force:false,quiet:true}).catch(()=>{})}});
const draftFields={'#letter-form':['letter-text'],'#diary-form':['diary-title','diary-content'],'#wish-form':['wish-title','wish-category'],'#photo-form':['photo-caption'],'#settings-form':['partner-a','partner-b','meet-date','countdown-title','countdown-day','house-note']};
const draftKey='cabin6:private-drafts';let savedDrafts={},draftStorageAvailable=true;try{savedDrafts=JSON.parse(sessionStorage.getItem(draftKey)||'{}')}catch{draftStorageAvailable=false}
const dirtyForms=new Set(),pendingIds=savedDrafts.pending||{};
if(Array.isArray(savedDrafts.cart))cart=new Map(savedDrafts.cart.filter(x=>Array.isArray(x)&&x.length===2&&Number.isInteger(x[1])&&x[1]>0&&x[1]<=20));$('#order-note').value=typeof savedDrafts.orderNote==='string'?savedDrafts.orderNote:'';
for(const [selector,ids] of Object.entries(draftFields)){
 const form=$(selector);const saved=savedDrafts.forms?.[selector];if(saved&&typeof saved==='object'){for(const id of ids)if(typeof saved[id]==='string')$('#'+id).value=saved[id];dirtyForms.add(selector);if(selector==='#settings-form'){settingsDirty=true;$('#settings-draft-status').textContent='已恢复未保存草稿，自动同步不会覆盖。'}}
 form.addEventListener('input',()=>{const hasText=ids.filter(id=>id!=='wish-category').some(id=>$('#'+id).value.trim())||(selector==='#photo-form'&&$('#photo-file').files.length);if(hasText)dirtyForms.add(selector);else{dirtyForms.delete(selector);delete pendingIds[selector]}if(selector==='#settings-form'){settingsDirty=true;$('#settings-draft-status').textContent='有未保存修改，自动同步不会覆盖你正在编辑的内容。'}persistDrafts()});
 const hint=el('p',draftStorageAvailable?'未发送的文字会暂存在当前标签页，退出登录后清除。':'此浏览器限制草稿存储，请保持页面打开，刷新前先复制文字。','draft-hint');const discard=button('放弃这份草稿',()=>{if(!confirm('放弃尚未保存的内容？云端记录不会改变。'))return;form.reset();clearDraft(selector);if(selector==='#settings-form'){settings(true);$('#settings-draft-status').textContent='已放弃本机草稿，恢复云端内容。'}},'text-button draft-discard');discard.dataset.draftForm=selector;discard.hidden=!dirtyForms.has(selector);form.append(hint,discard);
}
function persistDrafts(){all('[data-draft-form]').forEach(b=>b.hidden=!dirtyForms.has(b.dataset.draftForm));const forms={};for(const selector of dirtyForms){const ids=draftFields[selector];if(ids)forms[selector]=Object.fromEntries(ids.map(id=>[id,$('#'+id).value]))}try{if(!Object.keys(forms).length&&!Object.keys(pendingIds).length&&!cart.size&&!$('#order-note').value)sessionStorage.removeItem(draftKey);else sessionStorage.setItem(draftKey,JSON.stringify({forms,pending:pendingIds,cart:[...cart],orderNote:$('#order-note').value}))}catch{draftStorageAvailable=false;all('.draft-hint').forEach(n=>n.textContent='此浏览器限制草稿存储，请保持页面打开，刷新前先复制文字。')}}
function clearDraft(selector){if(!draftFields[selector])return;dirtyForms.delete(selector);delete pendingIds[selector];if(selector==='#settings-form'){settingsDirty=false;$('#settings-draft-status').textContent='已保存到云端'}persistDrafts()}
function clearAllDrafts(){settingsDirty=false;Object.keys(draftFields).forEach(selector=>$(selector).reset());$('#order-note').value='';$('#settings-draft-status').textContent='';dirtyForms.clear();Object.keys(pendingIds).forEach(k=>delete pendingIds[k]);cart.clear();try{sessionStorage.removeItem(draftKey)}catch{}}
function requestId(key,payload,numeric=false){const fingerprint=JSON.stringify(payload);if(pendingIds[key]?.fingerprint!==fingerprint)pendingIds[key]={fingerprint,id:numeric?Date.now()*1000+crypto.getRandomValues(new Uint32Array(1))[0]%1000:crypto.randomUUID()};persistDrafts();return pendingIds[key].id}
$('#order-note').addEventListener('input',persistDrafts);
function debounce(fn){let timer;return ()=>{clearTimeout(timer);timer=setTimeout(fn,140)}}
$('#memory-search').addEventListener('input',debounce(()=>{if(!data)return;if(memoryMode==='diary')diaries();else photos()}));$('#letter-search').addEventListener('input',debounce(()=>data&&letters()));$('#wish-search').addEventListener('input',debounce(()=>data&&wishes()));$('#menu-search').addEventListener('input',debounce(()=>data&&kitchen()));
$('#sync-retry').addEventListener('click',()=>reload().catch(()=>{}));window.addEventListener('offline',()=>syncBanner('当前离线，未发送内容仍保留在页面；联网后可以重新同步。'));window.addEventListener('online',()=>{if(isLoggedIn)reload({quiet:true}).catch(()=>{})});
window.addEventListener('beforeunload',event=>{if(!leaving&&(dirtyForms.size||cart.size)){event.preventDefault();event.returnValue=''}});
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
async function checkSession(){try{const session=await api('/v2/session');isLoggedIn=session.authenticated;if(isLoggedIn)await reload();else lock()}catch(e){$('#login-status').textContent=e.message;$('#login-retry').hidden=false}}
$('#login-retry').addEventListener('click',checkSession);checkSession();
})();
