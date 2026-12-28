const assert=require('node:assert/strict')
const event=new Function(require('fs').readFileSync(__dirname+'/../public/club.js','utf8')+';return teamEvent')()
const a={id:'match',team:'A',phase:'live',us:1,them:1}
for(const [change,expected] of [[{us:2},'goal'],[{them:2},'show'],[{},'show'],[{us:0},'show'],[{us:2,id:'other'},'show'],[{us:2,team:'B'},'show'],[{phase:'off'},'hide'],[{phase:'final'},'show'],[{phase:'final',them:2},'show'],[{phase:'final',us:2},'show'],[{phase:'final',won:true},'show'],[{phase:'final',won:false,us:2},'show'],[{us:2,fresh:false},'show']])assert.equal(event(a,{...a,...change}),expected)
assert.equal(event(null,a),'show')
assert.equal(event(a,null),'hide')
assert.equal(event({...a,phase:'final'},{...a,phase:'final',us:3}),'show')
console.log('16 checks OK')
