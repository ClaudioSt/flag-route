/* Durchlauf der wichtigsten Bedienwege in einem emulierten Handy. Aufruf: node tests/smoke.js
   Braucht Playwright mit Chromium. Endet mit Code 1, sobald eine Erwartung nicht stimmt. */
const {chromium,devices}=require('playwright');
const path=require('path'),fs=require('fs'),os=require('os');
const URL_='file://'+path.resolve(__dirname,'..','index.html');
let failed=0;
const ok=(cond,what)=>{console.log((cond?'ok   ':'FAIL ')+what);if(!cond)failed++;};

(async()=>{
  const b=await chromium.launch(),errs=[];
  const ctx=await b.newContext({...devices['Pixel 7'],acceptDownloads:true});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
  const body=k=>p.evaluate(k=>document.body.dataset[k]||'',k);
  const st=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('ffpb-draft-v1')).state);
  const tapAt=async(x,y)=>{const pt=await p.evaluate(([x,y])=>{const s=document.getElementById('field'),q=s.createSVGPoint();q.x=x;q.y=-y;const r=q.matrixTransform(s.getScreenCTM());return [r.x,r.y];},[x,y]);await p.touchscreen.tap(pt[0],pt[1]);};
  const toast=()=>p.locator('#toast').innerText();

  await p.goto(URL_);
  ok(await body('view')==='home'&&await p.locator('.tile').count()===5,'Start: Übersicht mit 2 Spielzügen und 3 Verteidigungen');
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'kein waagerechtes Scrollen');

  await p.locator('.tile').nth(1).tap();
  ok(await body('view')==='play'&&await body('mode')==='draw','Kachel öffnet den Spielzug im Zeichenmodus');

  await tapAt(4,0);await tapAt(4,0);
  ok(await body('sheet')==='panel','gewählten Spieler erneut antippen öffnet die Einstellungen');
  ok(await p.evaluate(()=>window.ffBack())===true&&await body('sheet')==='','Zurück schließt das Blatt');

  await p.locator('#nav [data-act=toolRoute]').tap();await tapAt(8,10);await p.locator('#toolbar .pri').tap();
  ok((await st()).off[1].players[2].route.length===3,'Route zeichnen hängt einen Punkt an');

  await p.locator('#nav [data-act=play]').tap();await p.waitForTimeout(600);
  ok(await body('mode')==='play','Abspielen wechselt in den Abspielmodus');
  const t0=await p.locator('#scrub').inputValue();
  await tapAt(12,15);
  ok(+await p.locator('#scrub').inputValue()>=+t0,'Tipp aufs Feld setzt die Zeit beim Abspielen nicht zurück');
  await p.locator('[data-act=defStep][data-d="1"]').tap();
  ok((await st()).curDef===(await st()).def[1].id&&await body('mode')==='play','Verteidigung lässt sich beim Abspielen wechseln');

  ok(await p.evaluate(()=>window.ffBack())&&await body('mode')==='draw','Zurück: Abspielen → Zeichnen');
  ok(await p.evaluate(()=>window.ffBack())&&await body('view')==='home','Zurück: Spielzug → Übersicht');
  await p.waitForTimeout(150);
  ok(await p.evaluate(()=>window.ffBack())===false,'Zurück auf der Übersicht meldet: nichts mehr offen');

  await p.locator('[data-act=pick]').tap();await p.locator('[data-act=newOff][data-k=tripsR]').tap();
  ok((await st()).off.length===3&&(await st()).off[2].players[2].x===16.5,'Neuer Spielzug mit Formation Trips rechts');
  await p.locator('#crumb').tap();await p.locator('[data-act=delOff]').tap();
  ok((await st()).off.length===2&&await body('view')==='home','Löschen führt zur Übersicht');
  await p.locator('#toast [data-act=undo]').tap();
  ok((await st()).off.length===3,'Rückgängig im Hinweis holt den Spielzug zurück');

  /* Rückgängig-Reihenfolge nach einer Auswahl, die das Blatt neu aufbaut */
  await p.locator('.tile').first().tap();await p.locator('#crumb').tap();
  await p.locator('#f-pForm').selectOption('bunchL');
  await p.locator('[data-act=mirror]').tap();await p.locator('#btnUndo').tap();
  ok((await st()).off[0].players[2].x===4,'Rückgängig nimmt nach Formation + Spiegeln nur das Spiegeln zurück');

  /* Teilen */
  await p.evaluate(()=>{navigator.share=undefined;});
  await p.locator('#crumb').tap();await p.locator('[data-act=share]').tap();
  const link=await p.locator('#shareOut').inputValue(),hash=link.slice(link.indexOf('#'));
  ok(/#p=[\w-]+$/.test(link)&&link.length<900,'Teilen erzeugt einen Link ('+link.length+' Zeichen)');
  const ctx2=await b.newContext({...devices['iPhone 13']}),r=await ctx2.newPage();r.on('pageerror',e=>errs.push('Empfänger: '+e.message));
  await r.goto(URL_+hash);await r.waitForTimeout(200);
  const rs=await r.evaluate(()=>({s:JSON.parse(localStorage.getItem('ffpb-draft-v1')).state,v:document.body.dataset.view,m:document.body.dataset.mode,h:location.hash}));
  const mine=(await st()).off[0],got=rs.s.off.find(o=>o.id===rs.s.curOff);
  ok(rs.s.off.length===3&&rs.v==='play'&&rs.m==='play'&&!/p=/.test(rs.h),'Empfänger: Spielzug hinzugefügt und zum Abspielen geöffnet');
  ok(JSON.stringify(got.players.map(q=>[q.x,q.y,q.route,q.delay,q.speed]))===JSON.stringify(mine.players.map(q=>[q.x,q.y,q.route,q.delay,q.speed])),'Empfänger: Positionen und Routen stimmen überein');
  await r.goto(URL_+hash);await r.waitForTimeout(200);
  ok((await r.evaluate(()=>JSON.parse(localStorage.getItem('ffpb-draft-v1')).state.off.length))===3,'Derselbe Link zweimal legt kein Duplikat an');
  await r.goto(URL_+hash.slice(0,-7));await r.waitForTimeout(200);
  ok(/unvollständig/.test(await r.locator('#toast').innerText()),'Abgeschnittener Link wird als unvollständig gemeldet');

  /* Sichern und Einlesen */
  await p.evaluate(()=>window.ffBack());await p.locator('.back').tap();
  const [d]=await Promise.all([p.waitForEvent('download'),p.locator('[data-act=fileOut]').tap()]);
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ffpb-')),file=path.join(tmp,d.suggestedFilename());await d.saveAs(file);
  ok(/^flag-playbook-\d{4}-\d\d-\d\d\.json$/.test(d.suggestedFilename())&&JSON.parse(fs.readFileSync(file,'utf8')).off.length===3,'Als Datei sichern liefert das ganze Playbook');
  await p.locator('.tile').first().tap();await p.locator('#crumb').tap();await p.locator('[data-act=delOff]').tap();
  await p.locator('#fileIn').setInputFiles(file);await p.waitForTimeout(200);
  ok((await st()).off.length===3&&/eingelesen/.test(await toast()),'Datei einlesen stellt das Playbook wieder her');
  ok(await p.locator('[data-act=restore]').count()===1,'Stand vor dem Einlesen bleibt abrufbar');
  const bad=path.join(tmp,'bad.json');fs.writeFileSync(bad,'{"hallo":1}');
  await p.locator('#fileIn').setInputFiles(bad);await p.waitForTimeout(200);
  ok(/kein Playbook/.test(await toast())&&(await st()).off.length===3,'Fremde Datei wird abgelehnt, das Playbook bleibt');

  /* Wristband */
  ok(!(await st()).bands,'Stand ohne Bänder lädt (altes Datenformat)');
  await p.locator('[data-act=bandNew][data-side=off]').tap();
  ok(await body('view')==='band'&&(await st()).bands[0].items.length===3,'Neues Band Offense enthält die vorhandenen Spielzüge');
  await p.locator('[data-act=bandDrop]').first().tap();await p.locator('#f-bLayout').selectOption('d8');
  ok((await st()).bands[0].items.length===2&&await p.locator('#bandPrev svg').count()===1,'Eintrag entfernen und Aufteilung ändern, Vorschau bleibt');
  const [bd]=await Promise.all([p.waitForEvent('download'),p.locator('[data-act=bandPdf]').tap()]);
  const pdf=path.join(tmp,'band.pdf');await bd.saveAs(pdf);const pdfText=fs.readFileSync(pdf,'latin1'),v1=(await st()).bands[0].versions[0];
  ok(pdfText.startsWith('%PDF-1.4')&&/%%EOF\s*$/.test(pdfText)&&/^[\x00-\x7f]*$/.test(pdfText),'Band als PDF: gültiger Rahmen, reiner ASCII-Text');
  ok(v1&&v1.n===1&&/^[A-Z2-9]{3}$/.test(v1.code)&&pdfText.includes('v1 \\267 ')&&pdfText.includes(v1.code)&&bd.suggestedFilename()==='Wristband-Offense-v1-'+v1.code+'.pdf','Sichern legt Version 1 mit Datum und Prüfcode an, beides steht auf der Karte');
  const xref=+/startxref\n(\d+)/.exec(pdfText)[1];
  ok(pdfText.slice(xref,xref+4)==='xref','PDF: Verweis auf die Objekttabelle stimmt');
  const [bd2]=await Promise.all([p.waitForEvent('download'),p.locator('[data-act=bandPdf]').tap()]);await bd2.delete();
  ok((await st()).bands[0].versions.length===1,'Unverändert noch einmal sichern legt keine neue Version an');
  await p.locator('[data-act=bandAdd]').first().tap();
  const [bd3]=await Promise.all([p.waitForEvent('download'),p.locator('[data-act=bandPdf]').tap()]);await bd3.delete();
  const vs=(await st()).bands[0].versions;
  ok(vs.length===2&&vs[1].n===2&&vs[1].code!==vs[0].code&&vs[0].snap.items.length===2,'Geänderter Inhalt ergibt Version 2; Version 1 bleibt eingefroren');
  await p.locator('[data-act=bandOpen]').first().tap();
  ok(await body('view')==='play'&&await body('mode')==='play','Eintrag antippen öffnet den Spielzug zum Abspielen');
  await p.locator('#nav [data-act=draw]').tap();await p.locator('#crumb').tap();await p.locator('[data-act=delOff]').tap();
  ok((await st()).bands[0].items.length===2&&(await st()).bands[0].versions[1].snap.items.length===3,'Gelöschter Spielzug fällt aus dem Band, nicht aus der gesicherten Version');
  await p.reload();
  ok((await st()).bands.length===1&&await p.locator('[data-act=bandSel]').count()===1,'Band übersteht das Neuladen');

  /* Kaputter gespeicherter Stand */
  await p.evaluate(()=>localStorage.setItem('ffpb-draft-v1','{"savedAt":9999999999999,"state":{"off":[{"players":[1,2]}],"def":3}}'));
  await p.reload();
  ok(await p.locator('.tile').count()===5&&await p.evaluate(()=>!!localStorage.getItem('ffpb-draft-v1-defekt')),'Unlesbarer Stand: App startet, Kopie liegt beiseite');

  /* Desktop */
  const dctx=await b.newContext({viewport:{width:1300,height:850}}),dp=await dctx.newPage();dp.on('pageerror',e=>errs.push('Desktop: '+e.message));
  await dp.goto(URL_);await dp.locator('.tile').nth(1).click();await dp.locator('#btnPlay').click();await dp.waitForTimeout(400);
  ok(await dp.locator('#lists').isVisible()&&await dp.locator('#panel').isVisible()&&await dp.locator('#btnDraw').isVisible(),'Desktop: drei Spalten, Abspielen läuft');

  /* Video-Links */
  await dp.locator('#btnDraw').click();
  const dst=()=>dp.evaluate(()=>JSON.parse(localStorage.getItem('ffpb-draft-v1')).state);
  const codeBefore=await dp.evaluate(()=>location.hash);
  await dp.fill('#vidUrl','javascript:alert(1)');await dp.click('[data-act=vidAdd]');
  ok(!((await dst()).off[1].videos),'Video-Link: nur https wird angenommen');
  await dp.fill('#vidUrl','youtu.be/abc123');await dp.fill('#vidTitle','Training <b>');await dp.click('[data-act=vidAdd]');
  const vv=(await dst()).off[1].videos;
  ok(vv&&vv.length===1&&vv[0].url==='https://youtu.be/abc123'&&await dp.locator('#vids [data-act=vid]').innerText()==='▶ Training <b>','Video-Link hinzugefügt, Knopf unter dem Feld');
  await dp.evaluate(()=>{window.__o=[];window.open=u=>{window.__o.push(u);return {};};});
  await dp.locator('#vids [data-act=vid]').click();
  ok((await dp.evaluate(()=>window.__o)).join()==='https://youtu.be/abc123','Knopf öffnet den Link');
  await dp.reload();
  ok(((await dst()).off[1].videos||[]).length===1,'Video-Link übersteht das Neuladen');
  await dp.evaluate(()=>window.ffImport(JSON.stringify({v:1,off:[{id:'a',name:'X',players:[0,1,2,3,4].map(i=>({label:'P',x:3+i*4,y:0})),videos:[{url:'javascript:alert(1)'},{url:'http://unsicher.example/x'},{url:'https://ok.example/v',title:7},1,2,3,4]}],def:[]})));
  const iv=(await dst()).off[0].videos;
  ok(iv.length===1&&iv[0].url==='https://ok.example/v','eingelesene Video-Links werden geprüft');
  await dp.locator('.tile').first().click();await dp.click('[data-act=vidDel]');
  ok(!((await dst()).off[0].videos),'Video-Link entfernen');

  ok(errs.length===0,'keine Skriptfehler'+(errs.length?': '+errs.join(' | '):''));
  await b.close();
  console.log(failed?failed+' Erwartung(en) nicht erfüllt':'Alles in Ordnung');
  process.exit(failed?1:0);
})();
