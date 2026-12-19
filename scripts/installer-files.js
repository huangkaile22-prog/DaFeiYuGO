'use strict';
// Generate exact uninstall paths from the package, never recurse into user directories.
const fs = require('node:fs');
const path = require('node:path');
const [root, output] = process.argv.slice(2);
const lines = [];
function visit(dir) {
  for (const ent of fs.readdirSync(path.join(root, dir), {withFileTypes:true})) {
    const name = path.join(dir, ent.name);
    if (/["$\r\n]/.test(name) || ent.isSymbolicLink() || /\.cmd$/i.test(name)) throw Error(name);
    if (ent.isDirectory()) visit(name);
    lines.push((ent.isDirectory() ? 'RMDir' : 'Delete') + ' "$INSTDIR\\' + name + '"');
  }
}
visit('');
fs.writeFileSync(output, '\uFEFF' + lines.join('\r\n') + '\r\n');
