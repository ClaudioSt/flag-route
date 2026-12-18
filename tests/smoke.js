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

  /* Lernen */
  const qc=await b.newContext(devices['Pixel 7']),qp=await qc.newPage();qp.on('pageerror',e=>errs.push('Lernen: '+e.message));
  await qp.goto(URL_);
  const qdraft=await qp.evaluate(()=>localStorage.getItem('ffpb-draft-v1'));
  await qp.click('[data-act=quizOpen]');
  ok(await qp.evaluate(()=>document.body.dataset.view==='quiz'&&location.hash==='#lernen')&&await qp.locator('[data-act=quizPos]').count()===6,'Lernen: Startseite mit Positionswahl');
  await qp.locator('[data-act=quizPos]').nth(3).click();
  ok(await qp.evaluate(()=>JSON.parse(localStorage.getItem('ffpb-draft-v1-quiz')).pos)===2,'Position wird gemerkt');
  await qp.click('[data-act=quizGo]');
  ok(/Frage 1 von 4/.test(await qp.locator('#quiz').innerText())&&/Du bist X/.test(await qp.locator('#quiz').innerText()),'bei zwei Spielzügen vier Fragen, als X nach der eigenen Route');
  ok(await qp.locator('.qgrid .qopt').count()>=2&&await qp.locator('[data-act=quizNext]').count()===0,'Antworten als Kacheln, weiter erst nach der Antwort');
  let asked=0,kinds={};
  for(;asked<30;asked++){
    if(await qp.locator('[data-act=quizGo]').count())break;
    const wrong=asked===0; /* die erste Frage absichtlich falsch */
    const ans=await qp.evaluate(w=>{const o=[...document.querySelectorAll('#quiz [data-act=quizAns]')];return o.length;},wrong);
    if(!ans){errs.push('Frage ohne Antwortmöglichkeit');break;}
    await qp.locator('#quiz [data-act=quizAns]').nth(wrong?0:Math.min(1,ans-1)).click();
    ok(await qp.locator('#quiz [role=status]').count()===1&&await qp.locator('.qopt.ok,.qfull').count()>=1,'Frage '+(asked+1)+': Rückmeldung mit der richtigen Lösung');
    await qp.click('[data-act=quizNext]');
  }
  const endTxt=await qp.locator('#quiz').innerText();
  ok(/von 4/i.test(endTxt)&&asked>=4&&asked<=8,'Auswertung nach '+asked+' Fragen (falsche kommen noch einmal)');
  ok(Object.keys(await qp.evaluate(()=>JSON.parse(localStorage.getItem('ffpb-draft-v1-quiz')).st)).length>=1,'Lernstand liegt auf dem Gerät');
  ok(await qp.evaluate(()=>window.ffBack())&&await qp.evaluate(()=>document.body.dataset.view==='home'),'Zurück führt in die Übersicht');
  ok(await qp.evaluate(()=>localStorage.getItem('ffpb-draft-v1'))===qdraft,'Lernen ändert das Playbook nicht');
  /* mit Wristband wird nach Nummern gefragt; QB bekommt das Wurfziel */
  await qp.click('[data-act=bandNew][data-side=off]');await qp.evaluate(()=>window.ffBack());
  await qp.click('[data-act=quizOpen]');await qp.locator('[data-act=quizPos]').nth(1).click();await qp.click('[data-act=quizGo]');
  ok(/Nr\. [12]/i.test(await qp.locator('.qbig').innerText()),'mit Wristband: Frage nennt die Nummer');
  let sawTarget=false;
  for(let i=0;i<12&&!sawTarget;i++){
    if(await qp.locator('[data-act=quizGo]').count())await qp.click('[data-act=quizGo]');
    if(await qp.locator('.qfull g[data-act=quizAns]').count()){sawTarget=true;await qp.locator('.qfull g[data-act=quizAns]').first().click();ok(await qp.locator('#quiz [role=status]').count()===1,'QB: Wurfziel durch Antippen des Spielers');}
    else{await qp.locator('#quiz [data-act=quizAns]').first().click();}
    if(!sawTarget)await qp.click('[data-act=quizNext]');
  }
  ok(sawTarget,'QB bekommt Fragen zum Wurfziel');
  await qp.click('[data-act=quizShow]');await qp.waitForTimeout(300);
  ok(await qp.evaluate(()=>document.body.dataset.view==='play'&&document.body.dataset.mode==='play'),'„Im Feld abspielen“ öffnet den Spielzug');
  ok(await qp.evaluate(()=>window.ffBack())&&await qp.evaluate(()=>window.ffBack())&&await qp.locator('[data-act=quizOpen]').innerText()==='Lernen fortsetzen','danach lässt sich die Runde fortsetzen');
  /* dicht stehende Spieler: der angetippte zählt, nicht der Nachbar */
  await qp.evaluate(()=>{const d=JSON.parse(localStorage.getItem('ffpb-draft-v1'));d.state.off.forEach(p=>{p.players[3].x=20;p.players[4].x=22.2;p.throw.to=3;});localStorage.setItem('ffpb-draft-v1',JSON.stringify(d));localStorage.setItem('ffpb-draft-v1-quiz',JSON.stringify({pos:0,st:{}}));});
  await qp.reload();await qp.click('[data-act=quizOpen]');await qp.click('[data-act=quizGo]');
  let hitOk=null;
  for(let i=0;i<14&&hitOk===null;i++){
    if(await qp.locator('[data-act=quizGo]').count())await qp.click('[data-act=quizGo]');
    const g=qp.locator('.qfull g[data-act=quizAns][data-v="3"] circle');
    if(await g.count()){const bx=await g.first().boundingBox();await qp.mouse.click(bx.x+bx.width/2,bx.y+bx.height/2);hitOk=/Richtig/.test(await qp.locator('#quiz [role=status]').innerText());}
    else{await qp.locator('#quiz [data-act=quizAns]').first().click();await qp.click('[data-act=quizNext]');}
  }
  ok(hitOk===true,'Wurfziel: Tippen auf die Mitte eines Spielers trifft diesen, auch neben einem Nachbarn');
  await qp.keyboard.press('Space');
  ok(await qp.evaluate(()=>document.body.dataset.mode)!=='play','Leertaste startet im Lernmodus nichts');
  /* Playbook während der Runde geändert: die Runde beginnt neu */
  await qp.evaluate(()=>window.ffBack());
  await qp.evaluate(()=>window.ffImport(JSON.stringify(JSON.parse(localStorage.getItem('ffpb-draft-v1')).state).replace(/"to":3/g,'"to":2')));
  await qp.evaluate(()=>{if(document.body.dataset.view!=='home')window.ffBack();});
  ok(await qp.locator('[data-act=quizOpen]').innerText()==='Spielzüge lernen','nach einer Änderung am Playbook beginnt die Runde neu');

  /* Lesereihenfolge und Call Sheet */
  const cc=await b.newContext(devices['Pixel 7']),cp=await cc.newPage();cp.on('pageerror',e=>errs.push('Call Sheet: '+e.message));
  await cp.goto(URL_);
  const cst=()=>cp.evaluate(()=>JSON.parse(localStorage.getItem('ffpb-draft-v1')).state);
  await cp.locator('.tile').first().tap();await cp.locator('#nav [data-act=sheet]').tap();
  await cp.click('[data-act=readTog][data-i="2"]');await cp.click('[data-act=readTog][data-i="4"]');await cp.click('[data-act=readTog][data-i="3"]');await cp.click('[data-act=readTog][data-i="4"]');
  ok(JSON.stringify((await cst()).off[0].reads)==='[2,3]','Lesereihenfolge: antippen fügt an, erneut antippen entfernt');
  await cp.fill('#f-readNote','gegen Zone mit Z');await cp.locator('#f-readNote').blur();
  await cp.click('[data-act=sitTog][data-k=std]');await cp.click('[data-act=sitTog][data-k=xp1]');await cp.click('[data-act=vsTog][data-k=man]');
  const c0=(await cst()).off[0];
  ok(c0.readNote==='gegen Zone mit Z'&&c0.situations.join()==='std,xp1'&&c0.vs.join()==='man','Hinweis, Situationen und „gut gegen“ gespeichert');
  await cp.evaluate(()=>window.ffBack());
  ok(/Lesereihenfolge: 1 X › 2 Y \(gegen Zone mit Z\)/.test(await cp.locator('#notes').innerText())&&await cp.locator('#field g[data-kind=p] g[pointer-events=none]').count()===2,'Reihenfolge steht unter dem Feld und als Nummern an den Spielern');
  await cp.evaluate(()=>window.ffImport(JSON.stringify({v:1,off:[Object.assign(JSON.parse(localStorage.getItem('ffpb-draft-v1')).state.off[0],{reads:[9,2,2,'x',3,0],situations:['std','<b>'],vs:'man'}),JSON.parse(localStorage.getItem('ffpb-draft-v1')).state.off[1]],def:[]})));
  const c1=(await cst()).off[0];
  ok(JSON.stringify(c1.reads)==='[2,3]'&&c1.situations.join()==='std'&&!c1.vs,'eingelesene Angaben werden geprüft');
  await cp.evaluate(()=>{while(document.body.dataset.view!=='home')window.ffBack();});
  await cp.click('[data-act=csOpen]');
  ok(await cp.evaluate(()=>document.body.dataset.view==='calls'&&location.hash==='#callsheet')&&await cp.locator('#cs-std .crow').count()===1&&/Ohne Situation \(1\)/.test(await cp.locator('#calls').innerText()),'Call Sheet: nach Situation gruppiert, der Rest eingeklappt');
  await cp.click('#cs-std [data-act=csOk]');
  ok(await cp.locator('#cs-std [data-act=csOk]').innerText()==='✓ 1','✓ zählt');
  await cp.click('#toast [data-act=csUndo]');
  ok(await cp.locator('#cs-std [data-act=csOk]').innerText()==='✓ 0','Fehltipp lässt sich zurücknehmen');
  await cp.click('#cs-std [data-act=csOk]');await cp.click('#cs-std [data-act=csOk]');await cp.click('#cs-std [data-act=csNo]');
  const before=JSON.stringify(await cst());await cp.reload();await cp.waitForSelector('#cs-std');
  ok(await cp.locator('#cs-std [data-act=csOk]').innerText()==='✓ 2'&&await cp.locator('#cs-std [data-act=csNo]').innerText()==='✗ 1'&&/2 ✓ · 1 ✗/.test(await cp.locator('#calls').innerText()),'Strichliste übersteht das Neuladen');
  ok(JSON.stringify(await cst())===before&&!/"ok":2/.test(before),'Strichliste liegt nicht im Playbook');
  await cp.click('[data-act=csVs][data-k=zone]');
  ok(/Kein Spielzug ist als/.test(await cp.locator('#calls').innerText()),'Filter „gut gegen Zone“ ohne Treffer sagt das');
  await cp.click('[data-act=csVs][data-k=zone]');await cp.click('[data-act=csNew]');
  ok(await cp.locator('#cs-std [data-act=csOk]').innerText()==='✓ 0'&&/Letztes Spiel/.test(await cp.locator('#calls').innerText()),'Neues Spiel leert die Strichliste, das letzte bleibt lesbar');
  await cp.click('#cs-std [data-act=selOff]');
  ok(await cp.evaluate(()=>document.body.dataset.view==='play'),'Pfeil öffnet den Spielzug');
  await cp.evaluate(()=>window.ffBack());await cp.waitForFunction(()=>document.body.dataset.view==='calls');
  ok(true,'Zurück aus dem Spielzug führt wieder ins Call Sheet');
  /* Korrigieren, offene Liste, feste Reihenfolge, beschädigte Strichliste */
  await cp.click('#cs-std [data-act=csOk]');await cp.click('[data-act=csFix]');await cp.click('#cs-std [data-act=csOk]');
  ok(await cp.locator('#cs-std [data-act=csOk]').innerText()==='✓ 0','Korrigieren zieht einen Strich ab');
  await cp.click('[data-act=csFix]');
  await cp.click('details[data-k=rest] summary');await cp.click('details[data-k=rest] [data-act=csOk]');
  ok(await cp.evaluate(()=>document.querySelector('details[data-k=rest]').open),'„Ohne Situation“ bleibt beim Zählen offen');
  await cp.click('[data-act=csSort]');
  const o1=await cp.locator('details[data-k=rest] .cname').allInnerTexts();
  ok(await cp.locator('[data-act=csSort]').getAttribute('aria-pressed')==='true'&&o1.length>=1,'Sortierung nach Bilanz');
  await cp.click('[data-act=csSort]');
  await cp.evaluate(()=>{const g=JSON.parse(localStorage.getItem('ffpb-draft-v1-spiel'));g.last={rows:[null,{name:'<img src=x onerror=window.__x=1>',ok:'x',no:2}]};localStorage.setItem('ffpb-draft-v1-spiel',JSON.stringify(g));});
  await cp.reload();await cp.waitForSelector('#calls section');
  ok(await cp.evaluate(()=>document.body.dataset.view==='calls'&&!window.__x)&&await cp.locator('#cs-std .crow').count()===1&&/Letztes Spiel/.test(await cp.locator('#calls').innerText()),'beschädigte Strichliste verhindert den Start nicht');
  await cp.evaluate(()=>{while(document.body.dataset.view!=='home')window.ffBack();});
  await cp.waitForTimeout(300);await cp.evaluate(()=>{if(document.body.dataset.view!=='home')window.ffBack();});
  await cp.waitForFunction(()=>document.body.dataset.view==='home');
  /* eine Station antippen legt keinen Wurf fest: der Prüfcode eines Wristbands bleibt */
  await cp.evaluate(()=>{const s=JSON.parse(localStorage.getItem('ffpb-draft-v1'));s.state.off[1].throw.to=-1;delete s.state.off[1].reads;localStorage.setItem('ffpb-draft-v1',JSON.stringify(s));});
  await cp.reload();await cp.locator('.tile').nth(1).tap();await cp.locator('#nav [data-act=sheet]').tap();await cp.click('[data-act=readTog][data-i="3"]');
  const c2=(await cst()).off[1];
  ok(c2.throw.to===-1&&c2.reads.join()==='3','Lesereihenfolge legt keinen Wurf fest');
  await cp.evaluate(()=>{while(document.body.dataset.view!=='home')window.ffBack();});
  /* QB lernt die Reihenfolge */
  await cp.evaluate(()=>localStorage.setItem('ffpb-draft-v1-quiz',JSON.stringify({pos:0,st:{}})));
  await cp.click('[data-act=quizOpen]');await cp.click('[data-act=quizGo]');
  let readsOk=null;
  for(let i=0;i<20&&readsOk===null;i++){
    if(await cp.locator('[data-act=quizGo]').count())await cp.click('[data-act=quizGo]');
    if(/in der richtigen Reihenfolge/.test(await cp.locator('#quiz').innerText())){
      for(const v of [2,3]){const g=cp.locator('.qfull g[data-act=quizAns][data-v="'+v+'"] circle').first(),bx=await g.boundingBox();await cp.mouse.click(bx.x+bx.width/2,bx.y+bx.height/2);}
      readsOk=/Richtig/.test(await cp.locator('#quiz [role=status]').innerText())&&/gegen Zone mit Z/.test(await cp.locator('#quiz [role=status]').innerText());
    }else{await cp.locator('#quiz [data-act=quizAns]').first().click({force:true});await cp.click('[data-act=quizNext]');}
  }
  ok(readsOk===true,'QB: Stationen in der richtigen Reihenfolge antippen');

  ok(errs.length===0,'keine Skriptfehler'+(errs.length?': '+errs.join(' | '):''));
  await b.close();
  console.log(failed?failed+' Erwartung(en) nicht erfüllt':'Alles in Ordnung');
  process.exit(failed?1:0);
})();
