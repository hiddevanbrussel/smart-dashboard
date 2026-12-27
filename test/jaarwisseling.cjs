const assert=require('node:assert/strict')
const phase=new Function(require('fs').readFileSync(__dirname+'/../public/jaarwisseling.js','utf8')+';return newYearPhase')()
for(const year of [2027,2028,2029]){
 const f=s=>phase(new Date(year,0,1,0,0,s))
 for(const [s,name] of [[-21601,'off'],[-21600,'eve'],[-1,'eve'],[0,'finale'],[299,'finale'],[300,'fade'],[3599,'fade'],[3600,'greeting'],[86400,'off']])assert.equal(f(s).stage,name)
 assert.equal(f(-3601).label,'')
 assert.equal(f(-10).label,year+' over 00:10')
 assert.equal(f(0).label,'Gelukkig '+year+'!')
}
console.log('36 checks OK')
