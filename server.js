'use strict';
/**
 * 地球密码 2.0 · 地理一轮复习与考前特训 —— 服务端
 * 仅依赖 Node 内置模块。启动：node server.js（PORT 默认 8310）
 *
 * 资源：9 套浙江选考真题 + 大一轮教师用书（36 课时精讲 + 396 选择 + 52 综合）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.GEO_DATA_DIR ? path.resolve(process.env.GEO_DATA_DIR) : path.join(ROOT, 'data');
const PORT = Number(process.env.PORT) || 8310;
const HOST = process.env.HOST || '0.0.0.0';
/* 在线演示免登录开关：仅当启动参数带 DEMO_MODE=1 时开启；
   GitHub 源码默认不带，保持名单制登录（真实课堂不受影响）。 */
const DEMO_MODE = /^(1|true|yes)$/i.test(process.env.DEMO_MODE || '');
/* 专业版说明（价格与联系方式可用环境变量覆盖；收款码图片放到 public/pay/ 下） */
const PRO_INFO = {
  price: process.env.PRO_PRICE || '99 元 / 永久使用',
  contact: process.env.PRO_CONTACT || '',
  payQr: '/pay/pay_qr.png',
  contactQr: '/pay/contact_qr.png',
};
/* 专业版管理密钥：仅用于在线生成激活码 / 查询 / 导出导入备份（默认未设置则不开放） */
const ADMIN_KEY = String(process.env.ADMIN_KEY || '').trim();
function demoAccount() {
  const e = ROSTER.entries().next().value;
  return e ? { sid: String(e[0]), name: e[1] && e[1].name } : null;
}


// ---------- 数据加载 ----------
const bank = JSON.parse(fs.readFileSync(path.join(DATA, 'bank.json'), 'utf8'));
const knowledge = JSON.parse(fs.readFileSync(path.join(DATA, 'knowledge.json'), 'utf8'));
const bbgLessons = JSON.parse(fs.readFileSync(path.join(DATA, 'bbg', 'lessons.json'), 'utf8'));
const bbgPapers = JSON.parse(fs.readFileSync(path.join(DATA, 'bbg', 'papers.json'), 'utf8'));
const bbgQuestions = JSON.parse(fs.readFileSync(path.join(DATA, 'bbg', 'questions.json'), 'utf8'));

const bbgChoice = bbgQuestions.filter((q) => q.type === 'choice');
const bbgSubj = bbgQuestions.filter((q) => q.type === 'subjective').map((s) => ({
  id: s.id, paper: s.paper, paperTitle: s.paperTitle, no: s.no, type: 'subjective', score: s.score,
  head: s.head || s.stem, material: s.material || [], images: s.images || [], tables: s.tables || [],
  topic: s.topic, topicName: s.topicName, source: s.source,
  subs: (s.subs || []).map((x) => ({ no: x.no, stem: x.stem, score: x.score, topic: s.topic, answer: x.answer || '', analysis: x.analysis || '' })),
}));
bbgChoice.forEach((q) => { if (/^bbg-L/.test(q.paper)) q.lesson = q.paper.slice(4); });
bbgSubj.forEach((s) => { if (/^bbg-L/.test(s.paper)) s.lesson = s.paper.slice(4); });

const ALLQ = bank.questions.concat(bbgChoice);
const ALLS = bank.subjectives.concat(bbgSubj);
const ALLP = bank.papers.map((p) => Object.assign({ kind: 'zhengti', minutes: 40 }, p)).concat(bbgPapers);
const QMAP = new Map(ALLQ.map((q) => [q.id, q]));
const SMAP = new Map(ALLS.map((s) => [s.id, s]));
const TOPIC_NAME = Object.fromEntries(bank.topics.map((t) => [t.code, t.name]));
const LESSON_MAP = new Map(bbgLessons.map((l) => [l.id, l]));
const LESSONS_SORTED = bbgLessons.slice().sort((a, b) => a.no - b.no);
const PART_ORDER = ['一', '二', '三', '四'];
const FREE_PAPERS = new Set(['zj2022-06', 'bbg-ZT13']);
const FREE_LESSONS_TOPICS = ['T1', 'T2', 'T3'];

// ---------- 学生名单（学号 + 姓名登录，与地球秘境/学考中心共用同一份名单） ----------
const ROSTER_FILE = process.env.GEO_ROSTER
  ? path.resolve(process.env.GEO_ROSTER)
  : path.join(DATA, 'private', 'roster.json');
const ROSTER_EXAMPLE = path.join(DATA, 'private', 'roster.example.json');
const ROSTER_FALLBACKS = [path.join(DATA, 'roster.json'), path.join(ROOT, 'roster.json'), ROSTER_EXAMPLE];
const EXTRA_FILES = [path.join(DATA, 'private', 'roster_extra.json'), path.join(DATA, 'roster_extra.json')];
const ROSTER = new Map(); // sid -> { name, cls }
let ROSTER_SOURCE = '';
function norm(s) { return String(s == null ? '' : s).replace(/[\s　]+/g, '').trim(); }
function loadRosterFile(file, target) {
  if (!fs.existsSync(file)) return 0;
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { console.error('[roster] 无法读取名单 ' + file + '：' + e.message); return 0; }
  const classes = raw && raw.classes ? raw.classes : raw;
  let n = 0;
  const add = (item, cls) => {
    const sid = norm(Array.isArray(item) ? item[0] : item && item.sid);
    const name = norm(Array.isArray(item) ? item[1] : item && item.name);
    if (!sid || !name) return;
    target.set(sid, { name, cls: cls || (Array.isArray(item) ? norm(item[2]) : norm(item && item.cls)) || '未分班' });
    n++;
  };
  if (Array.isArray(classes)) {
    classes.forEach((item) => add(item, ''));
  } else if (classes && typeof classes === 'object') {
    Object.keys(classes).forEach((cls) => {
      const list = classes[cls];
      if (!Array.isArray(list)) { console.warn('[roster] 跳过非数组班级 ' + cls + ' (' + typeof list + ') @ ' + file); return; }
      list.forEach((item) => add(item, cls));
    });
  } else {
    console.warn('[roster] 名单结构异常 @ ' + file);
  }
  return n;
}
function loadRoster() {
  ROSTER.clear();
  ROSTER_SOURCE = '';
  let n = loadRosterFile(ROSTER_FILE, ROSTER);
  if (n > 0) ROSTER_SOURCE = ROSTER_FILE;
  else {
    console.warn('[roster] 主名单无有效记录：' + ROSTER_FILE + '，尝试备用路径');
    for (const f of ROSTER_FALLBACKS) {
      n = loadRosterFile(f, ROSTER);
      if (n > 0) { ROSTER_SOURCE = f; break; }
    }
  }
  for (const f of EXTRA_FILES) loadRosterFile(f, ROSTER);
  console.log('[roster] 已加载学生名单 ' + ROSTER.size + ' 人（' + (ROSTER_SOURCE || '无') + '）');
  if (!ROSTER.size) console.error('[roster] !! 正式名单为空，学生将无法登录');
  else if (ROSTER_SOURCE === ROSTER_EXAMPLE) console.warn('[roster] 当前使用示例名单（仅用于本地体验）；请复制 data/private/roster.example.json 为 data/private/roster.json 并填入真实学生');
}
loadRoster();
function checkRoster(sid, name) {
  const s = norm(sid), n = norm(name);
  if (!s && !n) return { ok: false, reason: '请填写学号和姓名' };
  if (!s) return { ok: false, reason: '请填写学号' };
  if (!n) return { ok: false, reason: '请填写姓名' };
  const rec = ROSTER.get(s);
  if (!rec) return { ok: false, reason: '学号不在名单中，请向老师核实' };
  if (rec.name !== n) return { ok: false, reason: '学号与姓名不一致，请核对后重试' };
  return { ok: true, sid: s, name: rec.name, cls: rec.cls };
}

// ---------- 用户与进度存储 ----------
const USERS_FILE = path.join(DATA, 'users.json');
const PROG_DIR = path.join(DATA, 'progress');
const CODES_FILE = path.join(DATA, 'codes.json');
if (!fs.existsSync(PROG_DIR)) fs.mkdirSync(PROG_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, JSON.stringify({ users: [] }, null, 1));

function loadUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')).users || []; } catch { return []; }
}
function saveUsers(list) {
  fs.writeFileSync(USERS_FILE, JSON.stringify({ users: list }, null, 1));
}
function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/* 在线体验（访客）进度：只保存在服务端内存 Map，绝不写入磁盘/SQLite；前端凭证仅存页面内存，刷新即清零 */
const GUEST_USERS = new Map(); // guestUid -> user
const GUEST_PROG = new Map();  // guestUid -> prog
const GUEST_TOUCH = new Map(); // guestUid -> lastActiveMs
function isGuestUid(uid) { return typeof uid === 'string' && uid.indexOf('g_') === 0; }
setInterval(() => {
  const cutoff = Date.now() - 3 * 3600000;
  for (const [uid, t] of GUEST_TOUCH) {
    if (t < cutoff) { GUEST_TOUCH.delete(uid); GUEST_PROG.delete(uid); GUEST_USERS.delete(uid); }
  }
  if (GUEST_PROG.size > 3000) {
    const keys = Array.from(GUEST_PROG.keys()).slice(0, GUEST_PROG.size - 3000);
    keys.forEach((k) => { GUEST_PROG.delete(k); GUEST_USERS.delete(k); GUEST_TOUCH.delete(k); });
  }
}, 600000).unref();

function baseProg() {
  return { q: {}, subs: {}, day: { date: today(), count: 0, subj: 0 }, log: [], exam: {}, lessons: {} };
}
function loadProg(uid) {
  if (isGuestUid(uid)) {
    GUEST_TOUCH.set(uid, Date.now());
    if (!GUEST_PROG.has(uid)) GUEST_PROG.set(uid, baseProg());
    return GUEST_PROG.get(uid);
  }
  const f = path.join(PROG_DIR, uid + '.json');
  const base = baseProg();
  if (!fs.existsSync(f)) return base;
  try { return Object.assign(base, JSON.parse(fs.readFileSync(f, 'utf8'))); } catch { return base; }
}
function saveProg(uid, prog) {
  if (isGuestUid(uid)) { GUEST_PROG.set(uid, prog); GUEST_TOUCH.set(uid, Date.now()); return; }
  fs.writeFileSync(path.join(PROG_DIR, uid + '.json'), JSON.stringify(prog));
}

// ---------- 订阅 ----------
const PLANS = {
  free: { name: '免费版', dailyQuestions: 12, topics: FREE_LESSONS_TOPICS, subjPerDay: 1, exams: 2 },
  pro: { name: '专业版', dailyQuestions: 999, topics: null, subjPerDay: 99, exams: 999 },
};
function planOf(user) {
  if (user.plan === 'pro') {
    if (user.planUntil && user.planUntil < Date.now()) return 'free';
    return 'pro';
  }
  return 'free';
}
/* 专业版学员学习过程汇总（教师后台 / 管理页查看）：从 progress/pro_*.json 聚合，只读 */
function proStudentsReport() {
  const now = Date.now();
  const list = loadUsers().filter((u) => u.viaCode || String(u.id).indexOf('pro_') === 0 || u.plan === 'pro').map((u) => {
    const prog = loadProg(u.id);
    const qs = Object.values(prog.q || {});
    const answered = qs.length;
    const correct = qs.filter((x) => x && x.lastCorrect).length;
    const lessonsViewed = Object.keys(prog.lessons || {}).length;
    const exams = Object.entries(prog.exam || {}).map(([paper, v]) => {
      const meta = ALLP.find((p) => p.key === paper) || ALLP.find((p) => p.id === paper);
      const total = v && v.total ? Number(v.total) : null;
      return { paper, title: meta ? meta.title : paper, score: v ? v.score : null, total, pct: total && v && v.score != null ? Math.round((Number(v.score) / total) * 100) : null, at: v ? (v.at || 0) : 0 };
    }).sort((a, b) => (b.at || 0) - (a.at || 0));
    const log = Array.isArray(prog.log) ? prog.log : [];
    const daySet = new Set(log.map((l) => new Date(l.t).toISOString().slice(0, 10)));
    let lastActive = u.createdAt || 0;
    log.forEach((l) => { if ((l.t || 0) > lastActive) lastActive = l.t; });
    exams.forEach((e) => { if ((e.at || 0) > lastActive) lastActive = e.at; });
    Object.values(prog.lessons || {}).forEach((t) => { if ((t || 0) > lastActive) lastActive = t; });
    const topicAll = bank.topics.map((t) => topicStats(prog, t.code));
    const topics = topicAll.filter((t) => t.attempts > 0).map((t) => ({ code: t.code, name: t.name, mastery: t.mastery, attempts: t.attempts, acc: t.acc == null ? null : Math.round(t.acc * 100) }));
    const masteredTopics = topicAll.filter((t) => t.mastery != null && t.mastery >= 75).length;
    const examScored = exams.filter((e) => e.pct != null);
    const examAvg = examScored.length ? Math.round(examScored.reduce((s2, e) => s2 + e.pct, 0) / examScored.length) : null;
    return {
      sid: u.id, name: u.name || '专业版学员', createdAt: u.createdAt || 0, planUntil: u.planUntil || 0,
      daysLeft: u.planUntil ? Math.max(0, Math.ceil((u.planUntil - now) / 86400000)) : null,
      answered, correct, accuracy: answered ? Math.round((correct / answered) * 100) : null,
      lessonsViewed, lessonsTotal: bbgLessons.length,
      examCount: exams.length, examAvg, exams: exams.slice(0, 6),
      subj: Object.keys(prog.subs || {}).length, days: daySet.size, streak: streakOf(prog),
      topics, masteredTopics, lastActive,
    };
  });
  list.sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));
  const week = now - 7 * 86400000;
  const withExam = list.filter((x) => x.examAvg != null);
  return {
    total: list.length,
    active7: list.filter((x) => x.lastActive >= week).length,
    avgAnswered: list.length ? Math.round(list.reduce((s2, x) => s2 + x.answered, 0) / list.length) : 0,
    avgExam: withExam.length ? Math.round(withExam.reduce((s2, x) => s2 + x.examAvg, 0) / withExam.length) : null,
    list,
  };
}
function loadCodes() {
  if (!fs.existsSync(CODES_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(CODES_FILE, 'utf8')); } catch { return {}; }
}
function saveCodes(c) { fs.writeFileSync(CODES_FILE, JSON.stringify(c, null, 1)); }

// ---------- 间隔重复（FSRS 简化实现：S 稳定度(天) / D 难度(1-10) / R 可提取性） ----------
function srsInit(g) { return { S: [0.5, 1.2, 3.0, 6.0][g - 1], D: Math.min(10, Math.max(1, 5.2 - 1.1 * (g - 3))), last: 0, reps: 0, lapses: 0 }; }
function srsReview(prev, g, now) {
  const st = prev ? { ...prev } : srsInit(g);
  const elapsed = st.last ? Math.max(0, (now - st.last) / 86400000) : 0;
  const R = st.last ? Math.pow(0.9, elapsed / Math.max(0.3, st.S)) : 0.9;
  let S = st.S, D = st.D;
  if (g === 1) {
    S = Math.max(0.4, S * 0.35);
    D = Math.min(10, D + 0.9);
  } else {
    const boost = g === 2 ? 1.25 : g === 3 ? 1.9 : 2.7;
    S = S * (1 + boost * (1 - R) * 0.9) * (g === 4 ? 1.12 : 1);
    D = Math.max(1, D + (g === 2 ? 0.4 : g === 3 ? -0.2 : -0.45));
  }
  return {
    S: Math.round(S * 100) / 100,
    D: Math.round(D * 100) / 100,
    last: now,
    due: now + S * 86400000,
    reps: st.reps + 1,
    lapses: st.lapses + (g === 1 ? 1 : 0),
  };
}

// ---------- 工具 ----------
function json(res, code, obj, headers) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let buf = '';
    req.on('data', (c) => { buf += c; if (buf.length > 2e6) req.destroy(); });
    req.on('end', () => { try { resolve(buf ? JSON.parse(buf) : {}); } catch { resolve({}); } });
  });
}
function sanitizeQ(q) {
  return {
    id: q.id, no: q.no, paper: q.paper, paperTitle: q.paperTitle, type: q.type, score: q.score,
    stem: q.stem, options: q.options, optionImages: q.optionImages || [], optionFigure: q.optionFigure || null, images: q.images, material: q.material, tables: q.tables,
    group: q.group, topic: q.topic, topicName: q.topicName, source: q.source || '', lesson: q.lesson || null,
  };
}
function sanitizeSub(s) {
  return {
    id: s.id, no: s.no, paper: s.paper, paperTitle: s.paperTitle, score: s.score, head: s.head,
    material: s.material, images: s.images, tables: s.tables, topic: s.topic, topicName: s.topicName,
    subs: s.subs.map((x) => ({ no: x.no, stem: x.stem, score: x.score, topic: x.topic })),
  };
}
function splitPoints(answer) {
  if (!answer) return [];
  const pick = (arr, min) => arr.map((s) => s.replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, '').trim()).filter((s) => s.length >= min);
  let parts = pick(answer.split(/[；;。\n]+/), 3);
  if (parts.length <= 1) parts = pick(answer.split(/[，,]+/), 3);
  if (parts.length <= 1) parts = pick(answer.split(/\s+/), 3);
  return parts.length ? parts : [answer.trim()];
}

// ---------- 会话 ----------
const sessions = new Map(); // token -> { uid, t }（带最后活跃时间，定期清理防止内存无限增长）
const SESSION_TTL = 12 * 3600 * 1000;
const SESSION_MAX = 20000;
function touchSession(tok, uid) {
  sessions.set(tok, { uid, t: Date.now() });
  /* 访客反复申请新身份时限制会话表规模：超限时淘汰最早建立的会话 */
  if (sessions.size > SESSION_MAX) {
    let n = sessions.size - SESSION_MAX;
    for (const k of sessions.keys()) { sessions.delete(k); if (--n <= 0) break; }
  }
}
function sessUid(tok) {
  if (!tok) return null;
  const s = sessions.get(tok);
  if (!s) return null;
  if (typeof s === 'string') return s;
  if (Date.now() - (s.t || 0) > SESSION_TTL) { sessions.delete(tok); return null; }
  s.t = Date.now();
  return s.uid;
}
setInterval(() => {
  const now = Date.now();
  for (const [tok, s] of sessions) {
    if (s && typeof s === 'object' && now - (s.t || 0) > SESSION_TTL) sessions.delete(tok);
  }
}, 600000).unref();
function uidFromReq(req) {
  /* 优先使用前端显式携带的 x-auth-token（访客或专业版令牌），避免被浏览器里残留的共享 cookie 串号 */
  const h = String(req.headers['x-auth-token'] || '').trim();
  if (h) return sessUid(h);
  const ck = req.headers.cookie || '';
  const m = ck.match(/(?:^|;\s*)sid=([a-f0-9]{24,})/);
  if (!m) return null;
  return sessUid(m[1]);
}
/* 激活码接口防爆破：同一来源每分钟失败超过 20 次则暂时拒绝（成功不计数，避免误伤正常开通） */
const PRO_FAIL = new Map();
function proLoginBlocked(ip) {
  const r = PRO_FAIL.get(ip);
  return !!(r && r.until > Date.now() && r.n >= 20);
}
function proLoginFail(ip) {
  const now = Date.now();
  let r = PRO_FAIL.get(ip);
  if (!r || r.until < now) r = { n: 0, until: now + 60000 };
  r.n += 1;
  PRO_FAIL.set(ip, r);
  if (PRO_FAIL.size > 5000) PRO_FAIL.clear();
}
/* 管理密钥常量时间比对，避免计时侧信道 */
function adminKeyOk(req) {
  const got = Buffer.from(String(req.headers['x-admin-key'] || ''), 'utf8');
  const want = Buffer.from(ADMIN_KEY, 'utf8');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function setCookie(res, sid) {
  res.setHeader('Set-Cookie', 'sid=' + sid + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000');
}
function clearCookie(res) {
  res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

// ---------- 业务 ----------
function ensureDay(prog) {
  const t = today();
  if (!prog.day || prog.day.date !== t) prog.day = { date: t, count: 0, subj: 0 };
  return prog;
}

function masteryOf(attempts, correct, avgS) {
  if (!attempts) return null;
  const retention = Math.min(1, avgS / 14);
  return Math.round(100 * (0.55 * (correct / attempts) + 0.45 * retention));
}

function topicStats(prog, code) {
  const qs = ALLQ.filter((q) => q.topic === code);
  let attempts = 0, correct = 0, sumS = 0, n = 0, due = 0;
  const now = Date.now();
  for (const q of qs) {
    const st = prog.q[q.id];
    if (!st) continue;
    attempts++;
    if (st.lastCorrect) correct++;
    sumS += st.S; n++;
    if (st.due <= now) due++;
  }
  const avgS = n ? sumS / n : 0;
  return { code, name: TOPIC_NAME[code], total: qs.length, attempts, correct, acc: attempts ? correct / attempts : null, avgS: Math.round(avgS * 10) / 10, due, mastery: masteryOf(attempts, correct, avgS) };
}

function lessonStats(prog, lesson) {
  const qs = ALLQ.filter((q) => q.lesson === lesson.id);
  let attempts = 0, correct = 0, sumS = 0, n = 0, due = 0;
  const now = Date.now();
  for (const q of qs) {
    const st = prog.q[q.id];
    if (!st) continue;
    attempts++;
    if (st.lastCorrect) correct++;
    sumS += st.S; n++;
    if (st.due <= now) due++;
  }
  const avgS = n ? sumS / n : 0;
  const seen = !!(prog.lessons && prog.lessons[lesson.id]);
  return {
    id: lesson.id, total: qs.length, attempts, correct, due,
    mastery: masteryOf(attempts, correct, avgS), seen,
    status: masteryOf(attempts, correct, avgS) >= 80 ? 'mastered' : (attempts > 0 ? 'learning' : (seen ? 'read' : 'new')),
  };
}

function pickPractice(prog, code, limit, now, lessonId) {
  let pool = ALLQ.filter((q) => (lessonId ? q.lesson === lessonId : q.topic === code));
  const due = [], fresh = [], rest = [];
  for (const q of pool) {
    const st = prog.q[q.id];
    if (!st) fresh.push(q);
    else if (st.due <= now) due.push(q);
    else rest.push(q);
  }
  due.sort((a, b) => prog.q[a.id].due - prog.q[b.id].due);
  rest.sort((a, b) => (prog.q[a.id].due || 0) - (prog.q[b.id].due || 0));
  return due.concat(fresh, rest).slice(0, limit);
}

function recordAnswer(prog, q, choice, confident, ms, now) {
  const correct = q.answer === choice;
  let grade;
  if (!correct) grade = 1;
  else if (!confident) grade = 2;
  else if (ms && ms < 8000) grade = 4;
  else grade = 3;
  const prev = prog.q[q.id];
  const st = srsReview(prev, grade, now);
  st.lastCorrect = correct;
  st.lastChoice = choice;
  st.errTag = prev && prev.errTag ? prev.errTag : null;
  prog.q[q.id] = st;
  prog.log.push({ t: now, qid: q.id, topic: q.topic, lesson: q.lesson || null, correct, ms: ms || 0, confident: !!confident });
  if (prog.log.length > 4000) prog.log = prog.log.slice(-3000);
  return { correct, st, grade };
}

function streakOf(prog) {
  const days = new Set(prog.log.map((l) => {
    const d = new Date(l.t);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }));
  const d = new Date();
  const fmt = (x) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  if (!days.has(fmt(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(fmt(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function nextLessonOf(prog, limits) {
  const pool = LESSONS_SORTED.filter((l) => !limits.topics || limits.topics.includes(l.topic));
  let best = null;
  for (const l of pool) {
    const st = lessonStats(prog, l);
    if (st.mastery == null || st.mastery < 80) {
      if (!best) best = { lesson: l, stats: st };
      // 优先未学过的课时；否则取掌握度最低
      if (st.attempts === 0) { best = { lesson: l, stats: st }; break; }
      if (best.stats.mastery == null) best = { lesson: l, stats: st };
      else if (st.mastery < best.stats.mastery) best = { lesson: l, stats: st };
    }
  }
  if (!best) {
    let low = null;
    for (const l of pool) {
      const st = lessonStats(prog, l);
      if (!low || (st.mastery || 0) < (low.stats.mastery || 0)) low = { lesson: l, stats: st };
    }
    best = low;
  }
  if (!best) return null;
  return {
    id: best.lesson.id, no: best.lesson.no, title: best.lesson.title,
    partName: best.lesson.partName, chapter: best.lesson.chapter,
    topic: best.lesson.topic, topicName: best.lesson.topicName,
    mastery: best.stats.mastery, attempts: best.stats.attempts, total: best.stats.total,
  };
}

function recommendPaper(prog, nextLesson) {
  const exams = ALLP.filter((p) => p.kind !== 'lesson');
  if (nextLesson) {
    const hit = exams.find((p) => p.topic === nextLesson.topic && p.kind === 'zhuanti');
    if (hit) return hit;
  }
  return exams.find((p) => p.kind === 'zhengti') || exams[0];
}

function pubUser(u) {
  return { id: u.id, sid: u.sid || u.id, name: u.name, cls: u.cls || '', plan: u.plan, planUntil: u.planUntil || 0, createdAt: u.createdAt, guest: !!u.guest };
}
function newToken() { return crypto.randomBytes(20).toString('hex'); }
function proUidForCode(code) { return 'pro_' + crypto.createHash('sha256').update('jw-code:' + code).digest('hex').slice(0, 12); }
/* 用激活码开通（首次）或找回（再次输入）专业版档案。返回 { status, body } */
function loginWithProCode(rawCode, fromUid) {
  const code = String(rawCode || '').trim().toUpperCase();
  const codes = loadCodes();
  const c = codes[code];
  if (!c) return { status: 404, body: { ok: false, error: '激活码无效，请核对后重试' } };
  const days = c.days === undefined ? 180 : Number(c.days);
  let uid = c.usedBy || null;
  let firstActivate = false;
  const users = loadUsers();
  if (uid) {
    const u = users.find((x) => x.id === uid);
    if (!u) { uid = null; } // 档案丢失时允许凭码重建（罕见兜底）
  }
  if (!uid) {
    firstActivate = true;
    uid = proUidForCode(code);
    const planUntil = days > 0 ? Date.now() + days * 86400000 : 0;
    let user = users.find((x) => x.id === uid);
    if (!user) {
      user = { id: uid, sid: uid, name: '专业版学员', cls: '云端存档', plan: 'pro', planUntil, createdAt: Date.now(), viaCode: true };
      users.push(user);
    } else {
      user.plan = 'pro';
      user.planUntil = days > 0 ? Math.max(Date.now(), user.planUntil || 0) + days * 86400000 : 0;
    }
    saveUsers(users);
    c.usedBy = uid; c.usedAt = c.usedAt || Date.now();
    saveCodes(codes);
    /* 若当前是访客会话且内存里已有本次做题进度，首次开通时迁移到专业版云端档案 */
    if (isGuestUid(fromUid) && GUEST_PROG.has(fromUid)) {
      saveProg(uid, GUEST_PROG.get(fromUid));
    }
    uid = user.id;
  }
  const user = users.find((x) => x.id === uid);
  if (!user) return { status: 500, body: { ok: false, error: '专业版档案读取失败' } };
  if (user.planUntil && user.planUntil < Date.now()) {
    return { status: 403, body: { ok: false, error: '该专业版档案已到期（到期日 ' + new Date(user.planUntil).toLocaleDateString('zh-CN') + '）。如需继续使用，请联系老师续期。' } };
  }
  const tok = newToken();
  touchSession(tok, user.id);
  return { status: 200, body: { ok: true, token: tok, firstActivate, needName: !user.name || user.name === '专业版学员', message: firstActivate ? (days > 0 ? '已开通专业版 ' + days + ' 天，云端进度已开始保存' : '已开通专业版（永久有效），云端进度已开始保存') : '已找回你的专业版进度' + (user.planUntil ? '（有效期至 ' + new Date(user.planUntil).toLocaleDateString('zh-CN') + '）' : '（永久有效）'), user: pubUser(user), plan: 'pro', planUntil: user.planUntil } };
}

// ---------- 路由 ----------
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;
  if (p.startsWith('/api/')) {
    try { await handleApi(req, res, p, u); }
    catch (e) { console.error('[api]', p, e); json(res, 500, { ok: false, error: '服务器内部错误：' + e.message }); }
    return;
  }
  serveStatic(req, res, p);
});

async function handleApi(req, res, p, u) {
  const method = req.method;

  if (p === '/api/auth/register' && method === 'POST') {
    return json(res, 403, { ok: false, error: '本站不使用邮箱注册，请用老师发放的学号和本人姓名登录' });
  }

  if (p === '/api/auth/login' && method === 'POST') {
    const b = await readBody(req);
    const chk = checkRoster(b.sid, b.name);
    if (!chk.ok) return json(res, 401, { ok: false, error: chk.reason });
    const users = loadUsers();
    let user = users.find((x) => x.id === chk.sid);
    if (!user) {
      user = { id: chk.sid, sid: chk.sid, name: chk.name, cls: chk.cls, plan: 'free', planUntil: 0, createdAt: Date.now() };
      users.push(user);
      saveUsers(users);
    } else if (user.name !== chk.name || user.cls !== chk.cls) {
      user.name = chk.name; user.cls = chk.cls; saveUsers(users);
    }
    const sess = crypto.randomBytes(16).toString('hex');
    touchSession(sess, user.id);
    setCookie(res, sess);
    return json(res, 200, { ok: true, user: pubUser(user) });
  }

  /* 专业版公开信息（价格、收款码位置、联系方式） */
  if (p === '/api/pro/info' && method === 'GET') {
    return json(res, 200, { ok: true, demo: DEMO_MODE, price: PRO_INFO.price, contact: PRO_INFO.contact, payQr: PRO_INFO.payQr, contactQr: PRO_INFO.contactQr });
  }

  /* 在线演示访客：免登录、全功能开放，进度仅存内存（前端仅存页面内存，刷新即清零） */
  if (p === '/api/auth/guest' && method === 'POST') {
    if (!DEMO_MODE) return json(res, 403, { ok: false, error: '访客体验仅在在线演示模式下开放' });
    const id = 'g_' + crypto.randomBytes(8).toString('hex');
    const user = { id, sid: id, name: '体验访客', cls: '在线体验', plan: 'free', planUntil: 0, createdAt: Date.now(), guest: true };
    GUEST_USERS.set(id, user);
    GUEST_TOUCH.set(id, Date.now());
    GUEST_PROG.set(id, baseProg());
    const tok = newToken();
    touchSession(tok, id);
    return json(res, 200, { ok: true, token: tok, guest: true, user: pubUser(user) });
  }

  /* 激活码即凭证：首次输入开通云端档案，以后任何设备输入同一码即可找回进度 */
  if (p === '/api/pro/login' && method === 'POST') {
    const ip = (req.socket && req.socket.remoteAddress) || '';
    if (proLoginBlocked(ip)) return json(res, 429, { ok: false, error: '激活码尝试过于频繁，请 1 分钟后再试' });
    const b = await readBody(req);
    const r = loginWithProCode(b.code, uidFromReq(req));
    if (r.status !== 200) proLoginFail(ip);
    return json(res, r.status, r.body);
  }

  /* 教师管理接口：需配置环境变量 ADMIN_KEY，用于在线生成/查询激活码与全量备份专业版数据 */
  if (p === '/api/admin/pro' && method === 'POST') {
    if (!ADMIN_KEY || !adminKeyOk(req)) {
      return json(res, 403, { ok: false, error: '未配置管理密钥或密钥不正确（服务端需设置环境变量 ADMIN_KEY）' });
    }
    const b = await readBody(req);
    if (b.action === 'generate') {
      const rawDays = Number(b.days);
      const days = Number.isFinite(rawDays) ? Math.min(3650, Math.max(0, Math.floor(rawDays))) : 180;
      const count = Math.min(200, Math.max(1, Number(b.count) || 5));
      const codes = loadCodes();
      const made = [];
      for (let i = 0; i < count; i++) {
        const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
        const code = 'JW-' + raw.slice(0, 4) + '-' + raw.slice(4, 8) + '-' + raw.slice(8, 12);
        codes[code] = { days, createdAt: Date.now(), usedBy: null, usedAt: null };
        made.push(code);
      }
      saveCodes(codes);
      return json(res, 200, { ok: true, made, days, total: Object.keys(codes).length });
    }
    if (b.action === 'list') {
      const codes = loadCodes();
      const users = loadUsers();
      const list = Object.entries(codes).map(([code, c]) => {
        const u = users.find((x) => x.id === c.usedBy);
        return { code, days: c.days, activated: !!c.usedBy, usedAt: c.usedAt || 0, planUntil: u ? u.planUntil || 0 : 0 };
      });
      return json(res, 200, { ok: true, total: list.length, list });
    }
    if (b.action === 'delete') {
      const code = String(b.code || '').trim().toUpperCase();
      if (!code) return json(res, 400, { ok: false, error: '缺少激活码' });
      const codes = loadCodes();
      if (!codes[code]) return json(res, 404, { ok: false, error: '激活码不存在' });
      const usedBy = codes[code].usedBy;
      delete codes[code];
      saveCodes(codes);
      if (usedBy) {
        const users = loadUsers().filter((x) => x.id !== usedBy);
        saveUsers(users);
      }
      return json(res, 200, { ok: true, code, total: Object.keys(codes).length });
    }
    if (b.action === 'export') {
      const codes = loadCodes();
      const users = loadUsers();
      const prog = {};
      if (fs.existsSync(PROG_DIR)) {
        for (const f of fs.readdirSync(PROG_DIR)) {
          if (f.endsWith('.json')) { try { prog[f] = JSON.parse(fs.readFileSync(path.join(PROG_DIR, f), 'utf8')); } catch (e) {} }
        }
      }
      return json(res, 200, { ok: true, exportedAt: Date.now(), codes, users, prog });
    }
    if (b.action === 'report') {
      return json(res, 200, Object.assign({ ok: true }, proStudentsReport()));
    }
    if (b.action === 'import') {
      if (!b.data || typeof b.data !== 'object' || !b.data.codes || !b.data.users) return json(res, 400, { ok: false, error: '备份格式不正确' });
      saveCodes(b.data.codes);
      saveUsers(b.data.users.users || b.data.users);
      const ulist = Array.isArray(b.data.users) ? b.data.users : (b.data.users.users || []);
      saveUsers(ulist);
      if (b.data.prog && typeof b.data.prog === 'object') {
        for (const [fn, content] of Object.entries(b.data.prog)) {
          if (/^pro_[a-f0-9]+\.json$/.test(fn)) fs.writeFileSync(path.join(PROG_DIR, fn), JSON.stringify(content));
        }
      }
      return json(res, 200, { ok: true, message: '专业版备份已恢复' });
    }
    return json(res, 400, { ok: false, error: '不支持的 action' });
  }

  if (p === '/api/auth/logout' && method === 'POST') {
    const ck = req.headers.cookie || '';
    const m = ck.match(/sid=([a-f0-9]{24,})/);
    if (m) sessions.delete(m[1]);
    clearCookie(res);
    return json(res, 200, { ok: true });
  }

  if (p === '/api/health') {
    return json(res, 200, { ok: true, questions: ALLQ.length, subjectives: ALLS.length, lessons: bbgLessons.length, papers: ALLP.length, roster: ROSTER.size, rosterExample: ROSTER_SOURCE === ROSTER_EXAMPLE, demo: DEMO_MODE, demoAccount: DEMO_MODE ? demoAccount() : null });
  }

  // ---- 以下需要登录 ----
  const uid = uidFromReq(req);
  if (!uid) return json(res, 401, { ok: false, error: '请先登录' });
  let user = null;
  let users = [];
  if (isGuestUid(uid)) {
    user = GUEST_USERS.get(uid) || null;
  } else {
    users = loadUsers();
    user = users.find((x) => x.id === uid) || null;
  }
  if (!user) return json(res, 401, { ok: false, error: '账号不存在，请重新登录' });
  /* 访客（体验模式）：所有功能/课时/试卷全部开放、不限量；但进度不落盘 */
  const plan = user.guest ? 'pro' : planOf(user);
  const limits = PLANS[plan];
  const pubPlan = user.guest ? 'guest' : plan;
  const prog = ensureDay(loadProg(uid));

  /* 专业版学员设置昵称（激活码登录后调用） */
  if (p === '/api/pro/profile' && method === 'POST') {
    if (user.guest) return json(res, 403, { ok: false, error: '请先开通专业版后再设置昵称' });
    const b = await readBody(req);
    const nm = String(b.name || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 16);
    if (!nm) return json(res, 400, { ok: false, error: '请输入昵称（1~16 个字）' });
    user.name = nm;
    saveUsers(users);
    return json(res, 200, { ok: true, name: nm });
  }

  if (p === '/api/me' && method === 'GET') {
    const now = Date.now();
    const topics = bank.topics.map((t) => topicStats(prog, t.code));
    const lessons = LESSONS_SORTED.map((l) => {
      const st = lessonStats(prog, l);
      return { id: l.id, no: l.no, title: l.title, part: l.part, partName: l.partName, chapter: l.chapter, topic: l.topic, topicName: l.topicName, mastery: st.mastery, attempts: st.attempts, total: st.total, seen: st.seen, status: st.status };
    });
    const dueTotal = Object.values(prog.q).filter((s) => s.due <= now).length;
    const days = new Set(prog.log.map((l) => new Date(l.t).toISOString().slice(0, 10))).size;
    const nextLesson = nextLessonOf(prog, limits);
    const recPaper = recommendPaper(prog, nextLesson);
    const weakTopic = topics.filter((t) => (!limits.topics || limits.topics.includes(t.code)) && t.attempts > 0).sort((a, b) => (a.mastery || 0) - (b.mastery || 0))[0]
      || topics.filter((t) => !limits.topics || limits.topics.includes(t.code)).sort((a, b) => (a.mastery == null ? -1 : a.mastery) - (b.mastery == null ? -1 : b.mastery))[0] || null;
    return json(res, 200, {
      ok: true, user: pubUser(user), plan: pubPlan, planName: user.guest ? '体验版（全功能开放）' : limits.name,
      limits: { daily: limits.dailyQuestions, topics: limits.topics, subjPerDay: limits.subjPerDay, exams: limits.exams },
      today: prog.day, dueTotal, days, streak: streakOf(prog), answered: Object.keys(prog.q).length,
      topics, lessons, nextLesson,
      weakTopic: weakTopic ? { code: weakTopic.code, name: weakTopic.name, mastery: weakTopic.mastery, total: weakTopic.total } : null,
      recommendPaper: recPaper ? { key: recPaper.key, title: recPaper.title, kind: recPaper.kind, minutes: recPaper.minutes || 40, choiceCount: recPaper.choiceCount } : null,
    });
  }

  if (p === '/api/meta' && method === 'GET') {
    return json(res, 200, {
      ok: true, plan: pubPlan,
      topics: bank.topics.map((t) => {
        const st = topicStats(prog, t.code);
        return {
          code: t.code, name: t.name,
          choiceCount: ALLQ.filter((q) => q.topic === t.code).length,
          subCount: ALLS.reduce((n, s) => n + s.subs.filter((x) => x.topic === t.code).length, 0),
          mastery: st.mastery, attempts: st.attempts, due: st.due,
          locked: limits.topics ? !limits.topics.includes(t.code) : false,
        };
      }),
      papers: ALLP.map((x) => ({
        key: x.key, title: x.title, date: x.date || '', kind: x.kind || 'zhengti',
        choiceCount: x.choiceCount, subCount: x.subCount, minutes: x.minutes || 40,
        topic: x.topic || '', topicName: x.topicName || '', part: x.part || '', partName: x.partName || '',
        locked: plan === 'free' && !FREE_PAPERS.has(x.key),
      })),
      lessons: LESSONS_SORTED.map((l) => {
        const st = lessonStats(prog, l);
        return { id: l.id, no: l.no, title: l.title, part: l.part, partName: l.partName, chapter: l.chapter, topic: l.topic, topicName: l.topicName, choiceCount: l.choiceCount, subCount: l.subCount, mastery: st.mastery, attempts: st.attempts, status: st.status };
      }),
    });
  }

  if (p === '/api/lessons' && method === 'GET') {
    const list = LESSONS_SORTED.map((l) => {
      const st = lessonStats(prog, l);
      return {
        id: l.id, no: l.no, title: l.title, part: l.part, partName: l.partName,
        chapter: l.chapter, topic: l.topic, topicName: l.topicName,
        standard: l.standard, goals: l.goals,
        choiceCount: l.choiceCount, subCount: l.subCount,
        mastery: st.mastery, attempts: st.attempts, total: st.total, due: st.due, seen: st.seen, status: st.status,
        locked: limits.topics ? !limits.topics.includes(l.topic) : false,
      };
    });
    return json(res, 200, { ok: true, lessons: list });
  }

  if (p.startsWith('/api/lesson/') && p !== '/api/lesson/seen' && method === 'GET') {
    const id = p.split('/')[3];
    const lesson = LESSON_MAP.get(id);
    if (!lesson) return json(res, 404, { ok: false, error: '课时不存在' });
    const st = lessonStats(prog, lesson);
    const qs = ALLQ.filter((q) => q.lesson === id).sort((a, b) => a.no - b.no).map((q) => ({
      id: q.id, no: q.no, type: q.type, stem: q.stem.slice(0, 80), score: q.score,
      done: !!prog.q[q.id], correct: prog.q[q.id] ? !!prog.q[q.id].lastCorrect : null,
    }));
    const subs = ALLS.filter((s) => s.lesson === id).map((s) => ({ id: s.id, no: s.no, score: s.score, stem: (s.head || '').slice(0, 80), subs: s.subs.length }));
    const related = ALLP.filter((x) => x.kind !== 'lesson' && x.topic === lesson.topic).slice(0, 4).map((x) => ({ key: x.key, title: x.title, kind: x.kind, choiceCount: x.choiceCount, subCount: x.subCount, minutes: x.minutes || 40, locked: plan === 'free' && !FREE_PAPERS.has(x.key) }));
    return json(res, 200, {
      ok: true, lesson, stats: st, questions: qs, subjectives: subs, related,
      locked: limits.topics ? !limits.topics.includes(lesson.topic) : false,
    });
  }

  if (p === '/api/lesson/seen' && method === 'POST') {
    const b = await readBody(req);
    if (!LESSON_MAP.has(b.id)) return json(res, 404, { ok: false, error: '课时不存在' });
    prog.lessons = prog.lessons || {};
    prog.lessons[b.id] = Date.now();
    saveProg(uid, prog);
    return json(res, 200, { ok: true, id: b.id });
  }

  if (p.startsWith('/api/topic/') && method === 'GET') {
    const code = p.split('/')[3];
    if (!TOPIC_NAME[code]) return json(res, 404, { ok: false, error: '专题不存在' });
    const locked = limits.topics ? !limits.topics.includes(code) : false;
    const st = topicStats(prog, code);
    return json(res, 200, {
      ok: true, code, name: TOPIC_NAME[code], locked, stats: st,
      knowledge: knowledge[code] || null,
      lessons: LESSONS_SORTED.filter((l) => l.topic === code).map((l) => ({ id: l.id, no: l.no, title: l.title, mastery: lessonStats(prog, l).mastery })),
      recent: ALLQ.filter((q) => q.topic === code).slice(0, 6).map((q) => ({ id: q.id, paper: q.paperTitle, stem: q.stem.slice(0, 60) })),
    });
  }

  if (p === '/api/practice' && method === 'GET') {
    const lessonId = u.searchParams.get('lesson');
    const code = u.searchParams.get('topic') || 'T1';
    const limit = Math.min(20, Number(u.searchParams.get('limit')) || 8);
    let topicCode = code;
    if (lessonId) {
      const l = LESSON_MAP.get(lessonId);
      if (!l) return json(res, 404, { ok: false, error: '课时不存在' });
      topicCode = l.topic;
    } else if (!TOPIC_NAME[code]) {
      return json(res, 404, { ok: false, error: '专题不存在' });
    }
    if (limits.topics && !limits.topics.includes(topicCode)) {
      return json(res, 402, { ok: false, code: 'LOCKED_TOPIC', error: '该内容属于专业版，升级后解锁全部课时与专题' });
    }
    const left = limits.dailyQuestions - prog.day.count;
    if (left <= 0) return json(res, 402, { ok: false, code: 'DAILY_LIMIT', error: '今日免费题量已用完（' + limits.dailyQuestions + ' 题），升级专业版可无限练习' });
    const items = pickPractice(prog, topicCode, Math.min(limit, left), Date.now(), lessonId);
    const l = lessonId ? LESSON_MAP.get(lessonId) : null;
    return json(res, 200, { ok: true, topic: topicCode, topicName: TOPIC_NAME[topicCode], lesson: lessonId || null, lessonTitle: l ? ('课时' + l.no + ' ' + l.title) : '', items: items.map(sanitizeQ), left, limit });
  }

  if (p === '/api/adaptive' && method === 'GET') {
    const limit = Math.min(16, Number(u.searchParams.get('limit')) || 8);
    const now = Date.now();
    const left = limits.dailyQuestions - prog.day.count;
    if (left <= 0) return json(res, 402, { ok: false, code: 'DAILY_LIMIT', error: '今日免费题量已用完，升级专业版可无限练习' });
    const allowed = ALLQ.filter((q) => !limits.topics || limits.topics.includes(q.topic));
    const due = allowed.filter((q) => prog.q[q.id] && prog.q[q.id].due <= now).sort((a, b) => prog.q[a.id].due - prog.q[b.id].due);
    const fresh = allowed.filter((q) => !prog.q[q.id]);
    // 弱专题优先
    const topicRank = bank.topics.map((t) => topicStats(prog, t.code))
      .filter((t) => !limits.topics || limits.topics.includes(t.code))
      .sort((a, b) => (a.mastery == null ? -1 : a.mastery) - (b.mastery == null ? -1 : b.mastery));
    const picked = [];
    const seen = new Set();
    const push = (q) => { if (q && !seen.has(q.id) && picked.length < Math.min(limit, left)) { seen.add(q.id); picked.push(q); } };
    due.slice(0, 4).forEach(push);
    for (const t of topicRank) {
      if (picked.length >= Math.min(limit, left)) break;
      const weakPool = allowed.filter((q) => q.topic === t.code && (!prog.q[q.id] || !prog.q[q.id].lastCorrect));
      weakPool.slice(0, 2).forEach(push);
    }
    fresh.forEach((q) => { if (picked.length < Math.min(limit, left)) push(q); });
    allowed.forEach((q) => { if (picked.length < Math.min(limit, left)) push(q); });
    return json(res, 200, { ok: true, items: picked.map(sanitizeQ), left, dueCount: due.length, weak: topicRank.slice(0, 3).map((t) => ({ code: t.code, name: t.name, mastery: t.mastery })) });
  }

  if (p === '/api/due' && method === 'GET') {
    const limit = Math.min(30, Number(u.searchParams.get('limit')) || 10);
    const now = Date.now();
    const due = ALLQ.filter((q) => prog.q[q.id] && prog.q[q.id].due <= now)
      .sort((a, b) => prog.q[a.id].due - prog.q[b.id].due).slice(0, limit);
    return json(res, 200, { ok: true, items: due.map(sanitizeQ) });
  }

  if (p === '/api/answer' && method === 'POST') {
    const b = await readBody(req);
    const q = QMAP.get(b.qid);
    if (!q) return json(res, 404, { ok: false, error: '题目不存在' });
    if (!['A', 'B', 'C', 'D'].includes(b.choice)) return json(res, 400, { ok: false, error: '请选择一个选项' });
    const now = Date.now();
    const r = recordAnswer(prog, q, b.choice, !!b.confident, Number(b.ms) || 0, now);
    prog.day.count += 1;
    saveProg(uid, prog);
    const left = Math.max(0, limits.dailyQuestions - prog.day.count);
    return json(res, 200, {
      ok: true, correct: r.correct, answer: q.answer, analysis: q.analysis || null,
      state: { S: r.st.S, D: r.st.D, due: r.st.due, reps: r.st.reps, lapses: r.st.lapses },
      nextDueDays: Math.round((r.st.due - now) / 8640000) / 10,
      left,
    });
  }

  if (p === '/api/errortag' && method === 'POST') {
    const b = await readBody(req);
    const st = prog.q[b.qid];
    if (!st) return json(res, 404, { ok: false, error: '尚未作答' });
    st.errTag = String(b.tag || '').slice(0, 20);
    saveProg(uid, prog);
    return json(res, 200, { ok: true });
  }

  if (p === '/api/subjective' && method === 'GET') {
    const code = u.searchParams.get('topic');
    const limit = Math.min(5, Number(u.searchParams.get('limit')) || 2);
    if (limits.topics && code && !limits.topics.includes(code)) {
      return json(res, 402, { ok: false, code: 'LOCKED_TOPIC', error: '该专题属于专业版内容' });
    }
    const pool = ALLS.filter((s) => !code || s.subs.some((x) => x.topic === code));
    const items = pool.slice(0, limit).map(sanitizeSub);
    return json(res, 200, { ok: true, items, leftSubj: Math.max(0, limits.subjPerDay - prog.day.subj) });
  }

  if (p === '/api/subjective/check' && method === 'POST') {
    const b = await readBody(req);
    const s = SMAP.get(b.id);
    if (!s) return json(res, 404, { ok: false, error: '题目不存在' });
    const sub = s.subs.find((x) => x.no === Number(b.subNo));
    if (!sub) return json(res, 404, { ok: false, error: '小问不存在' });
    const points = splitPoints(sub.answer || '');
    if (!Array.isArray(b.hits)) {
      return json(res, 200, { ok: true, points, score: sub.score });
    }
    const hits = b.hits;
    if (prog.day.subj >= limits.subjPerDay) {
      return json(res, 402, { ok: false, code: 'DAILY_LIMIT', error: '今日综合题自评额度已用完（免费版每天 ' + limits.subjPerDay + ' 小问）' });
    }
    const got = points.length ? Math.round((sub.score * hits.filter(Boolean).length) / points.length * 10) / 10 : 0;
    const now = Date.now();
    const key = s.id + '#' + sub.no;
    prog.subs[key] = { last: now, score: got, full: sub.score, hits: hits.filter(Boolean).length, total: points.length };
    prog.day.subj += 1;
    saveProg(uid, prog);
    return json(res, 200, { ok: true, points, got, full: sub.score, answer: sub.answer, analysis: sub.analysis || null, rubric: sub.rubric || null, pitfall: sub.pitfall || null });
  }

  if (p === '/api/report' && method === 'GET') {
    const now = Date.now();
    const topics = bank.topics.map((t) => topicStats(prog, t.code));
    const lessons = LESSONS_SORTED.map((l) => {
      const st = lessonStats(prog, l);
      return { id: l.id, no: l.no, title: l.title, partName: l.partName, mastery: st.mastery, attempts: st.attempts, total: st.total, status: st.status };
    });
    const tags = {};
    for (const st of Object.values(prog.q)) if (st.errTag) tags[st.errTag] = (tags[st.errTag] || 0) + 1;
    const log = prog.log.slice(-200);
    const total = prog.log.length;
    const correct = prog.log.filter((l) => l.correct).length;
    const avgMs = total ? Math.round(prog.log.reduce((a, l) => a + (l.ms || 0), 0) / total / 100) / 10 : 0;
    const slowWrong = log.filter((l) => !l.correct && l.ms > 60000).length;
    const fastWrong = log.filter((l) => !l.correct && l.ms < 15000).length;
    const unsureRight = log.filter((l) => l.correct && !l.confident).length;
    const weakLessons = lessons.filter((l) => l.mastery != null && l.mastery < 80).sort((a, b) => (a.mastery || 0) - (b.mastery || 0)).slice(0, 5);
    return json(res, 200, {
      ok: true, plan,
      topics, lessons: lessons.filter((l) => l.attempts > 0),
      weakLessons,
      errTags: Object.entries(tags).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count),
      total, correct, accuracy: total ? Math.round((correct / total) * 1000) / 10 : null, avgSec: avgMs,
      slowWrong, fastWrong, unsureRight,
      subs: Object.values(prog.subs),
      streak: streakOf(prog),
    });
  }

  if (p === '/api/exam' && method === 'GET') {
    const key = u.searchParams.get('paper');
    const meta = ALLP.find((x) => x.key === key);
    if (!meta) return json(res, 404, { ok: false, error: '试卷不存在' });
    if (plan === 'free' && !FREE_PAPERS.has(key)) {
      return json(res, 402, { ok: false, code: 'LOCKED_PAPER', error: '该套试卷属于专业版内容，升级后可练全部真题与模块卷' });
    }
    const qs = ALLQ.filter((q) => q.paper === key).sort((a, b) => a.no - b.no);
    return json(res, 200, { ok: true, paper: meta, items: qs.map(sanitizeQ), minutes: meta.minutes || 40 });
  }

  if (p === '/api/exam/submit' && method === 'POST') {
    const b = await readBody(req);
    const meta = ALLP.find((x) => x.key === b.paper);
    if (!meta) return json(res, 404, { ok: false, error: '试卷不存在' });
    const qs = ALLQ.filter((q) => q.paper === b.paper).sort((a, b2) => a.no - b2.no);
    const answers = b.answers || {};
    const now = Date.now();
    let score = 0, total = 0;
    const detail = [];
    for (const q of qs) {
      total += q.score;
      const pick = answers[String(q.no)];
      const correct = pick === q.answer;
      if (correct) score += q.score;
      if (pick) {
        const prev = prog.q[q.id];
        const g = correct ? 3 : 1;
        const st = srsReview(prev, g, now);
        st.lastCorrect = correct; st.lastChoice = pick; st.errTag = prev && prev.errTag ? prev.errTag : null;
        prog.q[q.id] = st;
        prog.log.push({ t: now, qid: q.id, topic: q.topic, lesson: q.lesson || null, correct, ms: 0, confident: true, exam: b.paper });
      }
      detail.push({ no: q.no, id: q.id, pick: pick || null, answer: q.answer, correct, analysis: q.analysis || null, score: q.score, stem: q.stem });
    }
    prog.exam[b.paper] = { at: now, score, total, ms: Number(b.ms) || 0 };
    saveProg(uid, prog);
    return json(res, 200, { ok: true, score, total, detail, usedMs: Number(b.ms) || 0, saved: prog.exam[b.paper] });
  }

  if (p === '/api/redeem' && method === 'POST') {
    const b = await readBody(req);
    const code = String(b.code || '').trim().toUpperCase();
    if (user.guest) {
      const r = loginWithProCode(code, uid);
      return json(res, r.status, r.body);
    }
    const codes = loadCodes();
    const c = codes[code];
    if (!c) return json(res, 404, { ok: false, error: '激活码无效' });
    if (c.usedBy && c.usedBy !== uid) return json(res, 409, { ok: false, error: '该激活码已被使用' });
    if (c.usedBy === uid) return json(res, 200, { ok: true, message: '该激活码已绑定到你的账号', plan: 'pro', planUntil: user.planUntil });
    c.usedBy = uid; c.usedAt = Date.now();
    saveCodes(codes);
    const days = c.days === undefined ? 180 : Number(c.days);
    const base = Math.max(Date.now(), user.planUntil || 0);
    user.plan = 'pro';
    user.planUntil = days > 0 ? base + days * 86400000 : 0;
    saveUsers(users);
    return json(res, 200, { ok: true, plan: 'pro', planUntil: user.planUntil, days, message: days > 0 ? '已续期/开通专业版 ' + days + ' 天' : '已开通专业版（永久有效）' });
  }

  if (p === '/api/plan' && method === 'GET') {
    return json(res, 200, { ok: true, plan: pubPlan, guest: !!user.guest, planName: user.guest ? '体验版（全功能开放）' : limits.name, planUntil: user.planUntil || 0, limits: PLANS.free, pro: PLANS.pro, price: PRO_INFO.price, payQr: PRO_INFO.payQr, contactQr: PRO_INFO.contactQr, contact: PRO_INFO.contact });
  }

  return json(res, 404, { ok: false, error: '接口不存在' });
}

// ---------- 静态资源 ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon' };
function serveStatic(req, res, p) {
  let rel;
  try { rel = decodeURIComponent(p); } catch { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('bad request'); }
  if (rel === '/') rel = '/index.html';
  if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  if (rel === '/pro' || rel === '/pro_admin' || rel === '/pro_admin/') rel = '/pro_admin.html';
  const file = path.resolve(PUBLIC, '.' + rel);
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('forbidden'); }
  const sendIndex = () => {
    fs.readFile(path.join(PUBLIC, 'index.html'), (e2, buf) => {
      if (e2) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(buf);
    });
  };
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      // 只有「无扩展名」的前端路由才回退到 index.html；缺失的静态资源应返回 404
      if (path.extname(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
      return sendIndex();
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(file).pipe(res);
  });
}

server.listen(PORT, HOST, () => {
  console.log('[地球密码] http://127.0.0.1:' + PORT + '  选择 ' + ALLQ.length + ' / 综合 ' + ALLS.length + ' / 课时 ' + bbgLessons.length + ' / 试卷 ' + ALLP.length + ' / 名单 ' + ROSTER.size + ' 人（学号+姓名登录）');
});
