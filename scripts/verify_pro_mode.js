#!/usr/bin/env node
/* 专业版「免费体验全功能 · 云端保存进度」验收（仅 DEMO_MODE=1 在线演示模式）：
   - 访客全功能开放（非免费限额），做题绝不写入磁盘（无 g_*.json / users.json 无 g_ 记录）；
   - 访客彼此进度隔离；输入激活码首次开通时迁移当前访客进度并落盘；
   - 激活码即凭证：模拟另一台新设备不带任何旧令牌，凭同一激活码找回同一档案进度；
   - 在线管理接口支持生成激活码与导出/导入备份。
   用法：node scripts/verify_pro_mode.js
*/
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const net = require('net');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function T(name, ok, info) {
  if (ok) { pass++; console.log('  ✅ [PASS] ' + name + (info ? '  —— ' + info : '')); }
  else { fail++; console.log('  ❌ [FAIL] ' + name + (info ? '  —— ' + info : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getFreePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function req(port, method, p, body, token, extraHeaders) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['x-auth-token'] = token;
  Object.assign(headers, extraHeaders || {});
  const r = await fetch('http://127.0.0.1:' + port + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { status: r.status, json: j };
}

(async function main() {
  console.log('▶ 1. DEMO_MODE 访客全功能体验（进度仅存内存）');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jw-pro-'));
  function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, ent.name), d = path.join(dst, ent.name);
      if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
    }
  }
  for (const f of ['bank.json', 'knowledge.json', 'topic_overrides.json']) fs.copyFileSync(path.join(ROOT, 'data', f), path.join(tmp, f));
  for (const d of ['bbg', 'papers', 'answers', 'raw']) copyDir(path.join(ROOT, 'data', d), path.join(tmp, d));
  fs.mkdirSync(path.join(tmp, 'private'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'data/private/roster.example.json'), path.join(tmp, 'private/roster.example.json'));
  const port = await getFreePort();
  const ADMIN = 'test-admin-key-123';
  const srv = cp.spawn(process.execPath, ['server.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), GEO_DATA_DIR: tmp, DEMO_MODE: '1', ADMIN_KEY: ADMIN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let h = null;
    for (let i = 0; i < 80; i++) {
      try { const r = await req(port, 'GET', '/api/health'); if (r.status === 200) { h = r.json; break; } } catch (e) {}
      await sleep(100);
    }
    T('1a DEMO 模式服务正常启动', !!(h && h.demo === true));

    const ga = await req(port, 'POST', '/api/auth/guest', {});
    const gb = await req(port, 'POST', '/api/auth/guest', {});
    const ta = ga.json.token, tb = gb.json.token;
    const meA0 = await req(port, 'GET', '/api/me', null, ta);
    T('1b 访客免登录获得独立身份，plan=guest', ga.status === 200 && tb !== ta && meA0.json.plan === 'guest');

    const metaA = await req(port, 'GET', '/api/meta', null, ta);
    const allUnlocked = metaA.json.topics.every((t) => !t.locked) && metaA.json.lessons.every((l) => !l.locked) && metaA.json.papers.every((p) => !p.locked);
    T('1c 访客所有专题、36 课时、59 套试卷全部解锁（locked=false）',
      allUnlocked && metaA.json.lessons.length === 36 && metaA.json.papers.length >= 50);

    /* 直接选原免费版锁定的 T5 专题取 15 题并作答：既验证专题解锁，又验证超过每日 12 题不受限 */
    const pr = await req(port, 'GET', '/api/practice?topic=T5&limit=15', null, ta);
    const items = (pr.json && pr.json.items) || [];
    T('1c2 原免费版锁定的 T5 专题可直接取题（最多 15 题）', pr.status === 200 && items.length === 15, `取到=${items.length}`);
    let answeredOk = 0;
    for (const q of items) {
      const r = await req(port, 'POST', '/api/answer', { qid: q.id, choice: 'A', ms: 8000, confident: true }, ta);
      if (r.status === 200 && r.json && r.json.ok === true) answeredOk++;
    }
    const meA1 = await req(port, 'GET', '/api/me', null, ta);
    const diskProgFiles = fs.existsSync(path.join(tmp, 'progress')) ? fs.readdirSync(path.join(tmp, 'progress')).filter((f) => f.startsWith('g_')) : [];
    const diskUsers = JSON.parse(fs.readFileSync(path.join(tmp, 'users.json'), 'utf8')).users;
    T('1d 访客连续作答不受每日 12 题限制，服务端记录本次体验进度', answeredOk > 0 && meA1.json.answered === answeredOk, `作答成功=${answeredOk} 服务端记录=${meA1.json.answered}`);
    T('1e 访客进度绝不落盘（progress/ 无 g_ 文件，users.json 无 g_ 账号）',
      diskProgFiles.length === 0 && !diskUsers.some((u) => String(u.id).startsWith('g_')));

    const meB = await req(port, 'GET', '/api/me', null, tb);
    T('1f 不同访客之间进度完全隔离（B 从零开始）', meB.json.answered === 0);

    console.log('\n▶ 2. 在线生成激活码与专业版开通/找回');
    const gen = await req(port, 'POST', '/api/admin/pro', { action: 'generate', days: 180, count: 2 }, null, { 'x-admin-key': ADMIN });
    T('2a 管理密钥在线生成 2 个激活码', gen.status === 200 && gen.json.made.length === 2);
    T('2a2 激活码为 48 位熵格式 JW-XXXX-XXXX-XXXX', /^JW-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(gen.json.made[0]), gen.json.made[0]);
    const genBad = await req(port, 'POST', '/api/admin/pro', { action: 'generate' }, null, { 'x-admin-key': 'wrong' });
    T('2b 错误管理密钥被拒绝（403）', genBad.status === 403);

    const code = gen.json.made[0];
    const badCode = await req(port, 'POST', '/api/pro/login', { code: 'JW-0000-0000' });
    T('2c 无效激活码提示激活码无效（404）', badCode.status === 404);

    const act = await req(port, 'POST', '/api/pro/login', { code }, ta);
    T('2d 首次激活专业版并自动带入本次访客进度', act.status === 200 && act.json.firstActivate === true && act.json.plan === 'pro' && !!act.json.token);
    const tp = act.json.token;
    T('2d2 首次激活返回 needName（提示设置昵称）', act.json.needName === true);
    const prof = await req(port, 'POST', '/api/pro/profile', { name: '地理小达人' }, tp);
    T('2d3 激活码登录后可设置自己的昵称', prof.status === 200 && prof.json.ok === true && prof.json.name === '地理小达人');
    const meP = await req(port, 'GET', '/api/me', null, tp);
    T('2e 专业版身份 plan=pro，进度与访客时期一致', meP.json.plan === 'pro' && meP.json.answered === meA1.json.answered && meP.json.user.name === '地理小达人');
    const rep = await req(port, 'POST', '/api/admin/pro', { action: 'report' }, null, { 'x-admin-key': ADMIN });
    const repRow = (rep.json && rep.json.list || [])[0] || {};
    T('2e2 管理后台可查看专业版学员学习记录（昵称、练习/正确率、测试等）', rep.status === 200 && rep.json.ok === true && rep.json.total >= 1 && repRow.name === '地理小达人' && repRow.answered === meA1.json.answered && Array.isArray(repRow.topics));
    const repBad = await req(port, 'POST', '/api/admin/pro', { action: 'report' }, null, { 'x-admin-key': 'wrong' });
    T('2e3 学习记录接口需管理密钥（错误密钥 403）', repBad.status === 403);
    const admR = await fetch('http://127.0.0.1:' + port + '/admin');
    const admHtml = await admR.text();
    T('2e4 教师后台页面 /admin 可访问（含永久激活码生成与学习记录面板）', admR.status === 200 && /教师后台/.test(admHtml) && /btnGen/.test(admHtml) && /tStudents/.test(admHtml) && /value="0"/.test(admHtml) && /0 = 永久/.test(admHtml));

    const proFiles = fs.readdirSync(path.join(tmp, 'progress')).filter((f) => f.startsWith('pro_'));
    T('2f 专业版进度真实写入磁盘 progress/pro_*.json', proFiles.length === 1, proFiles[0] || 'none');

    /* 模拟新设备：全新请求（无任何 header token、无 cookie），仅凭同一个激活码找回 */
    const recover = await req(port, 'POST', '/api/pro/login', { code });
    const meR = await req(port, 'GET', '/api/me', null, recover.json.token);
    T('2g 新设备仅凭同一激活码找回同一专业档案（进度一致、firstActivate=false、时长不重复累加）',
      recover.status === 200 && recover.json.firstActivate === false && recover.json.user.id === act.json.user.id &&
      recover.json.planUntil === act.json.planUntil && meR.json.answered === meA1.json.answered);

    const info = await req(port, 'GET', '/api/pro/info');
    T('2h 公开专业版信息接口返回价格与收款码路径', info.status === 200 && info.json.ok && !!info.json.price && !!info.json.payQr);

    const exp = await req(port, 'POST', '/api/admin/pro', { action: 'export' }, null, { 'x-admin-key': ADMIN });
    T('2i 管理接口可导出 codes/users/progress 完整备份', exp.status === 200 && exp.json.codes[code] && Object.keys(exp.json.prog).some((k) => k.startsWith('pro_')));
    const genP = await req(port, 'POST', '/api/admin/pro', { action: 'generate', days: 0, count: 1 }, null, { 'x-admin-key': ADMIN });
    const codeP = genP.json.made[0];
    const actP = await req(port, 'POST', '/api/pro/login', { code: codeP });
    const meP2 = await req(port, 'GET', '/api/me', null, actP.json.token);
    T('2i1 永久激活码（days=0）激活后 planUntil=0 且无到期限制', genP.status === 200 && genP.json.days === 0 && actP.status === 200 && actP.json.planUntil === 0 && meP2.json.plan === 'pro' && /永久/.test(actP.json.message || ''));
    const recP = await req(port, 'POST', '/api/pro/login', { code: codeP });
    T('2i2 永久激活码再次登录仍有效且同档案', recP.status === 200 && recP.json.planUntil === 0 && recP.json.firstActivate === false);
    T('2i3 默认价格文案为 99 元 / 永久使用', /99 元/.test(info.json.price || '') && /永久/.test(info.json.price || ''), info.json.price);
    /* 激活码接口防爆破：连续输错 20 次后触发限流 */
    let limited = false;
    for (let i = 0; i < 25; i++) {
      const r = await req(port, 'POST', '/api/pro/login', { code: 'JW-0000-0000-0000' });
      if (r.status === 429) { limited = true; break; }
    }
    T('2j 连续输错激活码触发限流（429）', limited);
  } finally {
    srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('\n════════════════════════════════════════');
  console.log(`地球密码专业版验收：PASS ${pass} 项，FAIL ${fail} 项`);
  console.log('════════════════════════════════════════');
  if (fail) process.exit(1);
})();
