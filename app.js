'use strict';
const $=id=>document.getElementById(id);
const api=document.documentElement.dataset.storage==='sqlite';
const palette=['#43d2b0','#68adff','#c4a0ff','#ffbd69','#eb8199','#82dcec'];
const color=i=>palette[i%palette.length];
const storeKey='subnetlab.scenarios.v2';
let tab='list', chosen=10, result, input, scenarios=[];
const example={cidr:'192.168.10.0/24',growth:0,reserved:[],strategy:'best',
  requests:['Εργαστήριο','Γραφεία','Επισκέπτες','Εκτυπωτές'].map((name,i)=>({name,count:[90,40,18,8][i],vlan:10*(i+1)}))};
function row({name='',count=1,vlan}){
  const el=document.createElement('div');
  el.className='row';
  el.innerHTML='<input aria-label="Ομάδα" maxlength="40"><input aria-label="Συσκευές" type="number" min="1"><input aria-label="VLAN" type="number" min="1" max="4094"><button aria-label="Αφαίρεση ομάδας">×</button>';
  [name,count,vlan].forEach((v,i)=>el.children[i].value=v);
  el.lastChild.onclick=()=>{el.remove();update()};
  $('rows').append(el);
  return el;
}
function apply(data){
  for(const key of ['cidr','growth','strategy']) $(key).value=data[key];
  $('reserved').value=data.reserved.join('\n');
  $('rows').replaceChildren();
  data.requests.forEach(row);
  chosen=data.requests[0].vlan;
  update();
}
function read(){
  return {cidr:$('cidr').value.trim(),growth:$('growth').valueAsNumber,strategy:$('strategy').value,
    reserved:$('reserved').value.trim().split(/[\s,]+/).filter(Boolean),
    requests:Array.from($('rows').children,({children:c})=>({name:c[0].value.trim(),count:c[1].valueAsNumber,vlan:c[2].valueAsNumber}))};
}
function update(){
  input=read();
  const v6=input.cidr.includes(':');
  $('v4').classList.toggle('active',!v6);
  $('v6').classList.toggle('active',v6);
  $('hint').textContent=(v6?'Ένα /64 ανά VLAN. ':'Δίκτυο, πύλη και broadcast δεσμεύουν 3 IP. ')+
    (input.strategy==='best'?'Επιλογή μικρότερου διαθέσιμου τμήματος που χωρά την ομάδα.':'Επιλογή πρώτου τμήματος με αρκετό χώρο.');
  $('add').disabled=input.requests.length>=64;
  $('comparison').replaceChildren();
  $('notice').textContent='';
  try{result=plan(input)}catch(e){result=null;$('error').textContent=e.message}
  $('valid').hidden=!result;
  $('error').hidden=!!result;
  for(const id of ['csv','json','pdf','save','compare']) $(id).disabled=!result;
  if(!result)return;
  if(!result.subnets.some(s=>s.vlan===chosen))chosen=result.subnets[0].vlan;
  draw();
}
const sum=(r,key)=>r.subnets.reduce((n,s)=>n+s[key],0);
const availableLANs=r=>r.free.reduce((total,x)=>total+parseCIDR(x).size/(1n<<64n),0n);
const freeLabel=r=>r.version===6?String(availableLANs(r))+' × /64':String(r.remaining);
const largest=r=>r.free.find(c=>parseCIDR(c).size===BigInt(r.largest))||'—';
function draw(){
  const r=result, v6=r.version===6, ss=r.subnets;
  $('family').textContent='IPv'+r.version+'   /   '+(v6?'LAN · /64':'VLSM')+'   ·   '+ss.length+' VLAN';
  $('network').textContent=r.cidr;
  const pct=(Number(r.used)+Number(r.blocked))*100/Number(r.size);
  $('ratio').textContent=(pct<0.1?'<0,1':pct>99.9&&BigInt(r.remaining)>0n?'>99,9':+pct.toFixed(1))+'%';
  $('ratio').title='Κατανομή μαζί με τις δεσμεύσεις';
  $('bar').replaceChildren();$('legend').replaceChildren();
  function segment(name,length,shade,vlan){
    if(!BigInt(length))return;
    const desc=name+' · '+(v6 && vlan?'/64':v6 && !vlan?Number(length).toExponential(2)+' IP':length);
    for(const id of ['bar','legend']){
      const b=document.createElement('button');
      b.title=desc;b.setAttribute('aria-label',desc);
      if(id==='bar'){b.style.flex=Number(length)/Number(r.size)*100000+' 1 0%';b.style.background=shade}
      else {b.innerHTML='<i style="background:'+shade+'"></i>';b.append(desc)}
      b.onclick=()=>{if(vlan){chosen=vlan;tab='list'}else tab='spaceTab';draw()};
      $(id).append(b);
    }
  }
  ss.forEach((s,i)=>segment(s.name,s.length,color(i),s.vlan));
  segment('Δέσμευση',r.blocked,'#fb8585');segment('Ελεύθερα',r.remaining,'#7494ab');
  $('stats').innerHTML=[['Συσκευές',sum(r,'count')],['Με αύξηση',sum(r,'target')],
    [v6?'LAN /64':'IP ομάδων',v6?ss.length:r.used],[v6?'Ελεύθερα /64':'Ελεύθερες IP',v6?String(availableLANs(r)):r.remaining]]
    .map(([k,v])=>'<div><small>'+k+'</small><b title="'+v+'">'+(String(v).length>10?Number(v).toExponential(2):v)+'</b></div>').join('');
  for(const id of ['list','graph','spaceTab'])$(id).classList.toggle('active',tab===id);
  // Only planner-validated labels, numbers and canonical CIDRs enter these templates.
  const dot=i=>'<i style="background:'+color(i)+'"></i>';
  const selected=s=>s.vlan===chosen?'selected':'';
  const panel=$('panel');
  if(tab==='list'){
    panel.innerHTML='<table><thead><tr><th>Ομάδα</th><th>VLAN</th><th>Δίκτυο</th><th>Τώρα → Στόχος</th><th>Εφεδρεία</th></tr></thead><tbody>'+
      ss.map((s,i)=>'<tr class="'+selected(s)+'"><td><button data-id="'+s.vlan+'">'+dot(i)+s.name+'</button></td><td>'+s.vlan+'</td><td>'+s.cidr+'</td><td>'+s.count+' → '+s.target+'</td><td>'+s.spare+'</td></tr>').join('')+'</tbody></table>';
  }else if(tab==='graph'){
    panel.innerHTML='<div class="tree"><div class="root">'+r.cidr+'</div><div class="branches">'+
      ss.map((s,i)=>'<button data-id="'+s.vlan+'" class="node '+selected(s)+'">'+dot(i)+s.name+'<small>VLAN '+s.vlan+' · '+s.target+' συσκ.</small><small>'+s.cidr+'</small></button>').join('')+'</div></div><small>Λογική τοπολογία αστέρα. Επίλεξε ομάδα για στοιχεία διευθυνσιοδότησης.</small>';
  }else{
    panel.innerHTML='<p>Μεγαλύτερο ελεύθερο δίκτυο · '+largest(r)+'</p><p>Δεσμευμένα · '+(r.reserved.join(', ')||'—')+'</p><p>Ελεύθερα · '+(r.free.join(', ')||'—')+'</p>';
  }
  panel.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{chosen=+b.dataset.id;draw()});
  const s=ss.find(x=>x.vlan===chosen);
  $('detail').innerHTML='<b>'+s.name+' · VLAN '+s.vlan+'</b>'+
    [['Πύλη',s.gateway],[v6?'Πρόθεμα':'Μάσκα',s.mask],['Πρώτη συσκευή',s.first],['Τελευταία διαθέσιμη',s.last],
     ['Broadcast',s.broadcast||'Δεν υπάρχει στο IPv6'],['Στόχος',s.target+' συσκευές (+'+r.growth+'%)']]
    .map(([k,v])=>'<div><small>'+k+'</small><code>'+v+'</code></div>').join('');
}
function download(ext,body){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([body],{type:ext==='json'?'application/json':'text/csv;charset=utf-8'}));
  a.download='subnetlab.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('csv').onclick=()=>download('csv','\uFEFF'+[Object.keys(result.subnets[0]),...result.subnets.map(Object.values)].map(cols=>cols.join(',')).join('\r\n'));
$('json').onclick=()=>download('json',JSON.stringify({input,result},null,2));
$('pdf').onclick=()=>{
  const r=result;
  $('report').innerHTML='<h1>SubnetLab 2.0 · IPv'+r.version+'</h1><h2></h2><p>'+new Date().toLocaleString('el-GR')+' · '+r.cidr+' · '+r.strategy+' fit · Αύξηση '+r.growth+'%</p>'+
    '<p>Συσκευές '+sum(r,'count')+' → '+sum(r,'target')+' · IP ομάδων '+r.used+' · Δεσμευμένες '+r.blocked+' · Ελεύθερες '+r.remaining+'</p>'+
    '<p>Δεσμεύσεις · '+(r.reserved.join(', ')||'—')+'</p>'+
    r.subnets.map(s=>'<article><b>'+s.name+' · VLAN '+s.vlan+' · '+s.cidr+'</b><p>Συσκευές '+s.count+' → '+s.target+' · Εφεδρεία '+s.spare+'</p><p>Μάσκα '+s.mask+' · Πύλη '+s.gateway+' · Broadcast '+(s.broadcast||'—')+'</p><p>Εύρος '+s.first+' – '+s.last+'</p></article>').join('')+
    '<p>Ελεύθερα δίκτυα · '+(r.free.join(', ')||'—')+'</p>';
  $('report').querySelector('h2').textContent=$('name').value;
  window.print();
};
async function request(path,method='GET',body){
  const res=await fetch('/api/scenarios'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!res.ok)throw Error('Σφάλμα αποθήκευσης API · '+res.status);
  return res.json();
}
function options(){
  $('saved').replaceChildren(new Option('Επιλογή σεναρίου',''));
  scenarios.forEach(s=>$('saved').add(new Option(s.name+' · '+s.input.cidr,s.id)));
}
function selectedScenario(){
  const s=scenarios.find(x=>String(x.id)===$('saved').value);
  if(!s)throw Error('Επίλεξε ένα αποθηκευμένο σενάριο.');
  return s;
}
async function action(fn){
  try{await fn()}catch(e){$('notice').textContent=e.message}
}
$('save').onclick=()=>action(async()=>{
  const name=$('name').value.trim();
  if(!name)throw Error('Δώσε όνομα για το νέο σενάριο.');
  const item=api?await request('','POST',{name,input}):{id:crypto.randomUUID(),name,input};
  const next=[item,...scenarios];
  if(!api)localStorage.setItem(storeKey,JSON.stringify(next));
  scenarios=next;options();$('saved').value=item.id;$('notice').textContent='Αποθηκεύτηκε · '+name;
});
$('load').onclick=()=>action(()=>{
  const s=selectedScenario();plan(s.input);apply(s.input);$('name').value=s.name;
});
$('remove').onclick=()=>action(async()=>{
  const s=selectedScenario();
  if(!confirm('Διαγραφή σεναρίου «'+s.name+'»;'))return;
  const next=scenarios.filter(x=>x!==s);
  if(api)await request('/'+s.id,'DELETE');else localStorage.setItem(storeKey,JSON.stringify(next));
  scenarios=next;options();$('comparison').replaceChildren();$('notice').textContent='Το σενάριο διαγράφηκε.';
});
$('saved').onchange=()=>{$('comparison').replaceChildren();$('notice').textContent=''};
$('compare').onclick=()=>action(()=>{
  const s=selectedScenario(), a=plan(s.input),b=result;
  const rows=[['Δίκτυο',a.cidr,b.cidr],['Αύξηση',a.growth+'%',b.growth+'%'],['Στόχος',sum(a,'target'),sum(b,'target')],
    ['Μέθοδος',a.strategy,b.strategy],['VLAN',a.subnets.length,b.subnets.length],['Ελεύθερα',freeLabel(a),freeLabel(b)],['Μεγαλύτερο τμήμα',largest(a),largest(b)]];
  const box=$('comparison');box.innerHTML='<b></b><div class="scroll"><table><tr><th>Μέγεθος</th><th>Αποθηκευμένο</th><th>Τρέχον</th></tr>'+
    rows.map(line=>'<tr>'+line.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table></div>';
  box.firstChild.textContent=s.name+' → Τρέχον πλάνο';
});
for(const id of ['list','graph','spaceTab'])$(id).onclick=()=>{tab=id;draw()};
for(const id of ['v4','v6'])$(id).onclick=()=>{
  if($(id).classList.contains('active'))return;
  if($('reserved').value.trim()&&!confirm('Η αλλαγή έκδοσης θα καθαρίσει τις δεσμεύσεις. Συνέχεια;'))return;
  $('cidr').value=id==='v4'?example.cidr:'2001:db8:10::/56';$('reserved').value='';update();
};
$('add').onclick=()=>{
  const used=new Set(input.requests.map(s=>s.vlan));
  let vlan=10;while(used.has(vlan))vlan+=10;
  row({name:'VLAN '+vlan,vlan}).firstChild.focus();update();
};
$('reset').onclick=()=>{tab='list';$('name').value='';apply(example)};
document.querySelector('aside').oninput=update;
$('mode').textContent=api?'FastAPI · SQLite':'Τοπική χρήση';
$('scope').textContent=api?'Στην τοπική βάση SQLite':'Σε αυτόν τον browser';
apply(example);
action(async()=>{
  scenarios=api?await request(''):JSON.parse(localStorage.getItem(storeKey)||'[]');
  options();
});
