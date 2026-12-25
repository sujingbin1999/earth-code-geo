#!/usr/bin/env node
/**
 * gen_codes.js — 生成专业版激活码（写入 data/codes.json）
 * 用法：node scripts/gen_codes.js 180 5
 *   argv[2] = 有效天数（默认 180）
 *   argv[3] = 生成数量（默认 3）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA = process.env.GEO_DATA_DIR ? path.resolve(process.env.GEO_DATA_DIR) : path.join(__dirname, '..', 'data');
const FILE = path.join(DATA, 'codes.json');
const days = Number(process.argv[2]) || 180;
const count = Number(process.argv[3]) || 3;

let codes = {};
if (fs.existsSync(FILE)) {
  try { codes = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { codes = {}; }
}
const made = [];
for (let i = 0; i < count; i++) {
  const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
  const code = 'JW-' + raw.slice(0, 4) + '-' + raw.slice(4, 8);
  codes[code] = { days, createdAt: Date.now(), usedBy: null, usedAt: null };
  made.push(code);
}
fs.writeFileSync(FILE, JSON.stringify(codes, null, 1));
console.log('已生成 ' + made.length + ' 个 ' + days + ' 天激活码：');
made.forEach((c) => console.log('  ' + c));
console.log('共 ' + Object.keys(codes).length + ' 个激活码在 data/codes.json');
