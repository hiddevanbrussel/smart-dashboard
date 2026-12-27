'use strict'
// Bouwt public/icons.js uit Lucide (https://lucide.dev, ISC-licentie).
// Vereist eenmalig: npm install (lucide-static staat in devDependencies).
const fs = require('node:fs')
const path = require('node:path')
const dir = path.join(__dirname, '..', 'node_modules', 'lucide-static', 'icons')
if (!fs.existsSync(dir)) { console.error('lucide-static ontbreekt: voer eerst npm install uit'); process.exit(1) }

// Naam in de app → Lucide-icoon
const map = {
  home: 'house', bulb: 'lamp-ceiling', settings: 'settings', arrow: 'chevron-right', back: 'arrow-left',
  moon: 'moon', sun: 'sun', map: 'map', chart: 'chart-column', clock: 'alarm-clock', more: 'ellipsis',
  check: 'check', close: 'x', play: 'play', pause: 'pause', stop: 'square', fan: 'fan', drop: 'droplet',
  wrench: 'wrench', link: 'unplug', lock: 'lock', refresh: 'refresh-cw', thermo: 'thermometer',
  vacuum: 'robot-vacuum', bolt: 'zap', plug: 'plug', flame: 'flame', sliders: 'sliders-horizontal', power: 'power', bell: 'bell', dock: 'battery-charging',
  calendar: 'calendar', school: 'graduation-cap', bag: 'backpack', doctor: 'stethoscope', sport: 'dumbbell', music: 'music', cake: 'cake', plane: 'plane', work: 'briefcase', package: 'package', trophy: 'trophy', chevl: 'chevron-left', pencil: 'pencil', up: 'chevron-up', down: 'chevron-down', plus: 'plus', search: 'search', speaker: 'speaker', listmusic: 'list-music', star: 'star', trash: 'trash-2', grip: 'grip-vertical'
}
const custom = {}
const head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
const icons = {}
for (const [name, file] of Object.entries(map)) {
  const src = fs.readFileSync(path.join(dir, file + '.svg'), 'utf8')
  const inner = src.replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s*\n\s*/g, '')
  icons[name] = head + inner + '</svg>'
}
for (const [name, inner] of Object.entries(custom)) icons[name] = head + inner + '</svg>'
const version = require(path.join(dir, '..', 'package.json')).version
fs.writeFileSync(path.join(__dirname, '..', 'public', 'icons.js'), '// Iconen: Lucide v' + version + ' (ISC, https://lucide.dev) Gegenereerd door dev/make-icons.cjs\nconst icons=' + JSON.stringify(icons) + '\n')
console.log(Object.keys(icons).length + ' iconen geschreven')
