'use strict';
// All address arithmetic stays in BigInt. JSON uses decimal strings for IPv6.
function ensure(ok, message) {
  if (!ok) throw new Error(message);
}
function formatIP(n, bits) {
  if (bits === 32) return [24n,16n,8n,0n].map(b => (n >> b) & 255n).join('.');
  const groups = n.toString(16).padStart(32,'0').match(/.{4}/g).map(x => parseInt(x,16).toString(16));
  let start = -1, longest = 1;
  for (let i=0; i<8;) {
    if (groups[i] !== '0') { i++; continue; }
    const a = i;
    while (groups[i] === '0') i++;
    if (i-a > longest) { start=a; longest=i-a; }
  }
  return start<0 ? groups.join(':') :
    groups.slice(0,start).join(':')+'::'+groups.slice(start+longest).join(':');
}

function parseCIDR(value) {
  const err = 'Μη έγκυρο δίκτυο. Δώσε IPv4 ή IPv6 με πρόθεμα CIDR.';
  ensure(typeof value==='string' && value.length<=60,err);
  const match = /^([0-9a-fA-F:.]+)\/(0|[1-9]\d{0,2})$/.exec(value.trim());
  ensure(match,err);
  const ip=match[1], prefix=Number(match[2]), bits=ip.includes(':')?128:32;
  ensure(prefix<=bits,err);
  let base;
  if (bits===32) {
    const octets=ip.split('.');
    ensure(octets.length===4 && octets.every(x=>/^(0|[1-9]\d{0,2})$/.test(x) && +x<256),err);
    base=octets.reduce((n,x)=>n*256n+BigInt(x),0n);
  } else {
    const halves=ip.split('::'), groups=s=>s?s.split(':'):[];
    const left=groups(halves[0]), right=groups(halves[1]);
    const gap=8-left.length-right.length;
    ensure(halves.length===1 ? gap===0 : halves.length===2 && gap>0,err);
    const all=[...left,...Array(gap).fill('0'),...right];
    ensure(all.every(x=>/^[0-9a-f]{1,4}$/i.test(x)),err);
    base=BigInt('0x'+all.map(x=>x.padStart(4,'0')).join(''));
  }
  const size=1n<<BigInt(bits-prefix);
  ensure(base%size===0n,'Σωστή αρχή δικτύου: '+formatIP(base-base%size,bits)+'/'+prefix);
  return {base,size,bits,prefix};
}

function plan({cidr,requests,growth=0,reserved=[],strategy='best'}) {
  const root=parseCIDR(cidr), {bits,base,size}=root, v6=bits===128;
  const ip=n=>formatIP(n,bits), exact=n=>v6?String(n):Number(n);
  const label=b=>ip(b.base)+'/'+(bits-b.size.toString(2).length+1);
  const order=(a,b)=>a.base<b.base?-1:a.base>b.base?1:0;
  ensure(root.prefix<=(v6?64:30),v6?'Για LAN IPv6 χρειάζεται /64 ή μεγαλύτερο δίκτυο.':'Για LAN IPv4 χρειάζεται /30 ή μεγαλύτερο δίκτυο.');
  ensure(Number.isInteger(growth) && growth>=0 && growth<=500,'Αύξηση από 0 έως 500% σε ακέραια βήματα.');
  ensure(['best','first'].includes(strategy),'Άγνωστη μέθοδος.');
  ensure(Array.isArray(requests) && requests.length && requests.length<=64,'Χρειάζονται 1 έως 64 ομάδες.');
  ensure(Array.isArray(reserved) && reserved.length<=32,'Επιτρέπονται έως 32 δεσμεύσεις.');
  const taken=reserved.map(parseCIDR).sort(order);
  let blocked=0n;
  taken.forEach((b,i)=>{
    ensure(b.bits===bits && b.base>=base && b.base+b.size<=base+size,'Δέσμευση εκτός του αρχικού δικτύου ή διαφορετική έκδοση IP.');
    const prev=taken[i-1];
    if (prev) ensure(prev.base+prev.size<=b.base,'Επικάλυψη: '+label(prev)+' και '+label(b));
    blocked+=b.size;
  });
  const names=new Set(), ids=new Set();
  const jobs=requests.map(({name,count,vlan},i)=>{
    ensure(typeof name==='string','Συμπλήρωσε όνομα.');
    name=name.trim().normalize('NFC');
    const key=name.toLowerCase();
    ensure(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]{0,39}$/u.test(name) && !names.has(key),'Δώσε μοναδικά ονόματα έως 40 χαρακτήρες που ξεκινούν με γράμμα ή αριθμό.');
    names.add(key);
    if (vlan===undefined) vlan=(i+1)*10;
    ensure(Number.isInteger(vlan) && vlan>=1 && vlan<=4094 && !ids.has(vlan),'Κάθε VLAN χρειάζεται διαφορετικό ID από 1 έως 4094.');
    ids.add(vlan);
    ensure(Number.isInteger(count) && count>0 && count<=4294967293,'Δώσε θετικό ακέραιο πλήθος συσκευών έως 4294967293.');
    const target=Math.ceil(count*(100+growth)/100);
    const length=v6?1n<<64n:1n<<BigInt((target+2).toString(2).length);
    return {name,count,vlan,target,length};
  }).sort((a,b)=>Number(b.length-a.length));

  // Subtract reservations by splitting only the blocks that contain them.
  const pool=[];
  function carve(b,holes) {
    if (!holes.length) { pool.push(b); return; }
    if (holes[0].size===b.size) return;
    const half=b.size/2n, mid=b.base+half;
    carve({base:b.base,size:half},holes.filter(x=>x.base<mid));
    carve({base:mid,size:half},holes.filter(x=>x.base>=mid));
  }
  carve({...root},taken);
  const used=jobs.reduce((a,j)=>a+j.length,0n);
  if (used+blocked>size) throw Error('Λείπουν '+(used+blocked-size)+' διευθύνσεις. Αύξησε το αρχικό δίκτυο ή μείωσε τις ανάγκες.');
  const subnets=jobs.map(({length,...job})=>{
    let pick=-1;
    pool.forEach((b,i)=>{
      if (b.size<length) return;
      if (pick<0 || (strategy==='best' && b.size!==pool[pick].size ?
          b.size<pool[pick].size : b.base<pool[pick].base)) pick=i;
    });
    ensure(pick>=0,'Δεν υπάρχει ενιαίο ευθυγραμμισμένο τμήμα για την ομάδα '+job.name+'. Έλεγξε τις δεσμεύσεις.');
    const b=pool.splice(pick,1)[0];
    while (b.size>length) {
      b.size/=2n;
      pool.push({base:b.base+b.size,size:b.size});
    }
    const end=b.base+length-1n;
    return {...job,cidr:label(b),length:exact(length),gateway:ip(b.base+1n),
      first:ip(b.base+2n),last:ip(v6?end:end-1n),broadcast:v6?null:ip(end),
      mask:v6?'/64':ip((1n<<32n)-length),spare:exact(length-(v6?2n:3n)-BigInt(job.target))};
  });
  pool.sort(order);
  return {cidr:label(root),version:v6?6:4,growth,strategy,size:exact(size),used:exact(used),
    blocked:exact(blocked),remaining:exact(size-used-blocked),reserved:taken.map(label),
    largest:exact(pool.reduce((n,b)=>n>b.size?n:b.size,0n)),free:pool.map(label),subnets};
}
if (typeof module!=='undefined') module.exports={plan,parseCIDR,formatIP};
