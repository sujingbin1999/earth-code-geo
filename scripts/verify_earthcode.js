#!/usr/bin/env node
'use strict';
/**
 * verify_earthcode.js — 地球密码 独立仓库验收（零依赖，端到端冒烟）
 *
 * 做法：把 data/ 下公开数据复制到临时目录，用 GEO_DATA_DIR 指向临时目录启动真实服务，
 *       全程只读写临时目录，不污染仓库内的 data/。覆盖：
 *       启动/健康检查 → 静态资源与路径安全 → 名单登录 → 免费版限制 → 练习与答案保护 →
 *       每日限额 → 真题模考与判分 → 综合题自评 → 报告 → 激活码升级 → 重启持久化 → 数据与资源完整性。
 *
 * 运行：node scripts/verify_earthcode.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SRC_DATA = path.join(ROOT, 'data');
const PUBLIC = path.join(ROOT, 'public');

let pass = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else {
    failures.push(name);
    console.log('  FAIL  ' + name + (extra !== undefined ? '  →  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
  }
}
function section(title) { console.log('\n== ' + title + ' =='); }

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

function request(port, method, urlPath, body, cookie) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = {};
    if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = payload.length; }
    if (cookie) headers.Cookie = cookie;
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const text = buf.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* 非 JSON 响应 */ }
        const setCookie = res.headers['set-cookie'];
        resolve({ status: res.statusCode, headers: res.headers, buf, text, json, setCookie: Array.isArray(setCookie) ? setCookie[0] : (setCookie || '') });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function startServer(port, dataDir) {
  const env = Object.assign({}, process.env, {
    PORT: String(port),
    HOST: '127.0.0.1',
    GEO_DATA_DIR: dataDir,
    GEO_ROSTER: '',
  });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = [];
  child.stdout.on('data', (d) => logs.push(d.toString()));
  child.stderr.on('data', (d) => logs.push(d.toString()));
  return { child, logs };
}

async function waitReady(port, child, logs, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 10000);
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('服务提前退出：' + logs.join('').slice(-800));
    try {
      const r = await request(port, 'GET', '/api/health');
      if (r.status === 200 && r.json && r.json.ok) return r;
    } catch { /* 还没起来 */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('等待服务启动超时：' + logs.join('').slice(-800));
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } resolve(); }, 3000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    try { child.kill('SIGTERM'); } catch { clearTimeout(timer); resolve(); }
  });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function buildTempData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'earthcode-'));
  for (const f of ['bank.json', 'knowledge.json', 'topic_overrides.json']) fs.copyFileSync(path.join(SRC_DATA, f), path.join(dir, f));
  for (const d of ['bbg', 'papers', 'answers', 'raw']) copyDir(path.join(SRC_DATA, d), path.join(dir, d));
  fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
  fs.copyFileSync(path.join(SRC_DATA, 'private', 'roster.example.json'), path.join(dir, 'private', 'roster.example.json'));
  return dir;
}

function collectImageRefs(obj, refs) {
  if (obj == null) return;
  if (typeof obj === 'string') {
    if (/\.(png|jpe?g|gif|webp|svg)$/i.test(obj)) refs.add(obj);
    return;
  }
  if (Array.isArray(obj)) { obj.forEach((x) => collectImageRefs(x, refs)); return; }
  if (typeof obj === 'object') {
    for (const k of Object.keys(obj)) {
      if (k === 'answer' || k === 'analysis') continue;
      collectImageRefs(obj[k], refs);
    }
  }
}

(async () => {
  const dataDir = buildTempData();
  let srv = null;
  let port = 0;
  try {
    // ---------- 读取仓库数据，算出期望值（不硬编码数字） ----------
    const bank = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'bank.json'), 'utf8'));
    const knowledge = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'knowledge.json'), 'utf8'));
    const bbgLessons = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'bbg', 'lessons.json'), 'utf8'));
    const bbgPapers = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'bbg', 'papers.json'), 'utf8'));
    const bbgQ = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'bbg', 'questions.json'), 'utf8'));
    const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'private', 'roster.example.json'), 'utf8'));
    const rosterCount = Object.values(roster.classes).reduce((n, arr) => n + arr.length, 0);

    const bankChoice = bank.questions;
    const bbgChoice = bbgQ.filter((q) => q.type === 'choice');
    const bankSubj = bank.subjectives;
    const bbgSubj = bbgQ.filter((q) => q.type === 'subjective');
    const ALLQ = bankChoice.concat(bbgChoice);
    const ALLS = bankSubj.concat(bbgSubj);
    const paperTotal = bank.papers.length + bbgPapers.length;
    const freeLesson = bbgLessons.find((l) => ['T1', 'T2', 'T3'].includes(l.topic));
    const lockedLesson = bbgLessons.find((l) => !['T1', 'T2', 'T3'].includes(l.topic));
    const qById = new Map(ALLQ.map((q) => [q.id, q]));
    const sById = new Map(ALLS.map((s) => [s.id, s]));
    const zjFree = bank.questions.filter((q) => q.paper === 'zj2022-06').sort((a, b) => a.no - b.no);
    const zjLocked = bank.questions.filter((q) => q.paper === 'zj2023-01').sort((a, b) => a.no - b.no);

    // ---------- 启动 ----------
    port = await freePort();
    srv = startServer(port, dataDir);
    let health = await waitReady(port, srv.child, srv.logs);

    section('1. 启动与健康检查');
    check('1a /api/health 200 且 ok=true', health.status === 200 && health.json.ok === true, health.status);
    check('1b 题量统计正确：选择 ' + ALLQ.length + ' / 综合 ' + ALLS.length + ' / 课时 ' + bbgLessons.length + ' / 试卷 ' + paperTotal,
      health.json.questions === ALLQ.length && health.json.subjectives === ALLS.length && health.json.lessons === bbgLessons.length && health.json.papers === paperTotal,
      health.json);
    check('1c 回退示例名单 ' + rosterCount + ' 人且标记 rosterExample=true', health.json.roster === rosterCount && health.json.rosterExample === true, health.json);
    check('1d /api/health 响应 no-store', String(health.headers['cache-control'] || '').includes('no-store'), health.headers['cache-control']);

    section('2. 静态资源与路径安全');
    const home = await request(port, 'GET', '/');
    check('2a 首页 200 text/html 且含「地球密码」', home.status === 200 && /text\/html/.test(home.headers['content-type']) && home.text.includes('地球密码'));
    check('2b 首页已移除第三方统计脚本（无 workbuddy-analytics / jsdelivr）', !/workbuddy-analytics|cdn\.jsdelivr\.net/i.test(home.text));
    const appJs = await request(port, 'GET', '/app.js');
    check('2c /app.js 200 且为脚本', appJs.status === 200 && /javascript/.test(appJs.headers['content-type']) && appJs.text.includes('/api/auth/login'));
    const css = await request(port, 'GET', '/styles.css');
    check('2d /styles.css 200 且为样式', css.status === 200 && /text\/css/.test(css.headers['content-type']));
    const img = await request(port, 'GET', '/img/exams/zj2022-06/01.png');
    check('2e 真实图片 200 image/png 且非空', img.status === 200 && /image\/png/.test(img.headers['content-type']) && img.buf.length > 1000, img.status + ' ' + img.buf.length);
    check('2f 静态响应带 X-Content-Type-Options: nosniff', img.headers['x-content-type-options'] === 'nosniff', img.headers['x-content-type-options']);
    const miss = await request(port, 'GET', '/img/not-exist-xyz.png');
    check('2g 缺失图片返回 404（不回退 index.html）', miss.status === 404, miss.status);
    const spa = await request(port, 'GET', '/some/spa/route');
    check('2h 无扩展名前端路由回退 index.html', spa.status === 200 && /text\/html/.test(spa.headers['content-type']) && spa.text.includes('地球密码'));
    const trav1 = await request(port, 'GET', '/..%2f..%2fdata/users.json');
    check('2i 编码目录穿越被拒绝（403/404 且不泄露 users）', (trav1.status === 403 || trav1.status === 404) && !trav1.text.includes('"users"'), trav1.status);
    const trav2 = await request(port, 'GET', '/..%5c..%5cdata/users.json');
    check('2j 反斜杠穿越被拒绝（403/404）', (trav2.status === 403 || trav2.status === 404) && !trav2.text.includes('"users"'), trav2.status);
    const trav3 = await request(port, 'GET', '/data/users.json');
    check('2k 直接访问 /data/users.json 不可得', trav3.status === 404 && !trav3.text.includes('"users"'), trav3.status);
    const badEnc = await request(port, 'GET', '/%E0%A4%A');
    check('2l 非法百分号编码返回 400 而非崩溃', badEnc.status === 400, badEnc.status);

    section('3. 登录与身份');
    const reg = await request(port, 'POST', '/api/auth/register', { email: 'a@b.c', name: 'x' });
    check('3a 禁止邮箱注册（403）', reg.status === 403 && reg.json && reg.json.ok === false, reg.status);
    const wrongName = await request(port, 'POST', '/api/auth/login', { sid: '20260101', name: '李四' });
    check('3b 学号与姓名不一致 → 401 且提示核对', wrongName.status === 401 && /不一致/.test(wrongName.json.error || ''), wrongName.json);
    const noSid = await request(port, 'POST', '/api/auth/login', { sid: '99999999', name: '张三' });
    check('3c 学号不在名单 → 401', noSid.status === 401 && /不在名单/.test(noSid.json.error || ''), noSid.json);
    const noName = await request(port, 'POST', '/api/auth/login', { sid: '20260101', name: '' });
    check('3d 缺姓名 → 401', noName.status === 401, noName.json);
    const login1 = await request(port, 'POST', '/api/auth/login', { sid: '20260101', name: '张三' });
    check('3e 正确名单登录成功且返回 free 用户', login1.status === 200 && login1.json.ok && login1.json.user.name === '张三' && login1.json.user.cls === '高一(1)班' && login1.json.user.plan === 'free', login1.json);
    check('3f 登录 Cookie 带 HttpOnly + SameSite=Lax', /sid=[a-f0-9]{32}/.test(login1.setCookie) && /HttpOnly/i.test(login1.setCookie) && /SameSite=Lax/i.test(login1.setCookie), login1.setCookie);
    const cookie1 = login1.setCookie.split(';')[0];
    const meNo = await request(port, 'GET', '/api/me');
    check('3g 未登录访问 /api/me → 401', meNo.status === 401, meNo.status);
    const me1 = await request(port, 'GET', '/api/me', undefined, cookie1);
    check('3h /api/me 返回 11 专题 / ' + bbgLessons.length + ' 课时 / 免费限额 12 题',
      me1.status === 200 && me1.json.ok && me1.json.user.name === '张三' && me1.json.plan === 'free' && me1.json.limits.daily === 12 &&
      me1.json.topics.length === bank.topics.length && me1.json.lessons.length === bbgLessons.length && me1.json.nextLesson && me1.json.recommendPaper, me1.json && me1.json.error);
    const meta1 = await request(port, 'GET', '/api/meta', undefined, cookie1);
    const metaT1 = meta1.json.topics.find((t) => t.code === 'T1');
    const metaT4 = meta1.json.topics.find((t) => t.code === 'T4');
    const metaPaperFree = meta1.json.papers.find((p) => p.key === 'zj2022-06');
    const metaPaperLocked = meta1.json.papers.find((p) => p.key === 'zj2023-01');
    check('3i /api/meta：T1 未锁、T4 锁定；免费卷未锁、其余锁',
      meta1.status === 200 && meta1.json.topics.length === bank.topics.length && metaT1.locked === false && metaT4.locked === true &&
      meta1.json.papers.length === paperTotal && metaPaperFree.locked === false && metaPaperLocked.locked === true && meta1.json.lessons.length === bbgLessons.length,
      meta1.json && meta1.json.error);
    const lessons1 = await request(port, 'GET', '/api/lessons', undefined, cookie1);
    const lFree = lessons1.json.lessons.find((l) => l.id === freeLesson.id);
    const lLocked = lessons1.json.lessons.find((l) => l.id === lockedLesson.id);
    check('3j /api/lessons：免费专题课时未锁、非免费专题课时锁定',
      lessons1.status === 200 && lessons1.json.lessons.length === bbgLessons.length && lFree.locked === false && lLocked.locked === true,
      { free: lFree && lFree.locked, locked: lLocked && lLocked.locked });
    const lesson1 = await request(port, 'GET', '/api/lesson/' + freeLesson.id, undefined, cookie1);
    check('3k /api/lesson/:id 返回课时与题目且题目不含 answer/analysis',
      lesson1.status === 200 && lesson1.json.ok && lesson1.json.lesson.id === freeLesson.id && Array.isArray(lesson1.json.questions) &&
      lesson1.json.questions.every((q) => !('answer' in q) && !('analysis' in q)), lesson1.json && lesson1.json.error);
    const lesson404 = await request(port, 'GET', '/api/lesson/NOPE', undefined, cookie1);
    check('3l 不存在课时 → 404', lesson404.status === 404, lesson404.status);
    const seen = await request(port, 'POST', '/api/lesson/seen', { id: freeLesson.id }, cookie1);
    const meSeen = await request(port, 'GET', '/api/me', undefined, cookie1);
    const lSeen = meSeen.json.lessons.find((l) => l.id === freeLesson.id);
    check('3m 标记课时已读后 status 变为 read/learning', seen.status === 200 && lSeen && (lSeen.seen === true) && lSeen.status !== 'new', lSeen);
    const topic1 = await request(port, 'GET', '/api/topic/T1', undefined, cookie1);
    check('3n /api/topic/T1 返回知识卡且未锁定', topic1.status === 200 && topic1.json.ok && topic1.json.locked === false && topic1.json.knowledge && Array.isArray(topic1.json.recent) && topic1.json.recent.every((q) => !('answer' in q)), topic1.json && topic1.json.error);
    const topic4 = await request(port, 'GET', '/api/topic/T4', undefined, cookie1);
    check('3o /api/topic/T4 免费版锁定', topic4.status === 200 && topic4.json.locked === true, topic4.json && topic4.json.locked);
    const topic404 = await request(port, 'GET', '/api/topic/T99', undefined, cookie1);
    check('3p 不存在专题 → 404', topic404.status === 404, topic404.status);

    section('4. 练习、答题与答案保护');
    const prac1 = await request(port, 'GET', '/api/practice?topic=T1&limit=5', undefined, cookie1);
    check('4a /api/practice 返回 5 题且不泄露 answer/analysis',
      prac1.status === 200 && prac1.json.ok && prac1.json.items.length === 5 && prac1.json.left === 12 &&
      prac1.json.items.every((q) => !('answer' in q) && !('analysis' in q) && !JSON.stringify(q).includes('"answer"')), prac1.json && prac1.json.error);
    const q1 = qById.get(prac1.json.items[0].id);
    const ans1 = await request(port, 'POST', '/api/answer', { qid: q1.id, choice: q1.answer, confident: true, ms: 5000 }, cookie1);
    check('4b 答对：返回 correct=true / answer / analysis / SRS 状态 / left=11',
      ans1.status === 200 && ans1.json.ok && ans1.json.correct === true && ans1.json.answer === q1.answer &&
      typeof ans1.json.analysis === 'string' && ans1.json.analysis.length > 0 && ans1.json.state && typeof ans1.json.state.S === 'number' && ans1.json.left === 11, ans1.json && ans1.json.error);
    const q2 = qById.get(prac1.json.items[1].id);
    const wrongPick = ['A', 'B', 'C', 'D'].find((c) => c !== q2.answer);
    const ans2 = await request(port, 'POST', '/api/answer', { qid: q2.id, choice: wrongPick, confident: false, ms: 20000 }, cookie1);
    check('4c 答错：correct=false、lapses+1、left=10',
      ans2.status === 200 && ans2.json.correct === false && ans2.json.answer === q2.answer && ans2.json.state.lapses >= 1 && ans2.json.left === 10, ans2.json && ans2.json.error);
    const badChoice = await request(port, 'POST', '/api/answer', { qid: q1.id, choice: 'E' }, cookie1);
    check('4d 非法选项 → 400', badChoice.status === 400, badChoice.status);
    const badQ = await request(port, 'POST', '/api/answer', { qid: 'nope', choice: 'A' }, cookie1);
    check('4e 不存在题目 → 404', badQ.status === 404, badQ.status);
    const tag = await request(port, 'POST', '/api/errortag', { qid: q2.id, tag: '概念不清' }, cookie1);
    const tagNo = await request(port, 'POST', '/api/errortag', { qid: 'nope', tag: 'x' }, cookie1);
    check('4f 错因标签保存成功；未作答题目打标 404', tag.status === 200 && tag.json.ok === true && tagNo.status === 404, { tag: tag.status, no: tagNo.status });
    const pracLocked = await request(port, 'GET', '/api/practice?topic=T4', undefined, cookie1);
    check('4g 免费版练锁定专题 → 402 LOCKED_TOPIC', pracLocked.status === 402 && pracLocked.json.code === 'LOCKED_TOPIC', pracLocked.json);
    const due1 = await request(port, 'GET', '/api/due?limit=5', undefined, cookie1);
    check('4h /api/due 返回数组且无答案泄露', due1.status === 200 && due1.json.ok && Array.isArray(due1.json.items) && due1.json.items.every((q) => !('answer' in q)), due1.json && due1.json.error);
    const adap1 = await request(port, 'GET', '/api/adaptive?limit=4', undefined, cookie1);
    check('4i /api/adaptive 返回 ≤4 题、无答案泄露、含弱项列表',
      adap1.status === 200 && adap1.json.ok && adap1.json.items.length > 0 && adap1.json.items.length <= 4 &&
      adap1.json.items.every((q) => !('answer' in q) && !('analysis' in q)) && Array.isArray(adap1.json.weak), adap1.json && adap1.json.error);
    // 免费版每日 12 题：已答 2 题，再答 10 题用尽额度
    for (let i = 0; i < 10; i++) {
      const r = await request(port, 'POST', '/api/answer', { qid: q1.id, choice: q1.answer, confident: true, ms: 3000 }, cookie1);
      if (r.status !== 200) { check('4j 连续答题异常于第 ' + (i + 3) + ' 题', false, r.json); break; }
    }
    const pracLimit = await request(port, 'GET', '/api/practice?topic=T1', undefined, cookie1);
    const adapLimit = await request(port, 'GET', '/api/adaptive', undefined, cookie1);
    check('4j 用尽每日 12 题后 practice → 402 DAILY_LIMIT', pracLimit.status === 402 && pracLimit.json.code === 'DAILY_LIMIT', pracLimit.json);
    check('4k 用尽每日 12 题后 adaptive → 402 DAILY_LIMIT', adapLimit.status === 402 && adapLimit.json.code === 'DAILY_LIMIT', adapLimit.json);

    section('5. 真题模考与判分');
    const exam1 = await request(port, 'GET', '/api/exam?paper=zj2022-06', undefined, cookie1);
    check('5a 免费卷 zj2022-06 返回 ' + zjFree.length + ' 题且无答案泄露',
      exam1.status === 200 && exam1.json.ok && exam1.json.items.length === zjFree.length &&
      exam1.json.items.every((q) => !('answer' in q) && !('analysis' in q)), exam1.json && exam1.json.error);
    const examLocked = await request(port, 'GET', '/api/exam?paper=zj2023-01', undefined, cookie1);
    check('5b 非免费卷 zj2023-01 → 402 LOCKED_PAPER', examLocked.status === 402 && examLocked.json.code === 'LOCKED_PAPER', examLocked.json);
    const exam404 = await request(port, 'GET', '/api/exam?paper=nope', undefined, cookie1);
    check('5c 不存在试卷 → 404', exam404.status === 404, exam404.status);
    const fullAns = {};
    zjFree.forEach((q) => { fullAns[String(q.no)] = q.answer; });
    const submit1 = await request(port, 'POST', '/api/exam/submit', { paper: 'zj2022-06', answers: fullAns, ms: 123456 }, cookie1);
    const fullTotal = zjFree.reduce((n, q) => n + q.score, 0);
    check('5d 全对提交：score=total=' + fullTotal + '，明细 ' + zjFree.length + ' 条全对',
      submit1.status === 200 && submit1.json.ok && submit1.json.score === fullTotal && submit1.json.total === fullTotal &&
      submit1.json.detail.length === zjFree.length && submit1.json.detail.every((d) => d.correct === true), submit1.json && submit1.json.error);
    const halfAns = {};
    zjFree.forEach((q, i) => { halfAns[String(q.no)] = i % 2 === 0 ? q.answer : (q.answer === 'A' ? 'B' : 'A'); });
    const expectHalf = zjFree.filter((q, i) => i % 2 === 0).reduce((n, q) => n + q.score, 0);
    const submit2 = await request(port, 'POST', '/api/exam/submit', { paper: 'zj2022-06', answers: halfAns, ms: 60000 }, cookie1);
    check('5e 对错各半：判分 ' + expectHalf + ' 且明细标记正确',
      submit2.status === 200 && submit2.json.score === expectHalf && submit2.json.detail.filter((d) => d.correct).length === Math.ceil(zjFree.length / 2), submit2.json && submit2.json.score);
    const submit404 = await request(port, 'POST', '/api/exam/submit', { paper: 'nope', answers: {} }, cookie1);
    check('5f 提交不存在试卷 → 404', submit404.status === 404, submit404.status);

    section('6. 综合题与自评');
    const subj1 = await request(port, 'GET', '/api/subjective?topic=T1&limit=2', undefined, cookie1);
    const subjItem = subj1.json && subj1.json.items && subj1.json.items[0];
    check('6a /api/subjective 返回题目且小问不含 answer/analysis',
      subj1.status === 200 && subj1.json.ok && subjItem && subjItem.subs.length > 0 &&
      subjItem.subs.every((x) => !('answer' in x) && !('analysis' in x)), subj1.json && subj1.json.error);
    const subjData = sById.get(subjItem.id);
    const subNo = subjItem.subs[0].no;
    const checkNoHits = await request(port, 'POST', '/api/subjective/check', { id: subjItem.id, subNo }, cookie1);
    check('6b 未传 hits：只返回要点数与分值，不计入额度', checkNoHits.status === 200 && Array.isArray(checkNoHits.json.points) && checkNoHits.json.points.length > 0 && checkNoHits.json.score === subjData.subs.find((x) => x.no === subNo).score, checkNoHits.json && checkNoHits.json.error);
    const hits = checkNoHits.json.points.map((_, i) => i % 2 === 0);
    const checkHits = await request(port, 'POST', '/api/subjective/check', { id: subjItem.id, subNo, hits }, cookie1);
    const expectGot = Math.round((checkNoHits.json.score * hits.filter(Boolean).length / checkNoHits.json.points.length) * 10) / 10;
    check('6c 传 hits：按要点给分并返回参考答案与解析',
      checkHits.status === 200 && checkHits.json.ok && checkHits.json.got === expectGot && checkHits.json.full === checkNoHits.json.score &&
      typeof checkHits.json.answer === 'string' && checkHits.json.answer.length > 0, checkHits.json && checkHits.json.error);
    const checkLimit = await request(port, 'POST', '/api/subjective/check', { id: subjItem.id, subNo, hits }, cookie1);
    check('6d 免费版每日 1 小问：第二次自评 → 402 DAILY_LIMIT', checkLimit.status === 402 && checkLimit.json.code === 'DAILY_LIMIT', checkLimit.json);
    const check404 = await request(port, 'POST', '/api/subjective/check', { id: 'nope', subNo: 1 }, cookie1);
    const check404b = await request(port, 'POST', '/api/subjective/check', { id: subjItem.id, subNo: 99 }, cookie1);
    check('6e 不存在综合题 / 小问 → 404', check404.status === 404 && check404b.status === 404, { a: check404.status, b: check404b.status });

    section('7. 诊断报告与激活码升级');
    const report1 = await request(port, 'GET', '/api/report', undefined, cookie1);
    check('7a /api/report：答题数 ≥12、错因标签含「概念不清」、综合题记录 1 条',
      report1.status === 200 && report1.json.ok && report1.json.total >= 12 && typeof report1.json.accuracy === 'number' &&
      report1.json.errTags.some((t) => t.tag === '概念不清') && report1.json.subs.length >= 1 && report1.json.topics.length === bank.topics.length,
      report1.json && { total: report1.json.total, tags: report1.json.errTags, subs: report1.json.subs && report1.json.subs.length });
    const plan1 = await request(port, 'GET', '/api/plan', undefined, cookie1);
    check('7b /api/plan 免费版限额正确', plan1.status === 200 && plan1.json.plan === 'free' && plan1.json.limits.dailyQuestions === 12 && plan1.json.pro.dailyQuestions === 999, plan1.json && plan1.json.error);
    const redeemBad = await request(port, 'POST', '/api/redeem', { code: 'JW-NOPE-0000' }, cookie1);
    check('7c 无效激活码 → 404', redeemBad.status === 404, redeemBad.status);
    fs.writeFileSync(path.join(dataDir, 'codes.json'), JSON.stringify({ 'JW-TEST-0001': { days: 180, createdAt: Date.now(), usedBy: null, usedAt: null } }, null, 1));
    const redeemOk = await request(port, 'POST', '/api/redeem', { code: 'jw-test-0001' }, cookie1);
    check('7d 有效激活码（小写自动转大写）：开通专业版 180 天',
      redeemOk.status === 200 && redeemOk.json.ok && redeemOk.json.plan === 'pro' && redeemOk.json.days === 180 &&
      redeemOk.json.planUntil > Date.now() + 170 * 86400000, redeemOk.json && redeemOk.json.error);
    const redeemAgain = await request(port, 'POST', '/api/redeem', { code: 'JW-TEST-0001' }, cookie1);
    check('7e 同一用户重复使用 → 200 已绑定提示', redeemAgain.status === 200 && /已绑定/.test(redeemAgain.json.message || ''), redeemAgain.json);
    const plan2 = await request(port, 'GET', '/api/plan', undefined, cookie1);
    const examUnlocked = await request(port, 'GET', '/api/exam?paper=zj2023-01', undefined, cookie1);
    const pracUnlocked = await request(port, 'GET', '/api/practice?topic=T4&limit=2', undefined, cookie1);
    const meta2 = await request(port, 'GET', '/api/meta', undefined, cookie1);
    check('7f 升级后：plan=pro、锁定试卷与专题全部解锁',
      plan2.json.plan === 'pro' && examUnlocked.status === 200 && examUnlocked.json.items.length === zjLocked.length &&
      pracUnlocked.status === 200 && pracUnlocked.json.ok && meta2.json.topics.every((t) => t.locked === false) && meta2.json.papers.every((p) => p.locked === false),
      { plan: plan2.json.plan, exam: examUnlocked.status, prac: pracUnlocked.status });
    const login2 = await request(port, 'POST', '/api/auth/login', { sid: '20260201', name: '周九' });
    const cookie2 = login2.setCookie.split(';')[0];
    const redeemOther = await request(port, 'POST', '/api/redeem', { code: 'JW-TEST-0001' }, cookie2);
    check('7g 激活码已被他人使用 → 409', redeemOther.status === 409 && /已被使用/.test(redeemOther.json.error || ''), redeemOther.json);
    const me2 = await request(port, 'GET', '/api/me', undefined, cookie2);
    check('7h 第二位学生独立进度：free、答题数 0', me2.status === 200 && me2.json.plan === 'free' && me2.json.answered === 0, { plan: me2.json.plan, answered: me2.json.answered });
    const logout2 = await request(port, 'POST', '/api/auth/logout', {}, cookie2);
    const me2After = await request(port, 'GET', '/api/me', undefined, cookie2);
    check('7i 退出登录后旧 Cookie 失效（401）', logout2.status === 200 && me2After.status === 401, me2After.status);

    section('8. 重启后的持久化');
    await stopServer(srv.child);
    srv = startServer(port, dataDir);
    await waitReady(port, srv.child, srv.logs);
    const login1b = await request(port, 'POST', '/api/auth/login', { sid: '20260101', name: '张三' });
    const cookie1b = login1b.setCookie.split(';')[0];
    const me1b = await request(port, 'GET', '/api/me', undefined, cookie1b);
    const report1b = await request(port, 'GET', '/api/report', undefined, cookie1b);
    check('8a 重启后用户、专业版、答题进度与错因仍在',
      login1b.status === 200 && me1b.json.plan === 'pro' && me1b.json.answered >= 12 && me1b.json.streak >= 1 &&
      report1b.json.total >= 12 && report1b.json.errTags.some((t) => t.tag === '概念不清') && report1b.json.subs.length >= 1,
      { plan: me1b.json.plan, answered: me1b.json.answered, streak: me1b.json.streak, total: report1b.json.total });
    const filesAfter = fs.readdirSync(path.join(dataDir, 'progress'));
    const usersAfter = JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf8')).users;
    check('8b 进度按学号独立落盘，用户表含 2 位学生',
      filesAfter.includes('20260101.json') && usersAfter.length === 2 && usersAfter.some((u) => u.id === '20260101' && u.plan === 'pro') && usersAfter.some((u) => u.id === '20260201' && u.plan === 'free'),
      { files: filesAfter, users: usersAfter.map((u) => u.id + ':' + u.plan) });

    section('9. 仓库数据与资源完整性（不依赖服务）');
    const refs = new Set();
    for (const f of ['bank.json', 'knowledge.json', 'topic_overrides.json', 'bbg/lessons.json', 'bbg/papers.json', 'bbg/questions.json']) {
      collectImageRefs(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')), refs);
    }
    const missingImgs = [];
    for (const r of refs) {
      const rel = r.replace(/^\/+/, '');
      const p = rel.startsWith('img/') ? path.join(PUBLIC, rel) : path.join(PUBLIC, 'img', rel);
      if (!fs.existsSync(p)) missingImgs.push(r);
    }
    check('9a 题目/课时引用的 ' + refs.size + ' 张图片全部存在', refs.size >= 600 && missingImgs.length === 0, missingImgs.slice(0, 5));
    const badAnswers = ALLQ.filter((q) => !['A', 'B', 'C', 'D'].includes(q.answer));
    const allSubs = ALLS.reduce((arr, s) => arr.concat(s.subs || []), []);
    const emptySubAns = allSubs.filter((x) => !x.answer || !String(x.answer).trim());
    check('9b 题库结构：' + ALLQ.length + ' 道选择全部有 A-D 答案；' + ALLS.length + ' 道综合题 ' + allSubs.length + ' 小问全部有参考答案',
      badAnswers.length === 0 && allSubs.length > 0 && emptySubAns.length === 0, { bad: badAnswers.length, empty: emptySubAns.length });
    const topicsWithKnowledge = bank.topics.filter((t) => knowledge[t.code]);
    check('9c ' + bank.topics.length + ' 个专题全部有知识卡', topicsWithKnowledge.length === bank.topics.length, topicsWithKnowledge.length);
    const lessonFiles = fs.readdirSync(path.join(ROOT, 'data', 'bbg'));
    check('9d 公开数据完整（bbg 3 文件 + 真题 raw/answers/papers 各 ' + bank.papers.length + ' 份）',
      ['lessons.json', 'papers.json', 'questions.json'].every((f) => lessonFiles.includes(f)) &&
      fs.readdirSync(path.join(ROOT, 'data', 'papers')).length === bank.papers.length &&
      fs.readdirSync(path.join(ROOT, 'data', 'raw')).length === bank.papers.length &&
      fs.readdirSync(path.join(ROOT, 'data', 'answers')).length > 0, lessonFiles);
    check('9e 仓库不含隐私/运行时文件（roster.json、users.json、codes.json、progress/、tmp/）',
      !fs.existsSync(path.join(ROOT, 'data', 'private', 'roster.json')) &&
      !fs.existsSync(path.join(ROOT, 'data', 'users.json')) &&
      !fs.existsSync(path.join(ROOT, 'data', 'codes.json')) &&
      !fs.existsSync(path.join(ROOT, 'data', 'progress')) &&
      !fs.existsSync(path.join(ROOT, 'tmp')));
    const indexHtml = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
    check('9f 前端无任何外链脚本/样式（可离线内网部署）', !/https?:\/\//i.test(indexHtml));
    const scriptFiles = fs.readdirSync(path.join(ROOT, 'scripts'));
    check('9g 数据构建脚本保留（' + scriptFiles.length + ' 个）', ['gen_codes.js', 'build_bank.py', 'extract_bbg.py', 'parse_papers.py', 'parse_answers.py'].every((f) => scriptFiles.includes(f)), scriptFiles.length);
  } catch (e) {
    check('未捕获异常', false, e && e.stack ? e.stack : String(e));
  } finally {
    if (srv) await stopServer(srv.child);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  const total = pass + failures.length;
  console.log('\n地球密码验收：' + pass + '/' + total + ' PASS' + (failures.length ? '，FAIL ' + failures.length + ' 项：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})();
