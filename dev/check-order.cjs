// Controle laadvolgorde van public/app/: vindt top-level code die een naam uit een later bestand gebruikt.
// Vereist acorn en acorn-walk (npm i -D acorn acorn-walk). Uitvoeren: node dev/check-order.cjs
// Vindt top-level code die een functie of const gebruikt die pas in een later bestand wordt gedeclareerd.
const acorn = require('acorn'), walk = require('acorn-walk'), fs = require('fs')
const files = fs.readdirSync(require('path').join(__dirname, '..', 'public', 'app')).sort()
const declIn = {}, dup = []
const asts = files.map((f, i) => {
  const ast = acorn.parse(fs.readFileSync(require('path').join(__dirname, '..', 'public', 'app', f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script', locations: true })
  for (const n of ast.body) {
    const add = name => { if (declIn[name] !== undefined) dup.push(name + ' in ' + files[declIn[name]] + ' en ' + f); declIn[name] = i }
    if (n.type === 'FunctionDeclaration') add(n.id.name)
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.type === 'Identifier') add(d.id.name)
    if (n.type === 'ClassDeclaration') add(n.id.name)
  }
  return ast
})
// Alleen code die direct bij het laden draait: top-level statements, maar niet binnen functies.
asts.forEach((ast, i) => {
  for (const n of ast.body) {
    if (n.type === 'FunctionDeclaration') continue
    walk.recursive(n, null, {
      Function() {}, // niet de functie in
      ArrowFunctionExpression() {},
      FunctionExpression() {},
      Identifier(id) { const j = declIn[id.name]; if (j !== undefined && j > i) console.log(files[i] + ':' + id.loc.start.line, id.name, '→ in', files[j]) }
    })
  }
})
// Twee bestanden met dezelfde naam: de laatste wint stil (functies) of het laden faalt (const). Altijd een fout.
for (const d of dup) console.log('dubbele naam:', d)
console.log(dup.length ? 'FOUT' : 'klaar')
if (dup.length) process.exitCode = 1
