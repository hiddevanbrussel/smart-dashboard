const assert=require('node:assert/strict')
const {select,preferences,keys}=require('../public/filters.js')
const make=(category,value,room='K',name=category)=>({category,value,room,name})
const devices=[make('lights',true,'K','Eettafel'),make('lights',false,'K','Pui'),make('lights',true,'W'),make('media',false),make('climate',19,'W'),make('climate',20.5)]
const status=(options,k)=>select(devices,options).chips.find(c=>c.key===k)?.status
assert.equal(status({},'climate'),'19–20,5°')
assert.equal(status({room:'K'},'climate'),'20,5°')
assert.equal(status({},'lights'),'2 aan')
assert.equal(status({room:'K'},'lights'),'1 aan')
assert.equal(status({room:'W'},'media'),undefined)
assert.equal(select(devices,{room:'K',category:'lights',query:'pui'}).items.length,1)
assert.equal(select(devices,{room:'K',category:'lights',query:'muziek'}).items.length,0)
assert.equal(select(devices,{room:'W',category:'media'}).active,'')
assert.equal(select(devices,{category:'lights',prefs:{hidden:['lights']}}).active,'')
assert.equal(select(devices,{prefs:{hidden:keys}}).items.length,6)
assert.equal(select(devices,{prefs:{order:['media']}}).chips[0].key,'media')
assert.equal(preferences({order:['media','media','bad']}).order.length,9)
devices[1].value=true
assert.equal(status({room:'K'},'lights'),'2 aan')
for(const [type,v,expected] of [['security',null,'Onbekend'],['covers',0,'1 gesloten'],['cameras',true,'1 online'],['appliances',true,'1 actief'],['switches',false,'0 aan'],['vacuum',false,'0 actief']]){
 assert.equal(select([make(type,v)]).chips[0].status,expected)
}
console.log('18 controles geslaagd')
