// Tiny local server that receives the rendered reel from the browser
// and writes it next to this file as ember-reel.mp4.
//   node promo/save-server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'ember-reel.mp4');

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') { res.end(); return; }
  if (req.method === 'POST' && req.url === '/save') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      fs.writeFileSync(out, buf);
      console.log('saved', out, buf.length, 'bytes');
      res.end('ok');
    });
  } else if (req.url === '/status') {
    res.end(fs.existsSync(out) ? String(fs.statSync(out).size) : '0');
  } else {
    res.end('reel save server');
  }
}).listen(5175, () => console.log('save server on 5175'));
