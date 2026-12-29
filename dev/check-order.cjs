// Controle laadvolgorde van public/app/: vindt top-level code die een naam uit een later bestand gebruikt.
// Vereist acorn en acorn-walk (npm i -D acorn acorn-walk). Uitvoeren: node dev/check-order.cjs
// Vindt top-level code die een functie of const gebruikt die pas in een later bestand wordt gedeclareerd.
const acorn = require('acorn'), walk = require('acorn-walk'), fs = require('fs')
const files = fs.readdirSync(require('path').join(__dirname, '..', 'public', 'app')).sort()
const declIn = {}
const asts = files.map((f, i) => {
  const ast = acorn.parse(fs.readFileSync(require('path').join(__dirname, '..', 'public', 'app', f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script', locations: true })
  for (const n of ast.body) {
    if (n.type === 'FunctionDeclaration') declIn[n.id.name] = i
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.type === 'Identifier') declIn[d.id.name] = i
    if (n.type === 'ClassDeclaration') declIn[n.id.name] = i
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
console.log('klaar')
