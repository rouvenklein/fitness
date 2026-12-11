const {chromium,devices}=require('playwright');const fs=require('fs');
const URL='http://127.0.0.1:8096/';let n=0,fails=[];
function ok(name,c){n++;if(!c){fails.push(name);console.log('FAIL',name);}else console.log('ok  ',name);}
const disk=()=>JSON.parse(fs.readFileSync('/tmp/fs4/app/data/formapril.json','utf8'));
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const errs=[];
async function dev(name,time,opts={}){if(typeof time==='number')time=new Date(time);const c=await b.newContext({...devices[opts.dev||'iPhone 13'],colorScheme:opts.scheme||'light'});const p=await c.newPage();p.on('pageerror',e=>errs.push(name+': '+e.message));
 await p.clock.install({time:new Date(time)});await p.addInitScript(()=>localStorage.setItem('formapril.token','t'));await p.goto(URL);await p.waitForTimeout(500);return p;}
const tick=async p=>{await p.clock.runFor(1200);await p.waitForTimeout(600);await p.clock.runFor(1200);await p.waitForTimeout(400);};
const T=async(p,s)=>(await p.textContent(s))||'';
const L=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('formapril.v1')));
const openDetails=p=>p.evaluate(()=>document.querySelectorAll('#app details').forEach(d=>d.open=true));
// Tag 1: Fr 11.12. (Ruhetag) auf Safari
const A=await dev('Safari','2026-12-11T07:15:00');
ok('Fr: Ruhetag 1.900',(await T(A,'.hero')).includes('Ruhetag')&&(await T(A,'.hero')).includes('1.900'));
ok('Fr: Hafer 40 g',(await T(A,'.now')).includes('40 g'));
await openDetails(A);await A.tap('#app [data-act=setT][data-t=A]');await A.waitForTimeout(150);
ok('Ruhetag→Kraft A: 2.150 kcal',(await T(A,'.hero')).includes('2.150'));
ok('Ruhetag→Kraft A: Hafer 60 g',(await T(A,'.now')).includes('60 g'));
await openDetails(A);await A.tap('#app [data-act=setT][data-t=pause]');await A.waitForTimeout(150);ok('zurück auf Ruhetag',(await T(A,'.hero')).includes('1.900'));
// Buttermilch-Regel
const snackTxt=()=>A.evaluate(()=>document.querySelector('#app').textContent.match(/Skyr[^|]{0,200}/)?.[0]||'');
const s0=await A.evaluate(()=>document.querySelector('#app').innerHTML.length);
let qs=await A.$$('[data-act=quick]');await qs[0].tap();await A.waitForTimeout(100);
ok('1 Buttermilch: Hinweis frei',(await T(A,'#app')).includes('Eine Buttermilch ist frei'));
qs=await A.$$('[data-act=quick]');await qs[0].tap();await A.waitForTimeout(150);await A.clock.runFor(5000);
ok('2 Buttermilch: Skyr halbiert erwähnt',/halb|Hälfte|halbiert/i.test(await T(A,'#app')));
// Foto-Schätzung
let est=null;await A.route('**/api.php?a=estimate',async r=>{est=r.request().postDataJSON();await r.fulfill({json:{name:'Bowl',kcal:600,protein:40,items:[],note:'Foto'}});});
await A.tap('.now [data-act=other]');await A.waitForTimeout(300);await A.setInputFiles('#oImg',__dirname+'/food.png');await A.waitForTimeout(100);
ok('Foto-Name angezeigt',(await T(A,'#oImgN')).includes('food.png'));
await A.tap('#estBtn');await A.waitForTimeout(500);ok('Foto als JPEG gesendet',!!(est&&est.image&&est.image.startsWith('data:image/jpeg')));
ok('Nur Foto ohne Text erlaubt',!!est&&est.text==='');
await A.unroute('**/api.php?a=estimate');
await A.route('**/api.php?a=estimate',r=>r.fulfill({status:502,json:{error:'Claude-Schlüssel auf dem Server: overloaded'}}));
await A.tap('#estBtn');await A.waitForTimeout(400);ok('KI-Fehler verständlich',(await T(A,'#oRes')).includes('Claude-Schlüssel'));
ok('Knopf wieder aktiv nach Fehler',await A.evaluate(()=>!document.querySelector('#estBtn').disabled));
await A.unroute('**/api.php?a=estimate');
await A.evaluate(()=>document.querySelector('#scrim').click());await A.waitForTimeout(400);
// Tausch für Samstag über Woche
await A.tap('[data-tab=woche]');await A.waitForTimeout(200);
const ds=await A.$$('#app [data-act=daySheet]');await ds[5].tap();await A.waitForTimeout(300);
const sw=await A.$('#sheet [data-act=swapD]');ok('Tausch im Wochenplan möglich',!!sw);
if(sw){await sw.tap();await A.waitForTimeout(300);const pk=await A.$$('#sheet [data-act=pick]');await pk[pk.length-1].tap();await A.waitForTimeout(300);
 ok('Sa-Plan getauscht gespeichert',await A.evaluate(()=>!!(JSON.parse(localStorage.getItem('formapril.v1')).days['2026-12-12']||{}).plan));}
await tick(A);
ok('Server hat Fr und Sa',!!disk().days['2026-12-11']&&!!disk().days['2026-12-12']);
// Zweites Gerät (Home-Bildschirm-App)
const aNow=await A.evaluate(()=>Date.now());const B=await dev('Home',aNow+1000);
ok('Home-App sieht Buttermilch',(await L(B)).days['2026-12-11'].extras.length===2);
// Beide gleichzeitig am selben Tag
await A.tap('[data-tab=heute]');await A.tap('.now [data-act=eat]');await A.waitForTimeout(100);await A.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});await A.waitForTimeout(500);await A.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});});
await B.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));});await tick(B);await B.evaluate(()=>scrollTo(0,0));const qb=await B.$$('[data-act=quick]');await qb[1].tap();
await tick(A);await tick(B);await tick(A);
let dd=disk().days['2026-12-11'];
ok('Gerätewechsel: Frühstück von A erhalten',!!(dd.log||{}).breakfast);ok('Gleichzeitig: Extra von B erhalten',(dd.extras||[]).some(e=>e.name==='Banane'));
console.log('   Hinweis: gleicher Tag auf zwei Geräten, jüngerer gewinnt. Frühstück von A noch da:',!!(dd.log||{}).breakfast);
// Verschiedene Tage gleichzeitig
await B.tap('[data-act=prevDay]');await B.waitForTimeout(100);const eb=await B.$('.now [data-act=eat]');if(eb)await eb.tap();await B.tap('[data-act=goToday]');
await openDetails(A);await A.tap('#app [data-act=setT][data-t=bauch]');
await tick(B);await tick(A);await tick(B);
dd=disk();ok('Verschiedene Tage: Do von B erhalten',!!dd.days['2026-12-10']&&!!dd.days['2026-12-10'].log);
ok('Verschiedene Tage: Fr-Training von A erhalten',dd.days['2026-12-11'].training==='bauch');
await B.evaluate(()=>dispatchEvent(new Event('focus')));await tick(B);
ok('B übernimmt A-Änderung beim Zurückkehren',(await L(B)).days['2026-12-11'].training==='bauch');
// Über Nacht offen
await A.clock.runFor(1000*60*60*24);await A.waitForTimeout(300);
ok('Über Nacht offen: zeigt Samstag',(await T(A,'#app h1')).includes('12.'));
ok('Samstag: Frühstück offen',!!await A.$('.now [data-act=eat]'));
// Phasen
const X=await dev('Weihnachten','2026-12-24T09:00:00');
ok('24.12.: Weihnachtspause',(await T(X,'.hero')).includes('Weihnachtspause'));
ok('24.12.: 2.250 oder 2.500',/2\.250|2\.500/.test(await T(X,'.hero')));
const J=await dev('Januar','2027-01-06T09:00:00');ok('6.1.: Aufbau',(await T(J,'.hero')).includes('Aufbau'));
ok('6.1. Mi: Rolle',(await T(J,'#app')).includes('Rolle'));
const J2=await dev('Jan-Sa','2027-01-09T09:00:00');ok('9.1. Sa: Rolle',(await T(J2,'#app')).includes('Rolle'));
// Training Details
await A.tap('[data-tab=training]');await A.waitForTimeout(200);await A.tap('#app [data-act=startW][data-w=A]');await A.waitForTimeout(150);
await A.tap('#player [data-act=wu] >> nth=0');ok('Aufwärm-Haken',(await T(A,'#player')).includes('✓'));
await A.tap('#player [data-act=goEx]');const w0=await A.inputValue('#sw').catch(()=>'');await A.tap('#player [data-act=adj][data-f=w] >> nth=-1');const w1=await A.inputValue('#sw').catch(()=>'');
ok('Gewicht + funktioniert',w0!==w1);await A.tap('#player [data-act=setDone]');await A.tap('#player [data-act=skipRest]');await A.fill('#sw','22,5');await A.tap('#player [data-act=setDone]');
ok('Komma-Gewicht im Training gespeichert',Object.values((await L(A)).lifts).some(l=>l.w===22.5));
await A.tap('#player [data-act=skipRest]').catch(()=>{});await A.tap('#player [data-act=back]');
await A.tap('#player [data-act=list]');await A.waitForTimeout(300);await A.tap('#sheet [data-act=jump][data-i="2"]');await A.waitForTimeout(200);
ok('Zu Übung 3 gesprungen',await A.evaluate(()=>JSON.parse(localStorage.getItem('formapril.workout')).ex===2));
await A.tap('#player [data-act=hideW]');await A.waitForTimeout(200);ok('Pausieren schließt Player',!await A.evaluate(()=>document.querySelector('#player').classList.contains('on')));
ok('Pausiert: Fortsetzen auf Heute',!!await A.$('#app [data-act=resumeW]'));await A.tap('#app [data-act=resumeW]');ok('Fortsetzen bei Übung 3',await A.evaluate(()=>JSON.parse(localStorage.getItem('formapril.workout')).ex===2));console.log('   log',await A.evaluate(()=>localStorage.getItem('formapril.workout')));
await A.tap('#player [data-act=list]');await A.waitForTimeout(300);await A.tap('#sheet [data-act=finishNow]');await A.waitForTimeout(300);await A.screenshot({path:'/tmp/dbg.png'});console.log('   player',(await T(A,'#player')).slice(0,60),await A.evaluate(()=>document.querySelectorAll('#player [data-act=quitW]').length),await A.evaluate(()=>document.querySelector('#player .in').innerHTML.includes('quitW')));await A.tap('#player [data-act=quitW]',{timeout:3000});await A.waitForTimeout(200);
ok('Schließen mit Satz speichert Training',(await L(A)).days['2026-12-12'].trained===true);
await A.tap('[data-tab=training]');await A.tap('#app [data-act=startW][data-w=A]');await A.tap('#player [data-act=goEx]');
const sugg=await A.inputValue('#sw').catch(()=>'');ok('Letztes Gewicht wird vorgeschlagen',sugg.replace(',','.').startsWith('22.5'));
await A.tap('#player [data-act=hideW]');
// iPhone SE dunkel
const S=await dev('SE','2026-12-12T13:00:00',{dev:'iPhone SE',scheme:'dark'});
const over=async()=>S.evaluate(()=>[...document.querySelectorAll('#app *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+1;}).map(e=>e.tagName+'.'+e.className).slice(0,5));
let o=await over();ok('iPhone SE heute passt',o.length===0);if(o.length)console.log(o);
await S.screenshot({path:'/tmp/se-heute.png',fullPage:true});
for(const t of['woche','training','verlauf']){await S.tap('[data-tab='+t+']');await S.waitForTimeout(150);o=await over();ok('iPhone SE '+t+' passt',o.length===0);if(o.length)console.log(o);}
await S.tap('[data-tab=training]');await S.tap('#app [data-act=startW] >> nth=0');await S.tap('#player [data-act=goEx]');await S.screenshot({path:'/tmp/se-player.png'});
console.log('\nGEPRÜFT',n,'FEHLER',fails.length,fails);console.log('JS-Fehler',errs);await b.close();})().catch(e=>{console.log('ABBRUCH',e.message.slice(0,400));process.exit(1);});
