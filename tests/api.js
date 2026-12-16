/* Prüft den Team-Server. Ohne Argument startet es PHP lokal mit leerem Datenordner;
   mit Adresse (node tests/api.js https://domain/api.php) läuft der gefahrlose Teil gegen den echten Server. */
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
const live=process.argv[2];let url=live,php,dir,bad=0;
const ok=(c,m)=>{console.log((c?'ok   ':'FEHL ')+m);if(!c)bad++;};
const call=async(body)=>{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch(e){}return Object.assign({status:r.status},j);};
const doc=n=>({v:1,off:[{id:1,name:'Spielzug '+n,players:[]}],def:[],bands:[]});
(async()=>{
 if(!live){
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'fp-'));const port=8700+Math.floor(Math.random()*200);
  php=spawn('php',['-S','127.0.0.1:'+port,'-t',path.join(__dirname,'..','server')],{env:Object.assign({},process.env,{FP_DATA:path.join(dir,'data')}),stdio:'ignore'});
  url='http://127.0.0.1:'+port+'/api.php';
  for(let i=0;i<50;i++){try{await fetch(url);break}catch(e){await new Promise(r=>setTimeout(r,100))}}
 }
 try{
  const st=await (await fetch(url+'?selftest')).json();
  ok(st.php_ok&&st.pdo_sqlite&&st.database&&st.data_dir_writable,'Selbsttest: PHP, SQLite, Datenordner');
  if(live)ok(st.ok,'Selbsttest vollständig (HTTPS, Daten außerhalb des Web-Ordners)');
  const info=await (await fetch(url)).json();ok(info.signup==='open'||info.signup==='key','Anmeldeart wird gemeldet: '+info.signup);
  if(live){ // gegen den echten Server nur lesen und Fehlerfälle
   ok((await call({a:'login',email:'niemand@example.org',pw:'falschfalsch'})).err==='bad_login','falsche Anmeldung wird abgewiesen');
   ok((await call({a:'pull',code:'0000000000'})).err==='no_team','unbekannter Team-Code');
   ok((await call({a:'publish',t:'x',doc:{}})).status===401,'Veröffentlichen ohne Anmeldung');
   const db=await fetch(new URL('flagplaybook-data/playbook.sqlite',url));ok(db.status>=400,'Datenbank nicht abrufbar');
   return;
  }
  const mail='trainer@example.org',pw='geheim-geheim';
  ok((await call({a:'register',email:mail,pw:'kurz',name:'A',team:'T'})).err==='bad_pw','zu kurzes Passwort');
  ok((await call({a:'register',email:'keine',pw,name:'A',team:'T'})).err==='bad_email','ungültige E-Mail');
  const r=await call({a:'register',email:mail,pw,name:'Alex',team:'Rhinos'});
  ok(r.ok&&r.t.length===64&&r.team.code.length===10&&r.team.rev===0,'Team ohne Schlüssel anlegen');
  ok((await call({a:'register',email:'TRAINER@example.org',pw,name:'B',team:'X'})).err==='email_taken','E-Mail schon vergeben (Großschreibung egal)');
  ok((await call({a:'login',email:mail,pw:'falsch-falsch'})).err==='bad_login','falsches Passwort');
  const l=await call({a:'login',email:mail,pw});ok(l.ok&&l.team.name==='Rhinos','Anmelden');
  const t=l.t,code=r.team.code;
  const p0=await call({a:'pull',code});ok(p0.ok&&p0.doc===null&&!('code' in p0.team),'Spieler sieht leeres Team, Code wird nicht zurückgegeben');
  ok((await call({a:'publish',doc:doc(1),base:0,schema:2})).status===401,'Veröffentlichen ohne Anmeldung');
  ok((await call({a:'publish',code,doc:doc(1),base:0,schema:2})).status===401,'Veröffentlichen nur mit Team-Code');
  const p1=await call({a:'publish',t,doc:doc(1),base:0,schema:2});ok(p1.ok&&p1.team.rev===1&&p1.team.by==='Alex','Veröffentlichen');
  const c1=await call({a:'publish',t,doc:doc(2),base:0,schema:2});ok(c1.status===409&&c1.err==='conflict'&&c1.team.rev===1,'veraltete Basis: Konflikt statt Überschreiben');
  ok((await call({a:'pull',code})).doc.off[0].name==='Spielzug 1','nach Konflikt steht der alte Stand');
  ok((await call({a:'publish',t,doc:doc(2),base:0,schema:2,force:true,seen:0})).err==='conflict','überschreiben nur des Stands, den man gesehen hat');
  ok((await call({a:'publish',t,doc:doc(2),base:0,schema:2,force:true,seen:1})).team.rev===2,'bewusst überschreiben');
  const o=await call({a:'publish',t,doc:doc(3),base:2,schema:1});ok(o.err==='old_app'&&o.need===2,'ältere App darf nicht veröffentlichen');
  ok((await call({a:'pull',code:code.toLowerCase().replace(/(.{5})/,'$1-')})).ok,'Code klein und mit Trennstrich');
  const evil=doc(4);evil.off[0].name='<img src=x onerror=alert(1)>"\';--';
  ok((await call({a:'publish',t,doc:evil,base:2,schema:2})).ok&&(await call({a:'pull',code})).doc.off[0].name===evil.off[0].name,'Sonderzeichen kommen unverändert zurück');
  ok((await call({a:'publish',t,doc:'text',base:3,schema:2})).err==='bad_doc','Playbook muss ein Objekt sein');
  const big=await call({a:'publish',t,doc:{x:'a'.repeat(1100000)},base:3,schema:2});ok(big.status===413,'zu großes Playbook');
  const vs=await call({a:'versions',t});ok(vs.versions.length===3&&vs.versions[0].rev===3,'Versionsliste');
  ok((await call({a:'version',t,rev:1})).doc.off[0].name==='Spielzug 1','alte Version abrufbar');
  for(let i=4;i<=24;i++)await call({a:'publish',t,doc:doc(i),base:i-1,schema:2});
  ok((await call({a:'versions',t})).versions.length===20,'höchstens 20 Versionen bleiben');
  const g1='a'.repeat(24),g2='b'.repeat(24);
  await call({a:'pull',code,dev:g1});await call({a:'pull',code,dev:g1});await call({a:'pull',code,dev:g2});await call({a:'pull',code,dev:'<kein hex>'});await call({a:'pull',code});
  let hd=await call({a:'head',t});ok(hd.devices.all===2&&hd.devices.on===2,'Zähler: zwei Geräte, beide aktuell, Wiederholung zählt nicht doppelt');
  ok(!('devices' in await call({a:'head',code})),'Spieler sehen den Zähler nicht');
  const pv=await call({a:'publish',t,doc:doc(25),base:24,schema:2});ok(pv.devices.all===2&&pv.devices.on===0,'nach dem Veröffentlichen ist noch kein Gerät aktuell');
  await call({a:'pull',code,dev:g1});hd=await call({a:'head',t});ok(hd.devices.on===1&&hd.devices.all===2,'ein Gerät hat die neue Version geladen');
  await call({a:'leave',code,dev:g2});ok((await call({a:'head',t})).devices.all===1,'Team verlassen nimmt das Gerät aus dem Zähler');
  const inv=await call({a:'invite',t});ok(inv.invite.length===12,'Einmal-Code für zweiten Trainer');
  const j=await call({a:'join',invite:inv.invite,email:'co@example.org',pw,name:'Kim'});ok(j.ok&&j.team.name==='Rhinos','zweiter Trainer tritt bei');
  ok((await call({a:'join',invite:inv.invite,email:'co2@example.org',pw,name:'Z'})).err==='bad_invite','Einmal-Code gilt nur einmal');
  ok((await call({a:'me',t})).coaches.join()==='Alex,Kim','Trainerliste');
  const pk=await call({a:'publish',t:j.t,doc:doc(99),base:25,schema:2});ok(pk.team.by==='Kim','zweiter Trainer veröffentlicht');
  ok((await call({a:'publish',t,doc:doc(100),base:25,schema:2})).err==='conflict','erster Trainer bekommt Konflikt mit Namen: '+pk.team.by);
  const nc=await call({a:'newcode',t});ok(nc.team.code!==code&&(await call({a:'pull',code})).err==='no_team'&&(await call({a:'pull',code:nc.team.code})).ok,'neuer Team-Code, alter gilt nicht mehr');
  const l2=await call({a:'login',email:mail,pw});
  ok((await call({a:'passwd',t,old:'falsch-falsch',new:'neues-passwort'})).err==='bad_login','Passwort ändern braucht das alte');
  ok((await call({a:'passwd',t,old:pw,new:'neues-passwort'})).ok&&(await call({a:'me',t:l2.t})).status===401&&(await call({a:'me',t})).ok,'Passwort ändern meldet andere Geräte ab');
  const cfg=fs.readFileSync(path.join(dir,'data','config.php'),'utf8'),admin=/'admin_key' => '(\w+)'/.exec(cfg)[1],key=/'invite_key' => '(\w+)'/.exec(cfg)[1];
  ok((await call({a:'reset',admin:'falsch',email:mail,new:'zurueckgesetzt'})).err==='bad_admin','Zurücksetzen nur mit Betreiber-Schlüssel');
  ok((await call({a:'reset',admin,email:mail,new:'zurueckgesetzt'})).ok&&(await call({a:'login',email:mail,pw:'zurueckgesetzt'})).ok,'Betreiber setzt Passwort zurück');
  ok((await call({a:'logout',t:j.t})).ok&&(await call({a:'me',t:j.t})).status===401,'Abmelden');
  for(const f of ['flagplaybook-data/playbook.sqlite','data/config.php','config.php','data/'+fs.readdirSync(path.join(dir,'data')).find(f=>/sqlite$/.test(f))])ok((await fetch(new URL(f,url))).status===404,f+' nicht abrufbar');
  // Anmeldung nur mit Schlüssel
  fs.writeFileSync(path.join(dir,'data','config.php'),cfg.replace("'signup' => 'open'","'signup' => 'key'"));
  ok((await (await fetch(url)).json()).signup==='key','Betreiber schließt die Anmeldung');
  ok((await call({a:'register',email:'neu@example.org',pw,name:'N',team:'N',invite:'FALSCH'})).err==='bad_invite','ohne Schlüssel kein Team');
  ok((await call({a:'register',email:'neu@example.org',pw,name:'N',team:'N',invite:key})).ok,'mit Schlüssel geht es');
  fs.writeFileSync(path.join(dir,'data','config.php'),cfg);
  // Löschen
  const la=await call({a:'login',email:mail,pw:'zurueckgesetzt'}),lk=await call({a:'login',email:'co@example.org',pw});
  ok((await call({a:'delete',t:la.t,pw:'falsch-falsch'})).err==='bad_login','Löschen braucht das Passwort');
  const d1=await call({a:'delete',t:la.t,pw:'zurueckgesetzt'});ok(d1.ok&&!d1.team_deleted&&(await call({a:'pull',code:nc.team.code})).ok,'ein Trainer geht, das Team bleibt');
  const d2=await call({a:'delete',t:lk.t,pw});ok(d2.team_deleted&&(await call({a:'pull',code:nc.team.code})).err==='no_team','letzter Trainer geht, Team und Playbook sind weg');
  // Grenzen
  let n=0,last;for(let i=0;i<8;i++){last=await call({a:'register',email:'m'+i+'@example.org',pw,name:'M',team:'M'+i});if(last.ok)n++;}
  ok(n===4&&last.status===429,'höchstens 5 neue Teams pro Tag und Anschluss (eines gab es schon)');
  ok((await call({a:'register',email:'nul@example.org',pw:'mit\u0000null-zeichen',name:'N',team:'N'})).status<=500&&(await call({a:'me',t:'x'.repeat(64)})).status===401,'ungewöhnliche Eingaben geben eine geordnete Antwort');
  let s;for(let i=0;i<25;i++)s=await call({a:'login',email:'x'+i+'@example.org',pw:'falsch-falsch'});ok(s.status===429,'viele Fehlversuche werden gebremst');
  let g;for(let i=0;i<32;i++)g=await call({a:'pull',code:'ZZZZZZZZ'+String(i).padStart(2,'0')});ok(g.status===429,'Raten von Team-Codes wird gebremst');
 }finally{if(php)php.kill();if(dir)fs.rmSync(dir,{recursive:true,force:true});}
 console.log(bad?bad+' Fehler':'Alles in Ordnung');process.exit(bad?1:0);
})().catch(e=>{console.error(e);if(php)php.kill();process.exit(1)});
