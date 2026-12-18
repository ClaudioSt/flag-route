/* Prüft die Team-Funktion von der Seite aus: Trainer legt an und veröffentlicht, Spieler tritt bei und sieht nur an,
   zweiter Trainer löst einen Konflikt aus. Startet dafür PHP lokal mit leerem Datenordner. Aufruf: node tests/team.js */
const {chromium,devices}=require('playwright'),{spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
const page='file://'+path.join(__dirname,'..','index.html');let bad=0,php,dir;
const ok=(c,m)=>{console.log((c?'ok   ':'FEHL ')+m);if(!c)bad++;};
const XSS='Rhinos <img src=x onerror="window.__x=1">';
(async()=>{
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'fpt-'));const port=8900+Math.floor(Math.random()*90),srv='http://127.0.0.1:'+port;
 php=spawn('php',['-S','127.0.0.1:'+port,'-t',path.join(__dirname,'..','server')],{env:Object.assign({},process.env,{FP_DATA:path.join(dir,'data')}),stdio:'ignore'});
 for(let i=0;i<50;i++){try{await fetch(srv+'/api.php');break}catch(e){await new Promise(r=>setTimeout(r,100))}}
 const b=await chromium.launch(),errs=[];
 const open=async()=>{const c=await b.newContext(devices['Pixel 7']),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(page);return p;};
 const fill=async(p,o)=>{for(const k in o)await p.fill('#tf-'+k,o[k]);await p.click('[data-act=teamDo]');};
 const text=p=>p.locator('#team').innerText(),ls=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem('ffpb-draft-v1'+k)),k);
 const toast=p=>p.locator('#toast').innerText();
 try{
  /* Trainer legt ein Team an */
  const A=await open();
  ok(/Mit Team-Code beitreten/.test(await text(A)),'Abschnitt „Team“ ist da');
  await A.click('[data-act=teamForm][data-k=new]');
  await fill(A,{server:srv,team:XSS,name:'Alex',email:'alex@example.org',pw:'kurz'});
  await A.waitForFunction(()=>/mindestens 10/.test(document.querySelector('#toast').innerText));
  ok(await A.inputValue('#tf-team')===XSS,'Fehlermeldung lässt das Formular stehen');
  await fill(A,{pw:'lang-genug-123'});
  await A.waitForSelector('[data-act=teamPublish]');
  ok(/angemeldet als Alex/.test(await text(A))&&/Noch nichts veröffentlicht/.test(await text(A)),'Team angelegt, noch nichts veröffentlicht');
  const code=(await ls(A,'-konto')).team.code;
  ok(/^[0-9A-Z]{10}$/.test(code)&&(await text(A)).includes(code.slice(0,5)+'-'+code.slice(5)),'Team-Code wird angezeigt');
  await A.click('[data-act=teamPublish]');
  await A.waitForFunction(()=>/Veröffentlicht: Version 1/.test(document.querySelector('#team').innerText));
  ok(/sieht deinen aktuellen Stand/.test(await text(A))&&await A.locator('[data-act=teamPublish]').isDisabled(),'Version 1 veröffentlicht, Knopf ruht');
  const nA=await A.locator('[data-act=selOff]').count();

  /* Spieler tritt mit Code bei */
  const P=await open();
  const mineBefore=await P.evaluate(()=>localStorage.getItem('ffpb-draft-v1'));
  await P.click('[data-act=teamForm][data-k=code]');
  await fill(P,{server:srv,code:'0000000000'});
  await P.waitForFunction(()=>/gibt es nicht/.test(document.querySelector('#toast').innerText));
  ok(true,'falscher Code wird gemeldet');
  await fill(P,{code:code.toLowerCase().slice(0,5)+' '+code.toLowerCase().slice(5)});
  await P.waitForSelector('body[data-team]');
  ok(await P.locator('[data-act=selOff]').count()===nA,'Spieler sieht die Spielzüge des Trainers');
  ok(await P.evaluate(()=>window.__x)===undefined&&/<img/i.test(await text(P)),'Teamname wird als Text gezeigt, nicht ausgeführt');
  ok(/Nur zum Ansehen/.test(await text(P))&&await P.locator('[data-act=pick],[data-act=fileIn],[data-act=bandNew]').count()===0,'Übersicht ohne Bearbeiten');
  await P.locator('[data-act=selOff]').first().click();
  ok(await P.evaluate(()=>document.body.dataset.view==='play'&&document.body.dataset.mode==='play'),'Spielzug öffnet im Abspielmodus');
  ok(!(await P.locator('#btnDraw').isVisible())&&!(await P.locator('#btnUndo').isVisible())&&await P.locator('#nav [data-act=toolRoute],#nav [data-act=draw]').count()===0,'kein Zeichnen, kein Rückgängig');
  const box=await P.locator('#field [data-kind=p]').first().boundingBox();
  await P.mouse.move(box.x+box.width/2,box.y+box.height/2);await P.mouse.down();await P.mouse.move(box.x+90,box.y-60,{steps:4});await P.mouse.up();
  await P.keyboard.press('Control+z');
  ok(await P.evaluate(()=>localStorage.getItem('ffpb-draft-v1'))===mineBefore,'eigenes Playbook bleibt in der Team-Ansicht unberührt');
  ok(JSON.stringify((await ls(P,'-team')).doc)===JSON.stringify(await (async()=>{const r=await fetch(srv+'/api.php',{method:'POST',body:JSON.stringify({a:'pull',code})});return (await r.json()).doc})()),'Team-Kopie auf dem Gerät entspricht dem Server');
  await P.click('#btnPlay');await P.waitForTimeout(400);
  ok(await P.evaluate(()=>+document.querySelector('#scrub').value>0),'Abspielen läuft');
  ok(await P.evaluate(()=>window.ffBack())&&await P.evaluate(()=>document.body.dataset.view==='home'&&!!document.body.dataset.team),'Zurück führt zur Team-Übersicht');
  ok(await P.evaluate(()=>window.ffBack())===false&&await P.evaluate(()=>!!document.body.dataset.team),'Zurück in der Team-Übersicht verlässt die Team-Ansicht nicht');
  await P.reload();await P.waitForSelector('body[data-team]');
  ok(true,'Team-Ansicht übersteht das Neuladen');

  /* Trainer ändert und veröffentlicht erneut, Spieler bekommt es beim Öffnen */
  await A.click('[data-act=pick]');await A.locator('[data-act=newOff]').first().click();await A.evaluate(()=>window.ffBack());
  await A.waitForSelector('#team');
  ok(/sieht das Team noch nicht/.test(await text(A)),'Trainer sieht: Änderungen noch nicht veröffentlicht');
  await A.evaluate(()=>{const s=JSON.parse(localStorage.getItem('ffpb-draft-v1'));s.state.off[0].videos=[{url:'https://youtu.be/clip1',title:'Clip'}];s.state.off[0].reads=[2,3];s.state.off[0].situations=['short'];localStorage.setItem('ffpb-draft-v1',JSON.stringify(s));});
  await A.reload();await A.waitForSelector('[data-act=teamPublish]');
  await A.click('[data-act=teamPublish]');
  await A.waitForFunction(()=>/Veröffentlicht: Version 2/.test(document.querySelector('#team').innerText));
  await P.reload();
  await P.waitForFunction(n=>document.querySelectorAll('[data-act=selOff]').length===n,nA+1);
  ok(/Version 2/.test(await text(P)),'Spieler bekommt Version 2 beim Öffnen');
  ok(/mit Version 2: 0 von 1/.test(await text(A)),'Trainer sieht nach dem Veröffentlichen: 0 von 1 Geräten aktuell');
  await A.click('[data-act=teamCheck]');await A.waitForFunction(()=>/mit Version 2: 1 von 1/.test(document.querySelector('#team').innerText));
  ok(true,'nach dem Abruf des Spielers: 1 von 1');
  await P.locator('[data-act=selOff]').first().click();
  await P.evaluate(()=>{window.__o=[];window.open=u=>{window.__o.push(u);return {};};});
  await P.locator('#vids [data-act=vid]').click();
  ok((await P.evaluate(()=>window.__o)).join()==='https://youtu.be/clip1'&&await P.locator('#vidUrl,[data-act=vidDel]').count()===0,'Spieler öffnet das Video des Spielzugs, kann aber nichts ändern');
  ok(/Lesereihenfolge: 1 /.test(await P.locator('#notes').innerText()),'Spieler sieht die Lesereihenfolge des Trainers');
  await P.click('#nav [data-act=sheet]');
  ok(await P.locator('[data-act=readTog],[data-act=sitTog]').count()===0,'Spieler kann Lesereihenfolge und Situationen nicht ändern');
  await P.evaluate(()=>{while(document.body.dataset.view!=='home')window.ffBack();});
  await P.click('[data-act=csOpen]');await P.click('#cs-short [data-act=csOk]');
  ok(await P.locator('#cs-short [data-act=csOk]').innerText()==='✓ 1','Call Sheet des Teams: Situation kommt an, die Strichliste zählt auf dem eigenen Gerät');
  await P.evaluate(()=>{while(document.body.dataset.view!=='home')window.ffBack();});
  await P.locator('[data-act=selOff]').last().click();await P.click('#nav [data-act=sheet]');await P.click('[data-act=teamCopy]');
  await P.waitForFunction(()=>!document.body.dataset.team);
  const mineAfter=await ls(P,'');
  ok(mineAfter.state.off.length===JSON.parse(mineBefore||'{"state":{"off":[1,2]}}').state.off.length+1,'„In mein Playbook kopieren“ fügt genau einen Spielzug hinzu');

  /* Zweiter Trainer, Konflikt */
  await A.locator('#team summary').click();await A.click('[data-act=teamInvite]');
  await A.waitForFunction(()=>/Einmal-Code/.test(document.querySelector('#team').innerText));
  const inv=/Trainer: (\w{12})/.exec(await text(A))[1];
  const K=await open();
  await K.click('[data-act=teamForm][data-k=join]');
  await fill(K,{server:srv,inv,name:'Kim',email:'kim@example.org',pw:'auch-lang-genug'});
  await K.waitForSelector('[data-act=teamPublish]');
  ok(/baut nicht darauf auf/.test(await text(K)),'neuer Trainer sieht: Team hat schon einen Stand');
  await K.click('[data-act=teamPublish]');
  await K.waitForFunction(()=>/Trotzdem veröffentlichen/.test(document.querySelector('#team').innerText));
  ok(/Alex hat Version 2 veröffentlicht/.test(await text(K)),'Veröffentlichen ohne gemeinsamen Stand fragt nach');
  await K.click('#team [data-act=teamLoad]');
  await K.waitForFunction(n=>document.querySelectorAll('[data-act=selOff]').length===n,nA+1);
  ok(!!(await ls(K,'-vorher')),'eigener Stand wurde vor dem Laden beiseitegelegt');
  await K.click('[data-act=pick]');await K.locator('[data-act=newOff]').first().click();await K.evaluate(()=>window.ffBack());
  await K.click('[data-act=teamPublish]');
  await K.waitForFunction(()=>/Veröffentlicht: Version 3/.test(document.querySelector('#team').innerText));
  await A.click('[data-act=pick]');await A.locator('[data-act=newOff]').first().click();await A.evaluate(()=>window.ffBack());
  await A.click('[data-act=teamPublish]');
  await A.waitForFunction(()=>/Kim hat Version 3 veröffentlicht/.test(document.querySelector('#team').innerText));
  ok((await ls(P,'-team')).rev===2&&(await (await fetch(srv+'/api.php',{method:'POST',body:JSON.stringify({a:'head',code})})).json()).team.rev===3,'Konflikt: nichts wurde überschrieben');
  await A.click('[data-act=teamForce]');
  await A.waitForFunction(()=>/Veröffentlicht: Version 4/.test(document.querySelector('#team').innerText));
  ok(true,'bewusst überschreiben geht');
  await K.reload();await K.waitForFunction(()=>/Version 4/.test(document.querySelector('#team').innerText));
  ok(/Alex/.test(await text(K))&&/baut nicht darauf auf/.test(await text(K)),'anderer Trainer sieht beim Start den neuen Stand, geladen wird nichts von selbst');

  /* Code erneuern, abmelden */
  await A.locator('#team summary').click();await A.click('[data-act=teamForm][data-k=newcode]');await A.click('[data-act=teamDo]');
  await A.waitForFunction(c=>!document.querySelector('#team').innerText.includes(c),code.slice(0,5)+'-'+code.slice(5));
  await P.reload();await P.waitForFunction(()=>/gilt nicht mehr/.test(document.querySelector('#team').innerText));
  ok(await P.locator('[data-act=teamOpen]').isEnabled(),'alter Code: Spieler wird informiert, letzter Stand bleibt lesbar');
  /* neuer Link, während der alte Code noch gespeichert ist: der neue gewinnt */
  const code2=(await ls(A,'-konto')).team.code;
  await P.evaluate(l=>window.ffImport('Hier unser Playbook: '+l+' bis morgen'),srv+'/#team='+code2);
  await P.waitForSelector('body[data-team]');await P.waitForTimeout(600);
  ok((await ls(P,'-team')).code===code2&&!(await ls(P,'-team')).gone,'neuer Beitrittslink ersetzt den abgelaufenen Code, auch mitten im Text');
  await P.click('[data-act=teamExit]');
  /* feindlicher Inhalt: ids und Versionsnummer dürfen nichts ausführen */
  const H=await open(),evil='"><img src=x onerror="window.__x=1">';
  await H.route('**/evil/api.php',r=>r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({v:1,ok:true,team:{name:evil,rev:evil,at:evil,by:evil,code:evil},
    doc:{v:1,off:[{id:evil,name:evil,players:[0,1,2,3,4].map(i=>({label:evil,x:5+i*3,y:0,route:[{x:0,y:5}],options:[]}))}],def:[{id:evil,name:evil,players:[0,1,2,3,4].map(i=>({label:'D',x:5+i*3,y:6,job:'zone'}))}],bands:[{id:evil,name:evil,side:'off',items:[evil],versions:[]}]}})}));
  await H.click('[data-act=teamForm][data-k=code]');await fill(H,{server:'http://127.0.0.1:1/evil/',code:'ABCDE12345'});
  await H.waitForSelector('body[data-team]');await H.locator('[data-act=selOff]').first().click();await H.waitForTimeout(300);
  ok(await H.evaluate(()=>window.__x)===undefined&&await H.locator('img').count()===0,'feindlicher Server: nichts wird ausgeführt');
  await A.locator('#team summary').click();await A.click('[data-act=teamLogout]');
  ok(/Als Trainer anmelden/.test(await text(A))&&!(await ls(A,'-konto')),'Abmelden');
  await A.click('[data-act=teamForm][data-k=login]');await fill(A,{server:srv,email:'alex@example.org',pw:'lang-genug-123'});
  await A.waitForSelector('[data-act=teamPublish]');
  ok(true,'wieder anmelden');
  await P.click('[data-act=teamLeave]');
  ok(!(await ls(P,'-team'))&&/Mit Team-Code beitreten/.test(await text(P)),'Team verlassen');
  ok(!errs.length,'keine Skriptfehler'+(errs.length?': '+errs.join(' | '):''));
 }finally{await b.close();php.kill();fs.rmSync(dir,{recursive:true,force:true});}
 console.log(bad?bad+' Fehler':'Alles in Ordnung');process.exit(bad?1:0);
})().catch(e=>{console.error(e);if(php)php.kill();process.exit(1)});
