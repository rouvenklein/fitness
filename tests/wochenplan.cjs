// Wochenplan einlesen: Foto/Text → Vorschau → Tage wählen → übernehmen, Rückgängig, Neuöffnen, zweites Gerät, Fehler, Artifact-Modus.
// Erwartet den lokalen Server wie in README (127.0.0.1:8096, Zugangsschlüssel t).
const {chromium,devices}=require('playwright');const fs=require('fs');const path=require('path');
const URL='http://127.0.0.1:8096/';let n=0,fails=[];
function ok(name,c){n++;if(!c){fails.push(name);console.log('FAIL',name);}else console.log('ok  ',name);}
const M=(name,kr,pr,kt,pt,items,extra={})=>({name,from:extra.from||name,family:true,mins:25,rest:{kcal:kr,protein:pr},train:{kcal:kt,protein:pt},items,steps:["Alles vorbereiten.","Garen."],plate:extra.plate||null,tip:extra.tip||""});
const PLAN={note:"Mittwoch „Reste“ habe ich offen gelassen.",days:[
 {date:"2026-12-14",lunch:null,dinner:M("Lachs mit Kartoffeln und Brokkoli",690,48,770,50,[{name:"Lachsfilet",rest:150,train:null,unit:"g",group:"F"},{name:"Kartoffeln",rest:250,train:350,unit:"g",group:"K"},{name:"Brokkoli",rest:200,train:null,unit:"g",group:"O"}],{plate:{rest:"etwa 4 Kartoffeln",train:"etwa 5 Kartoffeln"}})},
 {date:"2026-12-15",lunch:M("Garnelen-Zucchini-Pfanne",620,45,620,45,[{name:"Garnelen TK",rest:200,train:null,unit:"g",group:"F"},{name:"Zucchini",rest:200,train:null,unit:"g",group:"O"},{name:"Express-Reis",rest:1,train:null,unit:"Beutel",group:"V",added:false}]),dinner:M("Gemüse-Lasagne mit Skyr-Dip",680,40,760,43,[{name:"Gemüse-Lasagne",rest:350,train:420,unit:"g",group:"K"},{name:"Skyr",rest:150,train:null,unit:"g",group:"M",added:true}])},
 {date:"2026-12-16",lunch:null,dinner:null},
 {date:"2026-12-17",lunch:null,dinner:M("Chili sin Carne",690,42,770,44,[{name:"Kidneybohnen",rest:150,train:null,unit:"g",group:"V"},{name:"Reis, trocken",rest:60,train:85,unit:"g",group:"K"},{name:"Tofu",rest:100,train:null,unit:"g",group:"F",added:true}])},
 {date:"2099-01-01",lunch:null,dinner:M("Gehört nicht hierher",500,30,500,30,[{name:"x",rest:1,unit:"g",group:"V"}])},
 {date:"2026-12-19",lunch:null,dinner:{name:"Kaputt ohne Zutaten",rest:{kcal:600}}}]};
(async()=>{const b=await chromium.launch({executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined});
fs.mkdirSync('full',{recursive:true});
const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark'});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push('console: '+m.text());});
await p.clock.install({time:new Date('2026-12-13T10:00:00')}); // Sonntag
await p.addInitScript(()=>{if(!sessionStorage.getItem('ohneTok'))localStorage.setItem('formapril.token','t');});
let body=null,calls=0,delay=0,mode='ok';
await p.route('**/api.php?a=plan',async r=>{calls++;body=r.request().postDataJSON();if(delay)await new Promise(x=>setTimeout(x,delay));
  if(mode==='err')await r.fulfill({status:502,json:{error:'Claude-Schlüssel auf dem Server: overloaded'}});
  else await r.fulfill({json:{text:'```json\n'+JSON.stringify(PLAN)+'\n```'}});});
const shot=async n=>p.screenshot({path:'full/wp-'+n+'.png'});
const txt=async sel=>(await p.textContent(sel))||'';
const store=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('formapril.v1')));
const sheetOn=()=>p.evaluate(()=>document.querySelector('#sheet').classList.contains('on'));
const tick=async(ms=1500)=>{await p.clock.runFor(ms);await p.waitForTimeout(300);};
await p.goto(URL);await p.waitForTimeout(500);
// 1 Einstieg
ok('Sonntag: Karte „Plan für nächste Woche“ auf Heute',(await txt('#app')).includes('Plan für nächste Woche'));
await p.tap('#app [data-act=wpOpen]');await p.waitForTimeout(300);
ok('Blatt Wochenplan offen',(await sheetOn())&&(await txt('#sheet')).includes('Wochenplan einlesen'));
ok('Standard: nächste Woche, alle 7 Tage',(await p.$$('#sheet .daychips .chip.on')).length===7&&(await txt('#sheet')).includes('14.12. bis 20.12.'));
await shot('01-eingabe');
await p.tap('#wpGo');await p.waitForTimeout(200);
ok('Ohne Foto/Text: Hinweis, keine Anfrage',calls===0&&(await txt('#toast')).includes('Foto oder Text'));
// 2 Foto hinzufügen, entfernen, wieder hinzufügen
const img=path.join(__dirname,'zettel.jpg');
await p.setInputFiles('#wpImg',img);await p.waitForTimeout(300);
ok('Foto-Vorschau erscheint',(await p.$$('#sheet .thumb img')).length===1);
await p.tap('#sheet [data-act=wpDelImg]');await p.waitForTimeout(200);ok('Foto entfernt',(await p.$$('#sheet .thumb img')).length===0);
await p.setInputFiles('#wpImg',img);await p.waitForTimeout(300);
await p.fill('#wpTxt','Mo Lachs, Di Lasagne');
// Woche umschalten: Text bleibt, Tage passen
await p.tap('#sheet [data-act=wpWeek][data-w="0"]');await p.waitForTimeout(200);
ok('Diese Woche: nur noch heute wählbar',(await p.$$('#sheet .daychips .chip.on')).length===1&&(await p.$$('#sheet .daychips .chip:disabled')).length===6);
ok('Text bleibt beim Umschalten',(await p.inputValue('#wpTxt'))==='Mo Lachs, Di Lasagne');
ok('Foto bleibt beim Umschalten',(await p.$$('#sheet .thumb img')).length===1);
await p.tap('#sheet [data-act=wpWeek][data-w="1"]');await p.waitForTimeout(200);
await p.tap('#sheet [data-act=wpDay][data-date="2026-12-18"]');await p.waitForTimeout(200);
ok('Freitag abgewählt: 6 von 7',(await p.$$('#sheet .daychips .chip.on')).length===6&&(await txt('#sheet')).includes('6 von 7'));
await shot('02-eingabe-gefuellt');
// 3 Anfrage, Blatt währenddessen schließen
delay=1500;await p.tap('#wpGo');await p.waitForTimeout(150);
ok('Läuft-Anzeige',(await txt('#wpGo')).includes('rechnet'));
ok('Doppeltipp schickt nur eine Anfrage',(await p.$eval('#wpGo',e=>e.disabled)));
await p.tap('#scrim',{position:{x:50,y:8}});await p.waitForTimeout(300);
ok('Blatt geschlossen während es rechnet',!(await sheetOn()));
await p.waitForTimeout(1700);
ok('Genau eine Anfrage',calls===1);
ok('Anfrage: 1 Foto als JPEG',body&&body.images&&body.images.length===1&&body.images[0].startsWith('data:image/jpeg;base64,'));
ok('Anfrage: Text und nur gewählte Tage',body.prompt.includes('Mo Lachs, Di Lasagne')&&body.prompt.includes('2026-12-14')&&body.prompt.includes('2026-12-20')&&!body.prompt.includes('2026-12-18'));
ok('Anfrage: Kalorienrahmen pro Tag',/Mittag ca\. 620 kcal\. Abend ca\. 680 kcal am Ruhetag, ca\. 760 kcal/.test(body.prompt));
ok('Anfrage: Weihnachtspause am 20.12. mit mehr Rahmen',/2026-12-20 \(Sonntag\): Mittag ca\. 620 kcal\. Abend ca\. 1030/.test(body.prompt));
ok('Meldung „fertig“ mit Ansehen',(await txt('#toast')).includes('fertig')&&(await txt('#undoBtn'))==='Ansehen');
await p.tap('#undoBtn');await p.waitForTimeout(300);
// 4 Vorschau
const st=await txt('#sheet');
ok('Vorschau zeigt erkannte Tage',st.includes('Dein neuer Plan')&&st.includes('Lachs mit Kartoffeln')&&st.includes('Chili sin Carne'));
ok('Ungültige und fremde Tage aussortiert',!st.includes('Gehört nicht')&&!st.includes('Kaputt'));
ok('Leerer Mittwoch nicht als Tag gezählt',(await p.$$('#sheet .wpday')).length===3);
ok('Hinweis von Claude angezeigt',st.includes('Mittwoch'));
ok('Montag Trainingstag: Trainingsmenge (350 g Kartoffeln)',await p.evaluate(()=>{const c=[...document.querySelectorAll('#sheet .wpday')][0];return c.textContent.includes('Trainingstag')&&c.textContent.includes('350 g')&&c.textContent.includes('770 kcal');}));
ok('Ergänzte Zutat markiert',st.includes('ergänzt'));
ok('Mittag ohne Eintrag bleibt beim Standard',st.includes('Mittag: bleibt'));
await shot('03-vorschau');
await p.tap('#sheet [data-act=wpKeepT][data-date="2026-12-17"]');await p.waitForTimeout(200);
ok('Donnerstag abgewählt: 2 Tage übernehmen',(await txt('#sheet [data-act=wpApply]')).includes('2 Tage'));
// 5 Neuöffnen mit offener Vorschau
await p.reload();await p.waitForTimeout(600);await p.tap('[data-tab=woche]');await p.waitForTimeout(200);
ok('Woche: Karte zeigt „Fertig“',(await txt('#app .wpentry')).includes('Fertig'));
await p.tap('#app [data-act=wpOpen]');await p.waitForTimeout(300);
ok('Nach Neuöffnen ist die Vorschau samt Auswahl noch da',(await txt('#sheet [data-act=wpApply]')).includes('2 Tage'));
// 6 Übernehmen
await p.tap('#sheet [data-act=wpApply]');await p.waitForTimeout(300);
let S=await store();
ok('Montag-Abend gespeichert',S.days['2026-12-14']&&S.days['2026-12-14'].custom.dinner.name.startsWith('Lachs'));
ok('Dienstag Mittag und Abend gespeichert',S.days['2026-12-15'].custom.lunch&&S.days['2026-12-15'].custom.dinner);
ok('Abgewählter Donnerstag nicht übernommen',!(S.days['2026-12-17']&&S.days['2026-12-17'].custom&&S.days['2026-12-17'].custom.dinner));
ok('Woche zeigt nächste Woche mit neuen Gerichten',(await txt('#app')).includes('Lachs mit Kartoffeln')&&(await txt('#app')).includes('eurer Plan'));
await shot('04-woche-neu');
await p.tap('#undoBtn');await p.waitForTimeout(300);S=await store();
ok('Rückgängig entfernt die Gerichte',!S.days['2026-12-14'].custom&&!(await txt('#app')).includes('Lachs mit Kartoffeln'));
await p.tap('#app [data-act=wpOpen]');await p.waitForTimeout(300);
ok('Nach Rückgängig ist die Vorschau wieder da',(await txt('#sheet')).includes('Dein neuer Plan'));
await p.tap('#sheet [data-act=wpApply]');await p.waitForTimeout(300);
// 7 Tagesblatt, Heute, Einkauf
await p.tap('#app [data-act=daySheet][data-date="2026-12-14"]');await p.waitForTimeout(300);
ok('Tagesblatt: Gericht mit Grammangaben',(await txt('#sheet')).includes('Lachsfilet')&&(await txt('#sheet')).includes('150 g'));
ok('Tagesblatt: Teller-Hinweis',(await txt('#sheet')).includes('etwa 5 Kartoffeln'));
await p.tap('#sheet [data-act=setT][data-t=pause]');await p.waitForTimeout(200);
ok('Auf Ruhetag gestellt: Ruhetagsmenge 250 g',(await txt('#sheet')).includes('250 g')&&(await txt('#sheet')).includes('690 kcal'));
await p.tap('#sheet [data-act=setT][data-t=A]');await p.waitForTimeout(200);
await p.tap('#sheet [data-act=openDay]');await p.waitForTimeout(300);
ok('Heute (Montag): Abend ist das neue Gericht',(await txt('#app')).includes('Lachs mit Kartoffeln'));
await shot('05-montag');
await p.tap('[data-act=goToday]');
await p.tap('[data-tab=woche]');await p.tap('#app [data-act=shop]');await p.waitForTimeout(300);
ok('Einkaufsliste enthält neue Zutaten',(await txt('#sheet')).includes('Lachsfilet')&&(await txt('#sheet')).includes('Garnelen TK'));
await p.tap('#scrim',{position:{x:50,y:8}});await p.waitForTimeout(400);
ok('Sonntagskarte verschwindet, wenn die Woche geplant ist',await (async()=>{await p.tap('[data-tab=heute]');await p.waitForTimeout(200);return !(await txt('#app')).includes('Plan für nächste Woche');})());
// 8 Tauschen auf geplanten Tag
await p.tap('[data-tab=woche]');await p.waitForTimeout(200);
await p.tap('#app [data-act=daySheet][data-date="2026-12-15"]');await p.waitForTimeout(300);
await p.tap('#sheet [data-act=swapD][data-slot=lunch]');await p.waitForTimeout(300);
ok('Tauschen zeigt euer Gericht als gewählt',(await txt('#sheet .opt.on')).includes('Aus eurem Wochenplan'));
await p.tap('#sheet [data-act=pick][data-id=L4]');await p.waitForTimeout(300);S=await store();
ok('Tausch ersetzt eigenes Mittag durch Vorlage',!S.days['2026-12-15'].custom.lunch&&S.days['2026-12-15'].plan.lunch==='L4'&&S.days['2026-12-15'].custom.dinner);
// 9 Server
await tick(2000);await tick(2000);
const disk=JSON.parse(fs.readFileSync('/tmp/fs4/app/data/formapril.json','utf8'));
ok('Server hat die neuen Gerichte',disk.days['2026-12-14']&&disk.days['2026-12-14'].custom&&disk.days['2026-12-14'].custom.dinner.name.startsWith('Lachs'));
// 10 Zweites Gerät (Home-Bildschirm-App hat eigenen Speicher)
const ctx2=await b.newContext({...devices['iPhone SE'],colorScheme:'light'});const q=await ctx2.newPage();q.on('pageerror',e=>errs.push('Gerät2: '+e.message));
await q.clock.install({time:new Date('2026-12-13T10:05:00')});await q.addInitScript(()=>localStorage.setItem('formapril.token','t'));
await q.goto(URL);await q.waitForTimeout(800);await q.tap('[data-tab=woche]');await q.waitForTimeout(200);await q.tap('[data-act=wk][data-o="1"]');await q.waitForTimeout(200);
ok('Zweites Gerät sieht den Plan',((await q.textContent('#app'))||'').includes('Lachs mit Kartoffeln'));
await q.tap('#app [data-act=wpOpen]');await q.waitForTimeout(300);await q.screenshot({path:'full/wp-06-iphone-se-eingabe.png'});
ok('iPhone SE: Tageschips passen in eine Zeile',await q.evaluate(()=>{const c=[...document.querySelectorAll('#sheet .daychips .chip')];return c.length===7&&new Set(c.map(x=>Math.round(x.getBoundingClientRect().top))).size===1&&c.every(x=>x.getBoundingClientRect().right<=innerWidth);}));
ok('iPhone SE: kein waagerechtes Scrollen',await q.evaluate(()=>document.querySelector('#sheetBody').scrollWidth<=document.querySelector('#sheetBody').clientWidth+1));
await ctx2.close();
// 11 Fehler
mode='err';delay=0;await p.tap('[data-tab=woche]');await p.tap('#app [data-act=wpOpen]');await p.waitForTimeout(300);
await p.fill('#wpTxt','Mo Suppe');await p.tap('#wpGo');await p.waitForTimeout(500);
ok('Fehler verständlich angezeigt',(await txt('#sheet')).includes('overloaded'));
ok('Knopf danach wieder nutzbar',!(await p.$eval('#wpGo',e=>e.disabled)));
ok('Text bleibt nach Fehler',(await p.inputValue('#wpTxt'))==='Mo Suppe');
await shot('07-fehler');
mode='ok';await p.tap('#wpGo');await p.waitForTimeout(500);
ok('Zweiter Versuch klappt',(await txt('#sheet')).includes('Dein neuer Plan'));
await p.tap('#sheet [data-act=wpDrop]');await p.waitForTimeout(300);
ok('Verwerfen schließt und leert',!(await sheetOn())&&!(await p.evaluate(()=>localStorage.getItem('formapril.wochenplan'))));
// 12 Ohne Verbindung
await p.evaluate(()=>{sessionStorage.setItem('ohneTok','1');localStorage.removeItem('formapril.token');});await p.reload();await p.waitForTimeout(500);
await p.tap('[data-tab=woche]');await p.tap('#app [data-act=wpOpen]');await p.waitForTimeout(300);await p.fill('#wpTxt','Mo Suppe');const c0=calls;await p.tap('#wpGo');await p.waitForTimeout(300);
ok('Ohne Schlüssel: Hinweis auf Verbindung, keine Anfrage',calls===c0&&(await txt('#sheet')).includes('Verbindung'));
await ctx.close();
// 13 Artifact-Modus (window.claude mit sample und db)
const ctx3=await b.newContext({...devices['iPhone 13']});const a=await ctx3.newPage();a.on('pageerror',e=>errs.push('Artifact: '+e.message));
await a.clock.install({time:new Date('2026-12-13T10:00:00')});
await a.addInitScript(plan=>{const docs={};window.__writes=docs;window.__sample=null;
  const coll=()=>({get:async()=>({metadata:{fromCache:false},docs:[]}),doc:id=>({set:async v=>{docs[id]=v;}})});
  const sample=async()=>({text:'',truncated:false});sample.limits=async()=>({images:true});sample.json=async(pr,o)=>{window.__sample={prompt:pr,tier:o&&o.modelTier,imgs:(o&&o.images||[]).map(x=>x instanceof Blob?x.type:typeof x)};return JSON.parse(plan);};
  window.claude={use:async n=>n==='db'?{collection:coll}:n==='user'?{id:async()=>'u1'}:n==='sample'?sample:null};},JSON.stringify(PLAN));
await a.goto(URL);await a.waitForTimeout(600);await a.tap('#app [data-act=wpOpen]');await a.waitForTimeout(300);
await a.setInputFiles('#wpImg',img);await a.waitForTimeout(300);await a.tap('#wpGo');await a.waitForTimeout(800);
const smp=await a.evaluate(()=>window.__sample);
ok('Artifact: Claude per sample gefragt, Foto als Bild',smp&&smp.imgs.length===1&&smp.imgs[0]==='image/jpeg'&&smp.tier==='default');
ok('Artifact: Vorschau',((await a.textContent('#sheet'))||'').includes('Dein neuer Plan'));
await a.tap('#sheet [data-act=wpApply]');await a.waitForTimeout(1200);await a.clock.runFor(1500);await a.waitForTimeout(300);
ok('Artifact: in db gespeichert',await a.evaluate(()=>!!(window.__writes['day-2026-12-14']&&window.__writes['day-2026-12-14'].custom)));
await ctx3.close();
ok('Keine Skriptfehler',errs.length===0);if(errs.length)console.log(errs.slice(0,8));
await b.close();console.log(`\n${n-fails.length}/${n} ok`);if(fails.length){console.log('Fehlgeschlagen:',fails);process.exit(1);}
})();
