'use strict';
const space = 2 ** 32;

function address(n) {
  return [24,16,8,0].map(bits => Math.floor(n / 2 ** bits) % 256).join('.');
}

function network(value) {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(value.trim());
  if (!match) throw Error('Δώσε δίκτυο σε μορφή IPv4/CIDR, π.χ. 192.168.10.0/24.');
  const parts = match[1].split('.');
  const prefix = Number(match[2]);
  if (parts.some(x => Number(x)>255 || String(Number(x))!==x) ||
      prefix>30 || String(prefix)!==match[2]) throw Error('Έλεγξε τη διεύθυνση και το πρόθεμα /0 έως /30.');
  const start = parts.reduce((n,x) => n*256 + Number(x),0);
  const size = 2 ** (32-prefix);
  if (start % size) throw Error('Η σωστή αρχή είναι '+address(start-start%size)+'/'+prefix+'.');
  return {start,size};
}

// Requests count endpoints. Each LAN also needs a gateway, network and broadcast.
function plan({cidr,requests}) {
  const {start,size} = network(cidr);
  if (!Array.isArray(requests) || !requests.length || requests.length>64)
    throw Error('Χρειάζονται 1 έως 64 ομάδες.');
  const seen = new Set();
  const blocks = requests.map(({name,count}) => {
    const label = name.trim().normalize('NFC');
    const key = label.toLowerCase();
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]{0,39}$/u.test(label) || seen.has(key))
      throw Error('Δώσε διαφορετικά ονόματα έως 40 χαρακτήρες που ξεκινούν με γράμμα ή αριθμό.');
    seen.add(key);
    if (!Number.isInteger(count) || count<1 || count>space-3)
      throw Error(label+' · Δώσε θετικό ακέραιο πλήθος συσκευών έως 4294967293.');
    const length = 2 ** Math.ceil(Math.log2(count+3));
    return {name:label,count,length};
  }).sort((a,b)=>b.length-a.length);
  const used = blocks.reduce((sum,b)=>sum+b.length,0);
  if (used>size) throw Error('Απαιτούνται '+used+' διευθύνσεις. Διαθέσιμες '+size+'. Λείπουν '+(used-size)+'.');

  // Every earlier length is a multiple of the next length, preserving alignment.
  let cursor = start;
  const subnets = blocks.map(({name,count,length})=>{
    const base = cursor;
    cursor += length;
    return {name,count,length,cidr:address(base)+'/'+(32-Math.log2(length)),
      mask:address(space-length),gateway:address(base+1),first:address(base+2),
      last:address(cursor-2),broadcast:address(cursor-1),spare:length-3-count};
  });
  const free = [];
  while (cursor<start+size) {
    let length = 4;
    while (cursor%(2*length)===0 && cursor+2*length<=start+size) length*=2;
    free.push(address(cursor)+'/'+(32-Math.log2(length)));
    cursor+=length;
  }
  return {size,used,free,subnets};
}

if (typeof module!=='undefined') module.exports={plan};
