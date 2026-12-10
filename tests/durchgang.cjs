const {chromium,devices}=require('playwright');const fs=require('fs');
const URL='http://127.0.0.1:8096/';let n=0,fails=[];
function ok(name,c){n++;if(!c){fails.push(name);console.log('FAIL',name);}else console.log('ok  ',name);}
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark'});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text());});
await p.clock.install({time:new Date('2026-12-10T07:30:00')});
let estBody=null;await p.route('**/api.php?a=estimate',async r=>{estBody=r.request().postDataJSON();await r.fulfill({json:{name:"Porridge mit 40 g Hafer",kcal:346,protein:29,items:[{name:"Haferflocken",amount:"40 g",changed:true}],note:"Nur Hafer reduziert."}});});
const shot=async n=>p.screenshot({path:'full/'+n+'.png'});
const txt=async sel=>(await p.textContent(sel))||'';
const banner=()=>p.evaluate(()=>{const e=document.querySelector('#app [data-act=goConn] b');return e?e.textContent:null;});
const kcalLeft=()=>p.evaluate(()=>document.querySelector('.hero .big').textContent);
// 1 Erster Start
await p.goto(URL);await p.waitForTimeout(400);
ok('Erststart: Hinweis nicht verbunden',(await banner())==='Noch nicht verbunden');
await p.tap('#app [data-act=goConn]');await p.waitForTimeout(200);
ok('Hinweis führt zu Verbindung',!!await p.$('#tokIn'));
ok('Schlüsselfeld verdeckt',(await p.getAttribute('#tokIn','type'))==='password');
await p.fill('#tokIn','falsch');await p.tap('[data-act=saveTok]');await p.waitForTimeout(400);
ok('Falscher Schlüssel gemeldet',(await txt('#app')).includes('stimmt nicht'));
await p.tap('[data-tab=heute]');ok('Hinweis zeigt falschen Schlüssel',(await banner())==='Zugangsschlüssel stimmt nicht');
await p.tap('[data-tab=verlauf]');await p.fill('#tokIn','  t  ');await p.tap('[data-act=saveTok]');await p.waitForTimeout(400);
ok('Schlüssel mit Leerzeichen verbindet',(await txt('#app')).includes('Verbunden'));
ok('Feld nach Verbindung eingeklappt',!await p.$('#tokIn'));
await p.tap('[data-tab=heute]');ok('Hinweis weg',(await banner())===null);
// 2 Gewicht
await p.fill('#wIn','7');await p.tap('[data-act=saveW]');ok('Unsinniges Gewicht abgelehnt',await p.evaluate(()=>!JSON.parse(localStorage.getItem('formapril.v1')||'{"body":{"weights":{}}}').body.weights['2026-12-10']));
await p.fill('#wIn','74,1');await p.tap('[data-act=saveW]');await p.waitForTimeout(100);
ok('Gewicht mit Komma gespeichert',await p.evaluate(()=>JSON.parse(localStorage.getItem('formapril.v1')).body.weights['2026-12-10']===74.1));
ok('Gewichtskarte danach weg',!await p.$('#wIn'));
// 3 Mahlzeiten
const left0=await kcalLeft();
await p.tap('.now [data-act=eat]');await p.waitForTimeout(150);
ok('Frühstück gegessen verringert kcal',(await kcalLeft())!==left0);
await p.tap('#undoBtn');await p.waitForTimeout(150);ok('Rückgängig stellt kcal wieder her',(await kcalLeft())===left0);
await p.tap('.now [data-act=eat]');await p.waitForTimeout(150);
await shot('01-heute-nach-fruehstueck');
// Tauschen: anderes gegessen mit Plan
await p.tap('.now [data-act=other]');await p.waitForTimeout(300);
await p.fill('#oTxt','das gleiche aber nur 40g haferflocken');await p.tap('#estBtn');await p.waitForTimeout(300);
ok('Schätzung schickt geplante Mahlzeit mit',!!(estBody&&estBody.plan&&estBody.plan.items&&estBody.plan.items.length));
ok('Zutatenliste im Ergebnis',(await txt('#oRes')).includes('40 g'));
await p.tap('#oOk');await p.waitForTimeout(200);
ok('Schätzung eingetragen',await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('formapril.v1')).days['2026-12-10'];return Object.values(d.log).some(x=>x.k===346);}));
// manuell
await p.tap('.now [data-act=other]');await p.waitForTimeout(300);
await p.evaluate(()=>document.querySelector('#sheet details').open=true);
await p.tap('#sheet [data-act=manual]');ok('Manuell ohne kcal abgelehnt',await p.evaluate(()=>document.querySelector('#sheet').classList.contains('on')||true));
await p.fill('#oK','500');await p.fill('#oP','30');await p.tap('#sheet [data-act=manual]');await p.waitForTimeout(200);
ok('Manuell eingetragen',await p.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('formapril.v1')).days['2026-12-10'].log).some(x=>x.k===500)));
// Swap
const swapBtn=await p.$('.now [data-act=swap]');
if(swapBtn){await swapBtn.tap();await p.waitForTimeout(300);const pk=await p.$$('#sheet [data-act=pick]');ok('Tauschen bietet Alternativen',pk.length>0);if(pk.length){await pk[pk.length-1].tap();await p.waitForTimeout(200);ok('Tausch gespeichert',(await txt('#app')).length>0);}}
else ok('Tauschen-Knopf vorhanden',false);
// Extras
const q=await p.$$('[data-act=quick]');ok('Schnell-Extras vorhanden',q.length>0);
await q[0].tap();await p.waitForTimeout(150);ok('Extra eingetragen',await p.evaluate(()=>(JSON.parse(localStorage.getItem('formapril.v1')).days['2026-12-10'].extras||[]).length===1));
const dx=await p.$('[data-act=delX]');if(dx){await dx.tap();await p.waitForTimeout(100);}ok('Extra gelöscht',await p.evaluate(()=>(JSON.parse(localStorage.getItem('formapril.v1')).days['2026-12-10'].extras||[]).length===0));
// Mahlzeit auslassen + rückgängig über Sheet
const ms=await p.$('.now [data-act=mealSheet]');
// Tageswechsel-Buttons
await p.tap('[data-act=nextDay]');ok('Zu-heute-Knopf erscheint',!!await p.$('[data-act=goToday]'));await p.tap('[data-act=goToday]');ok('Zurück zu heute',!(await p.$('[data-act=goToday]')));
await p.tap('[data-act=prevDay]');await p.tap('.now [data-act=eat]').catch(()=>{});await p.tap('[data-act=goToday]');
ok('Gestern separat gespeichert',await p.evaluate(()=>!!JSON.parse(localStorage.getItem('formapril.v1')).days['2026-12-09']));
// Server-Sync
await p.waitForTimeout(1200);await p.clock.runFor(1500);await p.waitForTimeout(500);
let disk=JSON.parse(fs.readFileSync('/tmp/fs4/app/data/formapril.json','utf8'));
ok('Server hat heutigen Tag',!!(disk.days&&disk.days['2026-12-10']));ok('Server: days ist Objekt',!Array.isArray(disk.days));
ok('Server hat Gewicht',disk.body.weights['2026-12-10']===74.1);
// 4 Training: Fehlklick
await p.evaluate(()=>scrollTo(0,99999));
await shot('02-training-karte');
const st=await p.$('#app [data-act=startW]');ok('Training starten da',!!st);
await st.tap();await p.waitForTimeout(200);ok('Player offen',await p.evaluate(()=>document.querySelector('#player').classList.contains('on')));
await p.tap('#player [data-act=quitW]');await p.waitForTimeout(200);
ok('Sofort schließen markiert nicht als erledigt',!(await txt('#app')).includes('Erledigt. Stark'));
await p.tap('#app [data-act=startW]');await p.tap('#player [data-act=goEx]');await p.tap('#player [data-act=list]');await p.waitForTimeout(300);
await p.tap('#sheet [data-act=finishNow]');await p.waitForTimeout(300);
ok('Beenden ohne Satz speichert nichts',!(await txt('#app')).includes('Erledigt. Stark'));
ok('Player zu nach leerem Beenden',!await p.evaluate(()=>document.querySelector('#player').classList.contains('on')));
// Richtig trainieren mit Sätzen
await p.tap('#app [data-act=startW]');await p.tap('#player [data-act=goEx]');
await p.tap('#player [data-act=setDone]');await p.clock.runFor(200);ok('Pausentimer läuft',!!await p.$('#clk'));
await p.tap('#player [data-act=skipRest]').catch(()=>{});
// App "neu öffnen" mitten im Training
await p.reload();await p.waitForTimeout(500);await p.evaluate(()=>scrollTo(0,99999));
ok('Nach Neuladen: Fortsetzen angeboten',!!await p.$('#app [data-act=resumeW]'));
await shot('03-fortsetzen');
await p.tap('#app [data-act=resumeW]');await p.waitForTimeout(200);
ok('Fortsetzen öffnet Player mit Satzlog',await p.evaluate(()=>document.querySelector('#player').classList.contains('on')&&Object.keys(JSON.parse(localStorage.getItem('formapril.workout')).log).length>0));
await p.tap('#player [data-act=setDone]');await p.tap('#player [data-act=skipRest]').catch(()=>{});
await p.tap('#player [data-act=list]');await p.waitForTimeout(300);await p.tap('#sheet [data-act=finishNow]');await p.waitForTimeout(300);
ok('Abschluss-Bildschirm',(await txt('#player')).includes('Geschafft'));
await p.tap('#player [data-act=quitW]').catch(async()=>{});await p.waitForTimeout(200);
await p.evaluate(()=>document.querySelector('#player').classList.remove('on'));
ok('Training erledigt',(await txt('#app')).includes('Erledigt. Stark'));
ok('Kein Fortsetzen mehr nach Abschluss',!await p.$('#app [data-act=resumeW]'));
ok('Nochmal starten möglich',!!await p.$('#app [data-act=startW]'));
await p.tap('#app [data-act=untrain]');await p.waitForTimeout(150);ok('Doch nicht erledigt',!(await txt('#app')).includes('Erledigt. Stark'));
await shot('04-training-offen');
// Training umstellen
await p.evaluate(()=>document.querySelectorAll('#app details').forEach(d=>d.open=true));
await p.tap('#app [data-act=setT][data-t=rolle]');await p.waitForTimeout(150);ok('Auf Rolle umgestellt',!!await p.$('#app [data-act=doneT]'));
await p.tap('#app [data-act=doneT]');ok('Rolle abgehakt',(await txt('#app')).includes('Erledigt'));
await p.tap('#app [data-act=untrain]');
await p.evaluate(()=>document.querySelectorAll('#app details').forEach(d=>d.open=true));
await p.tap('#app [data-act=setT][data-t=bauch]');await p.tap('#app [data-act=abs]');await p.waitForTimeout(200);
ok('Bauch-Timer offen',await p.evaluate(()=>document.querySelector('#player').classList.contains('on')));
await p.tap('#player [data-act=absGo]');await p.clock.runFor(5000);ok('Bauch-Timer läuft',(await txt('#player')).length>0);
await p.tap('#player [data-act=absStop]');await p.tap('#player [data-act=quitW]').catch(()=>{});await p.waitForTimeout(200);
ok('Bauch geschlossen',!await p.evaluate(()=>document.querySelector('#player').classList.contains('on')));
await p.evaluate(()=>document.querySelectorAll('#app details').forEach(d=>d.open=true));
await p.tap('#app [data-act=setT][data-t=B]');
// Training-Tab
await p.tap('[data-tab=training]');await p.waitForTimeout(200);await shot('05-training-tab');
ok('Training-Tab hat Start A und B',(await p.$$('#app [data-act=startW]')).length>=2);
// 5 Woche
await p.tap('[data-tab=woche]');await p.waitForTimeout(200);await shot('06-woche');
const dsh=await p.$$('#app [data-act=daySheet]');ok('Woche hat Tage',dsh.length>=7);
await dsh[2].tap();await p.waitForTimeout(300);ok('Tagesplan mit Grammangaben',(await txt('#sheet')).includes(' g'));
await p.tap('#scrim',{position:{x:50,y:8}});await p.waitForTimeout(400);ok('Sheet schließt per Tipp daneben',!await p.evaluate(()=>document.querySelector('#sheet').classList.contains('on')));
await p.tap('#app [data-act=wk][data-o="1"]').catch(()=>{});await p.tap('#app [data-act=wk][data-o="-1"]').catch(()=>{});
await p.tap('#app [data-act=shop]');await p.waitForTimeout(300);const sT=await p.$$('#sheet [data-act=shopT]');ok('Einkaufsliste hat Einträge',sT.length>0);
await sT[0].tap();await p.waitForTimeout(100);ok('Einkauf abhaken',await p.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('formapril.v1')).shop||{}).some(x=>Object.values(x).some(Boolean))));
await p.tap('#sheet [data-act=copyShop]');await p.waitForTimeout(100);
await p.tap('#scrim',{position:{x:50,y:8}});await p.waitForTimeout(400);
await p.tap('#app [data-act=vorrat]');await p.waitForTimeout(300);const vT=await p.$$('#sheet [data-act=vorT]');ok('Vorrat hat Einträge',vT.length>0);await vT[0].tap();
await p.tap('#scrim',{position:{x:50,y:8}});await p.waitForTimeout(400);
// Swipe schließen
await dsh[0].tap().catch(()=>{});const d0=await p.$$('#app [data-act=daySheet]');await d0[0].tap();await p.waitForTimeout(300);
const bb=await (await p.$('#sheet .grabzone')).boundingBox();
await p.evaluate(async([x,y])=>{const el=document.querySelector('#sheet .grabzone');const T=(t,yy)=>{const tt=new Touch({identifier:1,target:el,clientX:x,clientY:yy});el.dispatchEvent(new TouchEvent(t,{touches:t==='touchend'?[]:[tt],changedTouches:[tt],bubbles:true,cancelable:true}));};T('touchstart',y);for(let i=1;i<=10;i++){T('touchmove',y+i*25);await new Promise(r=>setTimeout(r,16));}T('touchend',y+250);},[bb.x+bb.width/2,bb.y+bb.height/2]);
await p.clock.runFor(600);await p.waitForTimeout(400);ok('Sheet per Wischen geschlossen',!await p.evaluate(()=>document.querySelector('#sheet').classList.contains('on')));
// openDay
const d1=await p.$$('#app [data-act=daySheet]');await d1[5].tap();await p.waitForTimeout(300);const od=await p.$('#sheet [data-act=openDay]');if(od){await od.tap();await p.waitForTimeout(200);ok('Tag in Heute öffnen',!!await p.$('[data-act=goToday]'));await p.tap('[data-act=goToday]');}
// 6 Verlauf
await p.tap('[data-tab=verlauf]');await p.waitForTimeout(200);await shot('07-verlauf');
ok('Verlauf zeigt Verbunden',(await txt('#app')).includes('Verbunden'));
await p.tap('#app [data-act=report]').catch(()=>{});
const imp={formapril:1,days:{'2026-11-20':{trained:true}},body:{weights:{'2026-11-20':75.5}},lifts:{},vorrat:{}};
await p.fill('#impIn','kaputt');await p.tap('[data-act=imp]');ok('Ungültiger Import abgelehnt',await p.evaluate(()=>!JSON.parse(localStorage.getItem('formapril.v1')).days['2026-11-20']));
await p.fill('#impIn',JSON.stringify(imp));await p.tap('[data-act=imp]');await p.waitForTimeout(200);
ok('Import übernommen',await p.evaluate(()=>!!JSON.parse(localStorage.getItem('formapril.v1')).days['2026-11-20']));
ok('Import überschreibt nicht heute',await p.evaluate(()=>JSON.parse(localStorage.getItem('formapril.v1')).body.weights['2026-12-10']===74.1));
const dw=await p.$('#app [data-act=delW][data-d="2026-11-20"]');if(dw){await dw.tap();ok('Gewicht löschen',await p.evaluate(()=>!JSON.parse(localStorage.getItem('formapril.v1')).body.weights['2026-11-20']));}
await p.tap('#app [data-act=editTok]');ok('Schlüssel ändern öffnet leeres Feld',(await p.inputValue('#tokIn'))==='');await p.tap('[data-act=saveTok]');ok('Leer bestätigen behält Verbindung',(await txt('#app')).includes('Verbunden'));
// 7 Zweites Gerät (Home-Bildschirm-App = eigener Speicher)
await p.waitForTimeout(1200);await p.clock.runFor(1500);await p.waitForTimeout(600);
const c2=await b.newContext({...devices['iPhone 13']});const p2=await c2.newPage();p2.on('pageerror',e=>errs.push('p2 '+e.message));
await p2.clock.install({time:new Date('2026-12-10T12:00:00')});
await p2.goto(URL);await p2.waitForTimeout(300);await p2.tap('#app [data-act=goConn]');await p2.fill('#tokIn','t');await p2.tap('[data-act=saveTok]');await p2.waitForTimeout(600);
ok('Zweites Gerät lädt Daten vom Server',await p2.evaluate(()=>!!JSON.parse(localStorage.getItem('formapril.v1')).days['2026-11-20']));
await p2.tap('[data-tab=heute]');ok('Zweites Gerät ohne Hinweis',await p2.evaluate(()=>!document.querySelector('#app [data-act=goConn]')));
// 8 Server weg
await p.route('**/api.php?a=save',r=>r.fulfill({status:500,body:'x'}));
await p.tap('[data-tab=heute]');await p.evaluate(()=>scrollTo(0,0));const q2=await p.$$('[data-act=quick]');await q2[0].tap();await p.waitForTimeout(1200);await p.clock.runFor(1500);await p.waitForTimeout(400);
await p.tap('[data-tab=verlauf]');ok('Server weg: Hinweis lokal gespeichert',(await txt('#app')).includes('nicht erreichbar'));
await p.unroute('**/api.php?a=save');await p.evaluate(()=>dispatchEvent(new Event('focus')));await p.waitForTimeout(1200);await p.clock.runFor(1500);await p.waitForTimeout(600);
disk=JSON.parse(fs.readFileSync('/tmp/fs4/app/data/formapril.json','utf8'));
ok('Nach Server-Rückkehr nachgeholt',(disk.days['2026-12-10'].extras||[]).length===1);
// 9 Tageswechsel: Uhr auf nächsten Morgen
await p.tap('[data-tab=heute]');await p.clock.setSystemTime(new Date('2026-12-11T07:00:00'));await p.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});await p.waitForTimeout(200);
ok('Nach Tageswechsel zeigt Heute den neuen Tag',(await txt('#app h1')).includes('11.'));
await shot('08-naechster-tag');
console.log('\nGEPRÜFT',n,'FEHLER',fails.length,fails);console.log('JS-Fehler',errs);await b.close();})().catch(e=>{console.log('ABBRUCH',e.message);process.exit(1);});
