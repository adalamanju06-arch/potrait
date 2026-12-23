const fs = require('node:fs');
const path = require('node:path');

// Publish only the browser application; the local server and tests are not deployed.
const files = ['index.html', 'style.css', 'app.js', 'assets/sample.js', 'assets/muse.jpg'];
const output = path.join(__dirname, 'dist');
for (const file of files) {
  const target = path.join(output, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(__dirname, file), target);
}
console.log(`Built ${files.length} static files in dist/`);
