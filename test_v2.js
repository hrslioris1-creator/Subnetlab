const {test}=require('node:test');
const assert=require('node:assert/strict');
const {plan}=require('./planner');
const data=require('./example.json');
const one={cidr:'10.0.0.0/24',requests:[{name:'Office',count:10,vlan:4094}]};
test('IPv6 exact sizing and formatting',()=>{
  const r=plan({...data,cidr:'2001:0db8:0:0::/62'});
  assert.equal(r.remaining,'0');
  assert.equal(r.subnets[3].cidr,'2001:db8:0:3::/64');
  assert.equal(r.subnets[0].broadcast,null);
  assert.equal(r.subnets[0].last,'2001:db8::ffff:ffff:ffff:ffff');
  assert.equal(plan({...one,cidr:'::/0'}).size,String(2n**128n));
});
test('invalid inputs',()=>{
  for(const cidr of ['2001:::1/64','::1/64','::/65','1::2::/32','00001::/16'])
    assert.throws(()=>plan({...one,cidr}));
  for(const vlan of [0,4095,2.1])assert.throws(()=>plan({...one,requests:[{name:'A',count:1,vlan}]}));
  assert.throws(()=>plan({...one,requests:[...one.requests,{name:'B',count:1,vlan:4094}]}),/VLAN/);
  assert.throws(()=>plan({...one,growth:501}));
});
test('growth crosses power of two',()=>{
  assert.equal(plan({...one,growth:30}).used,16);
  assert.equal(plan({...one,growth:31}).used,32);
  assert.equal(plan({...data,growth:20}).subnets.reduce((n,s)=>n+s.target,0),188);
});
test('reject overlap, outside parent, fragments and mixed versions',()=>{
  for(const reserved of [['10.0.0.0/26','10.0.0.16/28'],['10.0.1.0/24'],['::/64']])
    assert.throws(()=>plan({...one,reserved}));
  assert.throws(()=>plan({...one,cidr:'10.0.0.0/27',reserved:['10.0.0.0/32','10.0.0.16/32']}),/ενιαίο/);
});
test('best fit preserves a contiguous /25',()=>{
  const input={...one,reserved:['10.0.0.128/26']};
  assert.equal(plan(input).largest,128);
  assert.equal(plan({...input,strategy:'first'}).largest,64);
});
test('IPv6 reservations exclude full LANs even for a single reserved address',()=>{
  const r=plan({...one,cidr:'2001:db8::/63',reserved:['2001:db8::1/128']});
  assert.equal(r.subnets[0].cidr,'2001:db8:0:1::/64');
  assert.equal(BigInt(r.remaining),2n**64n-1n);
});
