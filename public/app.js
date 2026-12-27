/* 地球密码 · 前端单页应用 v20261224
   学习闭环：课时精学（学案 + 课时精练）→ 自适应混合练习（回炉 + 弱项 + 新题）→ 一轮织网 → 考前特训 → 诊断 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const view = () => $('#view');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ERR_TAGS = ['概念不清', '图表判读', '区域定位', '因果链条', '审题偏差', '计算失误', '时间不够', '粗心'];

const S = { me: null, meta: null, lessons: null, lesson: null, topicData: null, report: null, adaptWhy: null };
/* 访客令牌只存页面内存变量（刷新页面即重新申请、进度清零）；专业版令牌存 localStorage 供换机/刷新恢复 */
const AUTH = { token: null, demo: false };
const PRO_TOKEN_KEY = 'JW_PRO_TOKEN';
const T = { mode: null, items: [], idx: 0, sel: {}, res: {}, conf: true, qStart: 0, startAt: 0, submitted: false, timer: null, examResult: null, topic: null, label: '', back: '#/', backLabel: '返回', lessonId: null, subj: null, paper: null, minutes: 40, examMs: 0 };

function saveT() {
  try {
    sessionStorage.setItem('jw_train', JSON.stringify({ mode: T.mode, items: T.items, idx: T.idx, sel: T.sel, res: T.res, conf: T.conf, submitted: T.submitted, examResult: T.examResult, topic: T.topic, label: T.label, back: T.back, backLabel: T.backLabel, lessonId: T.lessonId, paper: T.paper, minutes: T.minutes, startAt: T.startAt, examMs: T.examMs }));
  } catch (e) {}
}
function restoreT() {
  try {
    const raw = sessionStorage.getItem('jw_train');
    if (!raw) return false;
    const o = JSON.parse(raw);
    if (!o || !o.items || !o.items.length) return false;
    Object.assign(T, o);
    T.qStart = Date.now();
    return true;
  } catch (e) { return false; }
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2200);
}

async function api(path, opts) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, (opts && opts.headers) || {});
  if (AUTH.token) headers['x-auth-token'] = AUTH.token;
  const r = await fetch(path, Object.assign({}, opts || {}, { headers, credentials: 'same-origin' }));
  let j;
  try { j = await r.json(); } catch { j = { ok: false, error: '网络异常，请稍后重试' }; }
  if (!r.ok || j.ok === false) {
    const e = new Error(j.error || '请求失败（' + r.status + '）');
    e.status = r.status; e.code = j.code;
    throw e;
  }
  return j;
}

/* ---------------- 渲染工具 ---------------- */
function tableHTML(rows) {
  if (!rows || !rows.length) return '';
  return '<table>' + rows.map((r, i) => '<tr>' + r.map((c) => (i === 0 ? '<th>' + esc(c) + '</th>' : '<td>' + esc(c) + '</td>')).join('') + '</tr>').join('') + '</table>';
}

function blocksHTML(q) {
  const seen = new Set();
  const out = [];
  for (const b of q.material || []) {
    if (b.type === 'text') out.push('<p>' + esc(b.text) + '</p>');
    else if (b.type === 'img') { seen.add(b.src); out.push('<img class="zoomable" src="' + esc(b.src) + '" loading="lazy" alt="题目插图">'); }
    else if (b.type === 'table') out.push(tableHTML(b.rows));
  }
  let h = out.length ? '<div class="mat">' + out.join('') + '</div>' : '';
  for (const t of q.tables || []) h += '<div class="mat">' + tableHTML(t.rows) + '</div>';
  for (const im of q.images || []) {
    if (seen.has(im)) continue;
    h += '<img class="qimg zoomable" src="' + esc(im) + '" loading="lazy" alt="题目插图">';
  }
  return h;
}

function questionHTML(q, picked, res) {
  const optImgs = q.optionImages || [];
  const opts = (q.options || []).map((o, i) => {
    const k = 'ABCD'[i];
    let cls = 'opt';
    if (res) {
      if (k === res.answer) cls += ' ok';
      else if (k === picked) cls += ' no';
      else cls += ' dim';
    } else if (picked === k) cls += ' sel';
    const inner = optImgs.length
      ? (optImgs[i]
          ? '<img src="' + esc(optImgs[i]) + '" alt="选项 ' + k + '" class="zoomable" style="max-width:100%;max-height:190px;border-radius:6px;display:block;background:#fff">'
          : esc(o || k))
      : esc(o);
    return '<button class="' + cls + '" data-k="' + k + '"><span class="k">' + k + '</span><span style="flex:1 1 auto;min-width:0">' + inner + '</span></button>';
  }).join('');
  const meta = ['第 ' + q.no + ' 题', q.score + ' 分', q.topicName].filter(Boolean).map(esc).join(' · ');
  // 选项组合图（横排 ①②③④ 单图）渲染在题干与选项之间
  let fig = '';
  if (q.optionFigure) {
    fig = '<div class="optfig"><div class="optfig-cap">选项示意图 · 图中 ①②③④ 依次对应 A、B、C、D</div>' +
      '<img class="zoomable" src="' + esc(q.optionFigure) + '" loading="lazy" alt="选项示意图"></div>';
  } else if (!optImgs.length && (q.options || []).length &&
      (q.options || []).every((o) => /^[①②③④⑤⑥⑦⑧⑨⑩]$/.test(String(o).trim()))) {
    fig = '<div class="optfig-hint">选项中的序号对应题干配图中的标注</div>';
  }
  return '<div class="qmeta">' + meta + '</div>' +
    blocksHTML(q) + '<div class="stem">' + esc(q.stem) + '</div>' + fig + '<div class="opts">' + opts + '</div>';
}

/* 掌握度环 */
function ringHTML(pct, inner, size, extraCls) {
  const p = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const cls = extraCls != null ? extraCls : (pct == null ? '' : (p >= 80 ? 'ok' : pct >= 50 ? 'warn' : 'err'));
  return '<div class="ring ' + (size || '') + ' ' + cls + '" style="--p:' + p + '%"><b>' + inner + '</b></div>';
}
function lessonRing(l) {
  if (l.mastery != null) return ringHTML(l.mastery, l.mastery + '%', 'sm');
  if (l.seen) return ringHTML(0, '读', 'sm', '');
  return ringHTML(0, '新', 'sm', '');
}
const STATUS_TAG = {
  new: '<span class="tag">未开始</span>',
  read: '<span class="tag brand">已读学案</span>',
  learning: '<span class="tag warn">学习中</span>',
  mastered: '<span class="tag ok">已掌握</span>',
};

/* 大图查看 */
document.addEventListener('click', (e) => {
  const lb = $('#lightbox');
  if (e.target.closest('img.zoomable')) {
    lb.querySelector('img').src = e.target.closest('img.zoomable').src;
    lb.classList.add('on');
  } else if (e.target.closest('#lightbox')) {
    lb.classList.remove('on');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('#lightbox').classList.remove('on'); return; }
  if (!location.hash.startsWith('#/train')) return;
  if (!T.items || !T.items.length || T.mode === 'exam' || T.submitted) return;
  const q = T.items[T.idx]; if (!q) return;
  const r = T.res[q.id];
  if (!r) {
    const map = { a: 0, b: 1, c: 2, d: 3, 1: 0, 2: 1, 3: 2, 4: 3 };
    const i = map[String(e.key).toLowerCase()];
    if (i != null) { const b = $$('#qcard .opt')[i]; if (b) { e.preventDefault(); b.click(); } }
  } else if (e.key === 'Enter' || e.key === ' ') {
    const n = $('#nextBtn'); if (n) { e.preventDefault(); n.click(); }
  }
});

/* ---------------- 顶栏 ---------------- */
async function startGuestSession() {
  try { sessionStorage.removeItem('jw_train'); } catch (e) {}
  T.items = []; T.sel = {}; T.res = {}; T.submitted = false; T.examResult = null; T.idx = 0;
  const g = await api('/api/auth/guest', { method: 'POST', body: '{}' });
  AUTH.token = g.token;
  S.me = null; S.meta = null;
  await loadMe();
}
function paintBanner() {
  const b = $('#proBanner'); if (!b) return;
  if (!S.me) { b.style.display = 'none'; return; }
  b.style.display = 'flex';
  if (S.me.plan === 'guest') {
    b.className = 'pro-banner guest';
    b.innerHTML = '<span><b>免费体验模式</b> · 全部功能已开放，但进度不保存（刷新或关闭页面即清零）。开通专业版可长期保存到云端。</span><a href="#/plan">开通进度保存</a>';
  } else if (S.me.plan === 'pro') {
    const until = S.me.user.planUntil ? new Date(S.me.user.planUntil).toLocaleDateString('zh-CN') : '';
    b.className = 'pro-banner pro';
    b.innerHTML = '<span><b>专业版</b> · 学习进度已自动保存到云端' + (until ? '（有效期至 ' + until + '）' : '') + '，换设备输入激活码即可找回。</span><a href="#/plan">管理专业版</a>';
  } else {
    b.style.display = 'none';
  }
}
function paintWho() {
  const w = $('#who');
  if (!S.me) { w.innerHTML = ''; paintBanner(); return; }
  if (S.me.plan === 'guest') {
    w.innerHTML = '<span>体验访客</span><span class="pill">体验版</span><button id="logoutBtn" title="重新开始（清空本次进度）">重开</button>';
    $('#logoutBtn').onclick = async () => { await startGuestSession(); location.hash = '#/'; route(); toast('已重新开始，本次体验进度从零计'); };
  } else {
    const p = S.me.plan === 'pro' ? '<span class="pill">专业版</span>' : '<span class="pill">免费版</span>';
    w.innerHTML = '<span>' + esc(S.me.user.name) + (S.me.user.cls && S.me.plan === 'pro' ? '' : (S.me.user.cls ? ' · ' + esc(S.me.user.cls) : '')) + '</span>' + p + '<button id="logoutBtn">退出</button>';
    $('#logoutBtn').onclick = async () => {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
      localStorage.removeItem(PRO_TOKEN_KEY); AUTH.token = null; S.me = null;
      if (AUTH.demo) { await startGuestSession(); location.hash = '#/'; route(); }
      else { location.hash = '#/auth'; route(); }
    };
  }
  paintBanner();
}
function paintNav(k) { $$('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.k === k)); }

/* ---------------- 登录 ---------------- */
function renderAuth() {
  paintNav('');
  view().innerHTML = '<div class="auth-wrap"><div class="card">' +
    '<h1>地球密码</h1><p class="sub">地理一轮复习与考前特训 · 36 课时精学（一轮复习学案）· 621 道选择 + 80 道综合 · 59 套试卷 · 间隔重复回炉</p>' +
    '<p class="sub" style="margin:16px 0 6px">用老师发放的学号和本人姓名登录（与地球秘境同一份学生名单）</p>' +
    '<div class="field"><label>学号</label><input id="iSid" type="text" autocomplete="off" placeholder="请输入学号"></div>' +
    '<div class="field"><label>姓名</label><input id="iName" type="text" autocomplete="off" placeholder="请输入本人姓名"></div>' +
    '<div class="err-msg" id="authErr"></div>' +
    '<button class="btn" id="authGo" style="width:100%">登录</button>' +
    '<div style="text-align:center;margin:12px 0 0"><button type="button" id="proEntry" style="background:none;border:none;padding:4px 6px;font-size:13px;color:#b45309;cursor:pointer;text-decoration:underline;text-underline-offset:3px">已有专业版激活码？点此用激活码登录 / 开通</button></div>' +
    '<div id="proLoginBox" style="display:none;margin-top:12px;border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px">' +
      '<div class="field"><label>专业版激活码</label><input id="pCode" placeholder="JW-XXXX-XXXX-XXXX" style="text-transform:uppercase;letter-spacing:1px"></div>' +
      '<div class="err-msg" id="pErr"></div>' +
      '<button class="btn" id="pGo" style="width:100%">用激活码登录 / 开通</button>' +
      '<p class="sub" style="margin:8px 0 0;font-size:12.5px">首次输入：开通新档案并保存学习进度；再次输入：换手机 / 换电脑找回进度。</p>' +
      '<div id="pNickBox" style="display:none;margin-top:10px;border-top:1px dashed #e5e7eb;padding-top:10px">' +
        '<div class="field"><label>给自己起个昵称（老师后台看到的学习记录名）</label><input id="pNick" maxlength="16" placeholder="例如 地理小达人（最多 16 字）"></div>' +
        '<div class="err-msg" id="pNickErr"></div>' +
        '<button class="btn" id="pNickGo" style="width:100%">保存昵称并进入</button>' +
      '</div>' +
    '</div>' +
    '<p class="sub" style="margin-top:14px">不在名单中或姓名有误？请联系苏老师核对。</p>' +
    '</div></div>';
  $('#authGo').onclick = async () => {
    const body = { sid: $('#iSid').value, name: $('#iName').value };
    try {
      await api('/api/auth/login', { method: 'POST', body: JSON.stringify(body) });
      S.me = null; await loadMe();
      if (location.hash === '#/auth' || !location.hash) location.hash = '#/';
      await route();
    } catch (e) { $('#authErr').textContent = e.message; }
  };
  $('#iSid').onkeydown = (e) => { if (e.key === 'Enter') $('#iName').focus(); };
  $('#iName').onkeydown = (e) => { if (e.key === 'Enter') $('#authGo').click(); };
  /* ── 专业版激活码登录 / 开通 ── */
  $('#proEntry').onclick = () => {
    const b = $('#proLoginBox');
    const show = b.style.display === 'none' || !b.style.display;
    b.style.display = show ? 'block' : 'none';
    if (show) $('#pCode').focus();
  };
  $('#pGo').onclick = async () => {
    const code = $('#pCode').value.trim().toUpperCase();
    const err = $('#pErr'); err.textContent = '';
    if (!code) { err.textContent = '请输入激活码'; return; }
    try {
      const r = await api('/api/pro/login', { method: 'POST', body: JSON.stringify({ code }) });
      AUTH.token = r.token;
      try { localStorage.setItem(PRO_TOKEN_KEY, r.token); } catch (e) {}
      if (r.needName) {
        $('#pNickBox').style.display = 'block';
        $('#pNick').value = '';
        try { $('#pNick').focus(); } catch (e) {}
        toast(r.message || '已开通专业版');
        return;
      }
      S.me = null; await loadMe();
      if (location.hash === '#/auth' || !location.hash) location.hash = '#/';
      await route();
    } catch (e) { err.textContent = e.message; }
  };
  $('#pNickGo').onclick = async () => {
    const nm = $('#pNick').value.trim();
    const err = $('#pNickErr'); err.textContent = '';
    if (!nm) { err.textContent = '请输入昵称（1~16 个字）'; return; }
    try {
      const r = await api('/api/pro/profile', { method: 'POST', body: JSON.stringify({ name: nm }) });
      toast('昵称已保存：' + r.name);
      S.me = null; await loadMe();
      if (location.hash === '#/auth' || !location.hash) location.hash = '#/';
      await route();
    } catch (e) { err.textContent = e.message; }
  };
  $('#pCode').onkeydown = (e) => { if (e.key === 'Enter') $('#pGo').click(); };
  $('#pNick').onkeydown = (e) => { if (e.key === 'Enter') $('#pNickGo').click(); };
}

async function loadMe() {
  S.me = await api('/api/me');
  paintWho();
  return S.me;
}

/* ---------------- 今日 ---------------- */
async function renderHome() {
  paintNav('home');
  const me = await loadMe();
  const left = Math.max(0, me.limits.daily - me.today.count);
  const pct = Math.min(100, Math.round((me.today.count / me.limits.daily) * 100));
  const ls = me.lessons || [];
  const total = ls.length;
  const mastered = ls.filter((l) => l.status === 'mastered').length;
  const started = ls.filter((l) => l.status !== 'new').length;
  const availTopics = me.topics.filter((t) => !(me.limits.topics && !me.limits.topics.includes(t.code)));
  const strongTopics = availTopics.filter((t) => t.mastery != null && t.mastery >= 75).length;
  const nl = me.nextLesson;
  const rp = me.recommendPaper;
  const lockedLesson = nl && me.limits.topics && !me.limits.topics.includes(nl.topic);

  let todo = '';
  /* 第一步：课时精学 */
  if (nl) {
    const why = nl.attempts ? '当前掌握度 ' + (nl.mastery == null ? '待评估' : nl.mastery + '%') + '，回到学案把没吃透的知识点补齐，再练一组。'
      : '这一课时还没学过：先读学案（' + nl.partName + ' · ' + nl.chapter + '），读完立刻做课时精练，当场检验。';
    todo += '<div class="pstep now"><div class="num">1</div><div class="grow"><span class="kicker">现在做 · 课时精学</span><b>课时' + nl.no + '　' + esc(nl.title) + '</b>' +
      '<p class="why">' + esc(why) + '</p></div><div class="side">' +
      (lockedLesson ? '<a class="btn sm ghost" href="#/plan">专业版解锁</a>' : '<a class="btn sm" href="#/lesson/' + nl.id + '">进入课时</a>') + '</div></div>';
  }
  /* 第二步：自适应混合练习 */
  const dueN = me.dueTotal;
  const why2 = dueN ? '有 ' + dueN + ' 题到了复习时点，先回炉再穿插弱专题与新题，避免「越练越熟、不会的还是不会」。'
    : '按「弱专题优先 + 新题补充」混合编排 8 题，不让同一专题连着刷，练的是迁移。';
  todo += '<div class="pstep"><div class="num">2</div><div class="grow"><span class="kicker">自适应练习</span><b>' + (dueN ? '回炉 + 弱项混合 · 8 题' : '弱项 + 新题混合 · 8 题') + '</b>' +
    '<p class="why">' + esc(why2) + '</p></div><div class="side">' +
    (left > 0 ? '<button class="btn sm" id="goAdapt">开始</button>' : '<a class="btn sm ghost" href="#/plan">额度已用完</a>') + '</div></div>';
  /* 第三步：限时卷 */
  if (rp) {
    const kindName = rp.kind === 'zhuanti' ? '真题专练' : rp.kind === 'module' ? '模块检测' : '浙江选考整卷';
    todo += '<div class="pstep"><div class="num">3</div><div class="grow"><span class="kicker">限时套卷 · ' + kindName + '</span><b>' + esc(rp.title) + '</b>' +
      '<p class="why">' + rp.choiceCount + ' 道选择题 · 建议 ' + (rp.minutes || 40) + ' 分钟。学完一课时，用同专题的限时卷验收一次。</p></div><div class="side">' +
      '<button class="btn sm accent" data-start-paper="' + rp.key + '">开始限时</button></div></div>';
  } else {
    todo += '<div class="pstep"><div class="num">3</div><div class="grow"><span class="kicker">综合题踩点</span><b>练一道综合题，答到点上</b>' +
      '<p class="why">对照评分要点逐条自评，把「心里会、写不全」变成能拿分。</p></div><div class="side"><a class="btn sm ghost" href="#/subjpick">去练</a></div></div>';
  }

  view().innerHTML =
    '<span class="phase-tag">今日学习路径</span><h1>今天，按这条路走</h1>' +
    '<p class="sub">每一段都不超过 20 分钟：先补一个课时，再混合练 8 题，最后用一套限时卷验收。' +
    (me.streak > 0 ? ' 已连续学习 <b>' + me.streak + '</b> 天。' : '') + '</p>' +
    '<div class="card hero" style="margin-top:14px">' +
    ringHTML(me.plan === 'pro' ? 100 : pct, (me.plan === 'pro' ? me.today.count : (me.plan === 'guest' ? me.today.count + ' 题' : me.today.count + '/' + me.limits.daily)), '', '') +
    '<div style="flex:1 1 240px"><b style="font-size:16px">今日已练 ' + me.today.count + ' 题</b>' +
    '<p class="sub" style="margin:4px 0 0">' + (me.plan === 'guest' ? '体验模式不限量（进度不保存）' : (me.plan === 'pro' ? '专业版不限量' : (left > 0 ? '还剩 ' + left + ' 题额度' : '免费版今日题量已用完'))) +
    ' · 累计练习 ' + me.answered + ' 题 · 学习 ' + me.days + ' 天 · 连续 ' + me.streak + ' 天</p>' +
    '<div class="stage">' +
    '<div class="sg"><small>课时掌握</small><b>' + mastered + ' / ' + total + '</b><div class="bar ok"><i style="width:' + (total ? Math.round(mastered / total * 100) : 0) + '%"></i></div></div>' +
    '<div class="sg"><small>已开始课时</small><b>' + started + ' / ' + total + '</b><div class="bar"><i style="width:' + (total ? Math.round(started / total * 100) : 0) + '%"></i></div></div>' +
    '<div class="sg"><small>专题达标</small><b>' + strongTopics + ' / ' + availTopics.length + '</b><div class="bar ok"><i style="width:' + (availTopics.length ? Math.round(strongTopics / availTopics.length * 100) : 0) + '%"></i></div></div>' +
    '</div></div></div>' +
    '<div class="card"><h2>今天做这三件事</h2><div class="path">' + todo + '</div></div>' +
    '<h2 style="margin:22px 0 2px">三大板块 · 按学习阶段切换</h2>' +
    '<p class="sub" style="margin:0 0 12px">课时精学打地基，一轮织网补专题，考前特训做整卷。三者共享同一份错题、掌握度与回炉队列。</p>' +
    '<div class="blocks">' +
      '<a class="block-card c3" href="#/lessons"><span class="btag">板块一 · 学新课</span><b>课时精学</b>' +
        '<p>' + total + ' 个课时学案（知识点、图表、思考自测）+ 课时精练，学完当场练、当场评。</p>' +
        '<span class="bgo">进入课时 →</span></a>' +
      '<a class="block-card" href="#/weave"><span class="btag">板块二 · 补专题</span><b>一轮织网</b>' +
        '<p>11 个专题按知识网逐个织密：先看知识网，再练真题，错题自动进回炉队列。</p>' +
        '<span class="bgo">进入织网 →</span></a>' +
      '<a class="block-card c2" href="#/sprint"><span class="btag">板块三 · 考前冲刺</span><b>考前特训</b>' +
        '<p>浙江选考真题、真题专练、模块检测共 23 套限时整卷，交卷后逐题解析并排回炉。</p>' +
        '<span class="bgo">进入特训 →</span></a>' +
    '</div>';

  if ($('#goAdapt')) $('#goAdapt').onclick = () => startAdaptive();
  $$('[data-start-paper]').forEach((b) => b.onclick = () => startExam(b.dataset.startPaper));
}

/* ---------------- 课时精学 ---------------- */
async function renderLessons() {
  paintNav('lessons');
  const [me, r] = await Promise.all([loadMe(), api('/api/lessons')]);
  S.lessons = r.lessons;
  const ls = r.lessons;
  const mastered = ls.filter((l) => l.status === 'mastered').length;
  const learning = ls.filter((l) => l.status === 'learning' || l.status === 'read').length;
  const groups = [];
  const idx = {};
  for (const l of ls) {
    const k = l.partName + '|' + l.chapter;
    if (!(k in idx)) { idx[k] = groups.length; groups.push({ partName: l.partName, chapter: l.chapter, items: [] }); }
    groups[idx[k]].items.push(l);
  }
  const html = groups.map((g) => {
    const gMastered = g.items.filter((x) => x.status === 'mastered').length;
    return '<div class="lgroup"><div class="lgroup-h"><b>' + esc(g.partName) + ' · ' + esc(g.chapter) + '</b>' +
      '<span>' + g.items.length + ' 课时 · 已掌握 ' + gMastered + '</span></div><div class="lgrid">' +
      g.items.map((l) => '<div class="lcard' + (l.locked ? ' locked' : '') + '" data-id="' + l.id + '">' +
        lessonRing(l) +
        '<div class="lgrow"><span class="lno">课时' + l.no + ' · ' + esc(l.topic) + '</span><b>' + esc(l.title) + '</b>' +
        '<div class="lmeta"><span>精练 ' + l.choiceCount + ' 题</span><span>综合 ' + l.subCount + ' 题</span>' +
        (l.locked ? '<span class="tag lock">专业版</span>' : (STATUS_TAG[l.status] || '')) + '</div></div></div>').join('') +
      '</div></div>';
  }).join('');
  view().innerHTML = '<span class="phase-tag">板块一 · 课时精学</span><h1>课时精学</h1>' +
    '<p class="sub">' + ls.length + ' 个课时，按教材顺序排列：先读学案（知识点、图表、思考自测），读完立刻做课时精练；正确率与速度一起决定掌握度，达到 80% 记为「已掌握」。</p>' +
    '<div class="card flat" style="display:flex;gap:22px;flex-wrap:wrap;align-items:center;margin-top:12px">' +
    '<div class="kpi" style="background:transparent;border:none;padding:0"><b>' + mastered + '</b><small>已掌握</small></div>' +
    '<div class="kpi" style="background:transparent;border:none;padding:0"><b>' + learning + '</b><small>在读 / 学习中</small></div>' +
    '<div class="kpi" style="background:transparent;border:none;padding:0"><b>' + (ls.length - mastered - learning) + '</b><small>未开始</small></div>' +
    '<div style="flex:1 1 180px"><div class="bar ok"><i style="width:' + (ls.length ? Math.round(mastered / ls.length * 100) : 0) + '%"></i></div>' +
    '<p class="sub" style="margin:6px 0 0">一轮复习进度 ' + mastered + ' / ' + ls.length + '</p></div></div>' +
    html;
  $$('.lcard').forEach((el) => el.onclick = () => {
    if (el.classList.contains('locked')) { toast('该课时属于专业版内容'); location.hash = '#/plan'; return; }
    location.hash = '#/lesson/' + el.dataset.id;
  });
}

/* 学案内容块 */
function lessonBlockHTML(b) {
  if (b.t === 'p') {
    const t = String(b.text || '').trim();
    if (!t) return '';
    if (/^[【（(]?(知识|概念|易错|规律|方法|拓展|提示|注意|特别提醒)/.test(t) || /^【.+?】/.test(t)) return '<p class="lp lp-h">' + esc(t) + '</p>';
    if (/^\d{1,2}[.．、]\s*\S{2,26}$/.test(t) && !/[。；，、]/.test(t.replace(/^\d{1,2}[.．、]\s*/, ''))) return '<h3 class="lsub">' + esc(t) + '</h3>';
    return '<p class="lp">' + esc(t) + '</p>';
  }
  if (b.t === 'img') return '<figure class="lfig"><img class="zoomable" src="' + esc(b.src) + '" loading="lazy" alt="学案插图"></figure>';
  if (b.t === 'tbl') {
    const rows = b.rows || [];
    if (!rows.length) return '';
    if (rows.length === 1 && rows[0].length === 1) return '<div class="callout">' + esc(rows[0][0]) + '</div>';
    return '<div class="tblwrap">' + tableHTML(rows) + '</div>';
  }
  if (b.t === 'qa') {
    return '<details class="qa"><summary><span class="qtag">思考</span><span>' + esc(b.q) + '</span></summary><div class="a">' + esc(b.a) + '</div></details>';
  }
  return '';
}

let readCleanup = null;
function cleanupReader() {
  if (readCleanup) { try { readCleanup(); } catch (e) {} readCleanup = null; }
  const m = document.querySelector('main'); if (m) m.classList.remove('reader');
}

async function renderLesson(id) {
  paintNav('lessons');
  let d;
  try { d = await api('/api/lesson/' + id); } catch (e) { view().innerHTML = '<div class="empty">' + esc(e.message) + ' <a class="link" href="#/lessons">返回课时列表</a></div>'; return; }
  S.lesson = d;
  const l = d.lesson, st = d.stats;
  document.querySelector('main').classList.add('reader');
  if (!st.seen) { api('/api/lesson/seen', { method: 'POST', body: JSON.stringify({ id: l.id }) }).catch(() => {}); }

  const secs = (l.sections || []).map((s, i) => {
    const blocks = (s.blocks || []).map(lessonBlockHTML).join('');
    return '<section class="lsec" id="sec-' + i + '"><div class="lsec-h"><span class="idx">' + (i + 1) + '</span><h2>' + esc(s.title) + '</h2></div>' + blocks + '</section>';
  }).join('');

  const toc = '<aside class="toc"><h4>本课目录</h4>' +
    (l.sections || []).map((s, i) => '<a data-sec="' + i + '"' + (i === 0 ? ' class="on"' : '') + '>' + esc(s.title) + '</a>').join('') +
    '<a data-sec="foot">课时精练</a></aside>';

  const nextL = (S.lessons || []).find((x) => x.no > l.no && !x.locked);
  const prevL = (S.lessons || []).slice().reverse().find((x) => x.no < l.no && !x.locked);

  const related = (d.related || []).length ? '<div class="card"><h2>同专题限时卷</h2>' +
    d.related.map((p) => '<div class="paper"><div class="grow"><b>' + esc(p.title) + '</b><p>' + p.choiceCount + ' 选择' + (p.subCount ? ' · ' + p.subCount + ' 综合' : '') + ' · 建议 ' + (p.minutes || 40) + ' 分钟</p></div>' +
      (p.locked ? '<span class="tag lock">专业版</span>' : '<button class="btn sm ghost" data-start-paper="' + p.key + '">开始限时</button>') + '</div>').join('') + '</div>' : '';

  view().innerHTML =
    '<div style="margin-bottom:10px"><a class="sub" href="#/lessons">← 全部课时</a></div>' +
    '<div class="reader-grid">' + toc +
    '<div class="lbody">' +
      '<div class="lhead">' +
        '<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">' +
        ringHTML(st.mastery, st.mastery == null ? (st.seen ? '已读' : '新') : st.mastery + '%', '', '') +
        '<div style="flex:1 1 260px;min-width:0"><span class="kicker">' + esc(l.partName) + ' · ' + esc(l.chapter) + ' · 课时' + l.no + ' · ' + esc(l.topic) + ' ' + esc(l.topicName) + '</span>' +
        '<h1>' + esc(l.title) + '</h1>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' + (STATUS_TAG[st.status] || '') +
        '<span class="tag">精练 ' + l.choiceCount + ' 题</span><span class="tag">综合 ' + l.subCount + ' 题</span>' +
        (st.attempts ? '<span class="tag">已练 ' + st.attempts + '/' + st.total + ' · 正确 ' + st.correct + '</span>' : '') + '</div></div></div>' +
        (l.standard ? '<div class="std"><b>课标要求　</b>' + esc(l.standard) + '</div>' : '') +
        ((l.goals || []).length ? '<details class="qa plain" style="margin-top:10px"><summary><span class="qtag">目标</span><span>本课时学完要能做到（' + l.goals.length + ' 条）</span></summary><div class="a"><ul class="goals" style="margin:0;padding-left:20px">' + l.goals.map((g) => '<li>' + esc(g) + '</li>').join('') + '</ul></div></details>' : '') +
      '</div>' +
      secs +
      '<div class="lesson-foot" id="foot"><div class="grow"><b>学完了？马上检验</b><p class="sub" style="margin:2px 0 0">' +
        (st.attempts ? '已练过 ' + st.attempts + ' 题，掌握度 ' + (st.mastery == null ? '待评估' : st.mastery + '%') + '；再练一组可巩固到 80% 以上。' : '读完就练，记忆留存最高；练完立刻看到解析与掌握度变化。') +
        '</p></div>' +
        (d.locked ? '<a class="btn ghost" href="#/plan">专业版解锁精练</a>' : '<button class="btn lg" id="doLessonPractice">做课时精练（' + l.choiceCount + ' 题）</button>') +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px">' +
        (prevL ? '<a class="btn ghost sm" href="#/lesson/' + prevL.id + '">← 上一课：' + esc(prevL.title) + '</a>' : '<span></span>') +
        (nextL ? '<a class="btn ghost sm" href="#/lesson/' + nextL.id + '">下一课：' + esc(nextL.title) + ' →</a>' : '<span></span>') +
      '</div>' +
      related +
    '</div></div>';

  const go = () => startLessonPractice(l.id, Math.min(l.choiceCount || 8, 8), '课时' + l.no + ' ' + l.title);
  if ($('#doLessonPractice')) $('#doLessonPractice').onclick = go;
  $$('[data-start-paper]').forEach((b) => b.onclick = () => startExam(b.dataset.startPaper));
  $$('.toc a').forEach((a) => a.onclick = () => {
    const s = a.dataset.sec === 'foot' ? $('#foot') : document.getElementById('sec-' + a.dataset.sec);
    if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* 阅读进度 + 目录高亮 */
  cleanupReader();
  document.querySelector('main').classList.add('reader');
  const bar = document.createElement('div'); bar.className = 'readbar'; document.body.appendChild(bar);
  const secEls = $$('.lsec');
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = (h > 0 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) : 0) + '%';
    let cur = 0;
    secEls.forEach((s, i) => { if (s.getBoundingClientRect().top < 140) cur = i; });
    $$('.toc a').forEach((a, i) => { if (a.dataset.sec !== 'foot') a.classList.toggle('on', i === cur); });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  readCleanup = () => { window.removeEventListener('scroll', onScroll); bar.remove(); };
}

/* ---------------- 一轮织网 ---------------- */
async function renderWeave() {
  paintNav('weave');
  const m = await api('/api/meta'); S.meta = m;
  const cards = m.topics.map((t) => {
    const pct = t.mastery == null ? 0 : t.mastery;
    const cls = t.locked ? 'tcard locked' : 'tcard';
    return '<div class="' + cls + '" data-code="' + t.code + '">' +
      '<div class="code">' + t.code + '</div><b>' + esc(t.name) + '</b>' +
      '<div class="bar ' + (t.mastery == null ? '' : t.mastery >= 75 ? 'ok' : t.mastery >= 50 ? 'warn' : 'err') + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="meta"><span>' + t.choiceCount + ' 选择 · ' + t.subCount + ' 小问</span><span>' +
      (t.locked ? '🔒 专业版' : (t.attempts ? '掌握度 ' + t.mastery + '%' : '未练习')) + '</span></div>' +
      (t.due ? '<div class="meta"><span class="tag warn">' + t.due + ' 题待回炉</span></div>' : '') + '</div>';
  }).join('');
  view().innerHTML = '<span class="phase-tag">板块二 · 补专题</span><h1>一轮织网</h1>' +
    '<p class="sub">11 个专题 · 每个专题先看知识网，再练真题，错题自动进入回炉队列。适合平时补短板；想按课时系统学请用「课时精学」。</p>' +
    '<div class="grid">' + cards + '</div>';
  $$('.tcard').forEach((el) => el.onclick = () => {
    const c = el.dataset.code;
    if (el.classList.contains('locked')) { toast('该专题属于专业版内容'); location.hash = '#/plan'; return; }
    location.hash = '#/topic/' + c;
  });
}

async function renderTopic(code) {
  paintNav('weave');
  let d;
  try { d = await api('/api/topic/' + code); } catch (e) { view().innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; return; }
  S.topic = code; S.topicData = d;
  const k = d.knowledge;
  const kn = k ? '<div class="kn"><h3>核心概念</h3><ul>' + k.core.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    '<h3>常见易错点</h3><ul class="traps">' + k.traps.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    '<h3>答题方法</h3><ul class="method">' + k.method.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    (k.links && k.links.length ? '<p class="sub" style="margin-top:12px">关联专题：' + k.links.map((c) => '<a href="#/topic/' + c + '" class="tag">' + c + ' ' + esc((S.meta && S.meta.topics.find((t) => t.code === c) || {}).name || '') + '</a>').join(' ') + '</p>' : '') + '</div>' : '';
  const st = d.stats;
  const lessons = (d.lessons || []).length ? '<div class="card"><h2>本专题课时</h2><div class="lgrid">' +
    d.lessons.map((l) => '<div class="lcard" data-lid="' + l.id + '">' + (l.mastery != null ? ringHTML(l.mastery, l.mastery + '%', 'sm') : ringHTML(0, '新', 'sm', '')) +
      '<div class="lgrow"><span class="lno">课时' + l.no + '</span><b>' + esc(l.title) + '</b></div></div>').join('') + '</div></div>' : '';
  view().innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
    '<div><a class="sub" href="#/weave">← 返回专题</a><h1>' + code + ' · ' + esc(d.name) + '</h1></div>' +
    '<div style="display:flex;gap:8px">' +
    '<button class="btn" id="startP">开始练 ' + Math.min(8, st.total) + ' 题</button>' +
    '<button class="btn ghost" id="startS">综合题踩点</button></div></div>' +
    '<div class="card flat" style="display:flex;gap:20px;flex-wrap:wrap">' +
    '<div><div class="kpi"><b>' + (st.mastery == null ? '—' : st.mastery + '%') + '</b><small>掌握度</small></div></div>' +
    '<div><div class="kpi"><b>' + (st.acc == null ? '—' : Math.round(st.acc * 100) + '%') + '</b><small>正确率（' + st.attempts + '/' + st.total + ' 题）</small></div></div>' +
    '<div><div class="kpi"><b>' + (st.attempts ? st.avgS + ' 天' : '—') + '</b><small>平均记忆稳定度</small></div></div>' +
    '<div><div class="kpi"><b>' + st.due + '</b><small>待回炉</small></div></div></div>' +
    lessons +
    '<div class="card">' + kn + '</div>';
  $('#startP').onclick = () => startPractice(code, Math.min(8, st.total));
  $('#startS').onclick = () => startSubj(code);
  $$('[data-lid]').forEach((el) => el.onclick = () => { location.hash = '#/lesson/' + el.dataset.lid; });
}

/* ---------------- 答题流 ---------------- */
function stopTimer() { if (T.timer) { clearInterval(T.timer); T.timer = null; } }

function resetT(mode, r, label, back, backLabel, extra) {
  T.mode = mode; T.items = r.items; T.idx = 0; T.res = {}; T.sel = {}; T.conf = true; T.submitted = false; T.examResult = null;
  T.label = label; T.back = back; T.backLabel = backLabel; T.startAt = Date.now(); T.qStart = Date.now();
  Object.assign(T, extra || {});
}

async function startPractice(code, n) {
  try {
    const r = await api('/api/practice?topic=' + code + '&limit=' + n);
    resetT('practice', r, r.topicName + ' · 专题练习', '#/topic/' + code, '返回专题');
    location.hash = '#/train';
  } catch (e) {
    toast(e.message);
    if (e.status === 402) location.hash = '#/plan';
  }
}

async function startLessonPractice(id, n, title) {
  try {
    const r = await api('/api/practice?lesson=' + id + '&limit=' + n);
    resetT('lesson', r, title + ' · 课时精练', '#/lesson/' + id, '返回课时', { lessonId: id });
    location.hash = '#/train';
  } catch (e) {
    toast(e.message);
    if (e.status === 402) location.hash = '#/plan';
  }
}

async function startAdaptive() {
  try {
    const r = await api('/api/adaptive?limit=8');
    if (!r.items.length) { toast('暂无可练题目'); return; }
    S.adaptWhy = { dueCount: r.dueCount, weak: r.weak };
    resetT('adaptive', r, '自适应混合练习', '#/', '返回今日');
    location.hash = '#/train';
  } catch (e) {
    toast(e.message);
    if (e.status === 402) location.hash = '#/plan';
  }
}

async function startDue() {
  try {
    const r = await api('/api/due?limit=10');
    if (!r.items.length) { toast('没有到期的回炉题'); return; }
    resetT('due', r, '错题回炉', '#/', '返回今日');
    location.hash = '#/train';
  } catch (e) { toast(e.message); }
}

function renderTrain() {
  if (!T.items.length) { location.hash = '#/'; return; }
  if (T.idx >= T.items.length) { saveT(); return renderPracticeDone(); }
  saveT();
  paintNav(T.mode === 'adaptive' || T.mode === 'due' ? 'home' : T.mode === 'lesson' ? 'lessons' : 'weave');
  const q = T.items[T.idx];
  const r = T.res[q.id];
  const ansHTML = r ? feedbackHTML(q, r) : '';
  const pct = Math.round(((T.idx) / T.items.length) * 100);
  view().innerHTML =
    '<div class="qhead"><div><a class="sub" href="' + T.back + '">← ' + esc(T.backLabel) + '</a><div class="qmeta" style="margin-top:2px">' + esc(T.label) + '</div></div><div class="qmeta">' + (T.idx + 1) + ' / ' + T.items.length + '</div></div>' +
    '<div class="qprog"><i style="width:' + pct + '%"></i></div>' +
    '<div class="card" id="qcard">' + questionHTML(q, r ? r.choice : null, r) + ansHTML +
    (r ? '' : '<div class="conf"><span>这道题：</span><span class="chip ' + (T.conf ? 'on' : '') + '" id="cYes">有把握</span><span class="chip ' + (!T.conf ? 'on' : '') + '" id="cNo">不太确定</span><span class="sub kbd" style="margin-left:auto">键盘 A–D 选择 · Enter 下一题</span></div>') +
    '</div>' +
    (r ? '<div class="footbar"><span class="sub">' + (T.mode === 'adaptive' && T.idx === 0 && S.adaptWhy ? '本次含到期回炉 ' + S.adaptWhy.dueCount + ' 题 · 弱专题：' + S.adaptWhy.weak.map((w) => w.name).join('、') : '') + '</span>' +
      '<button class="btn ghost" id="nextBtn">' + (T.idx + 1 >= T.items.length ? '查看本次结果' : '下一题 →') + '</button></div>' : '');

  if (!r) {
    $('#cYes').onclick = () => { T.conf = true; renderTrain(); };
    $('#cNo').onclick = () => { T.conf = false; renderTrain(); };
    $$('#qcard .opt').forEach((b) => b.onclick = () => submitAnswer(q, b.dataset.k));
  } else {
    $('#nextBtn').onclick = () => { T.idx++; T.qStart = Date.now(); renderTrain(); };
    bindErrTags(q, r);
  }
}

function feedbackHTML(q, r) {
  const cls = r.correct ? 'ok' : 'no';
  let h = '<div class="fb ' + cls + '"><b>' + (r.correct ? '答对了' : '答错了，正确答案是 ' + r.answer) + '</b>';
  if (r.analysis) h += '<div class="ana">' + esc(r.analysis) + '</div>';
  else h += '<div class="ana sub">本题原始资料未提供解析文本。</div>';
  h += '<div class="sub" style="margin-top:6px">记忆稳定度 ' + r.state.S + ' 天 · 下次回炉：' + (r.nextDueDays >= 1 ? Math.round(r.nextDueDays) + ' 天后' : Math.max(1, Math.round(r.nextDueDays * 24)) + ' 小时后') + '</div>';
  if (!r.correct) {
    h += '<div class="sub" style="margin-top:8px">给这次错误归个因（点一个）：</div><div class="etags">' +
      ERR_TAGS.map((t) => '<span class="etag" data-tag="' + t + '">' + t + '</span>').join('') + '</div>';
  }
  h += '</div>';
  return h;
}

function bindErrTags(q, r) {
  $$('#qcard .etag').forEach((el) => el.onclick = async () => {
    $$('#qcard .etag').forEach((x) => x.classList.remove('on'));
    el.classList.add('on');
    try { await api('/api/errortag', { method: 'POST', body: JSON.stringify({ qid: q.id, tag: el.dataset.tag }) }); r.errTag = el.dataset.tag; } catch (e) { toast(e.message); }
  });
}

async function submitAnswer(q, k) {
  const ms = Date.now() - T.qStart;
  try {
    const r = await api('/api/answer', { method: 'POST', body: JSON.stringify({ qid: q.id, choice: k, confident: T.conf, ms }) });
    T.res[q.id] = { choice: k, correct: r.correct, answer: r.answer, analysis: r.analysis, state: r.state, nextDueDays: r.nextDueDays, errTag: null };
    renderTrain();
  } catch (e) {
    toast(e.message);
    if (e.status === 402) { stopTimer(); location.hash = '#/plan'; }
  }
}

function renderPracticeDone() {
  paintNav('home');
  try { sessionStorage.removeItem('jw_train'); } catch (e) {}
  const list = T.items.map((q) => T.res[q.id]).filter(Boolean);
  const right = list.filter((r) => r.correct).length;
  const secs = Math.round((Date.now() - T.startAt) / 1000);
  const wrong = T.items.filter((q) => T.res[q.id] && !T.res[q.id].correct);
  const titleMap = { due: '回炉完成', adaptive: '自适应练习完成', lesson: '课时精练完成', practice: '本组练习完成' };
  const title = titleMap[T.mode] || '本组练习完成';
  const back = T.back, backLabel = T.backLabel;
  view().innerHTML =
    '<h1>' + title + '</h1><p class="sub">' + esc(T.label) + '</p>' +
    '<div class="kpis" style="margin:14px 0">' +
    '<div class="kpi"><b>' + right + '/' + list.length + '</b><small>答对</small></div>' +
    '<div class="kpi"><b>' + (list.length ? Math.round(right / list.length * 100) : 0) + '%</b><small>正确率</small></div>' +
    '<div class="kpi"><b>' + Math.round(secs / Math.max(1, list.length)) + ' 秒</b><small>平均每题</small></div>' +
    '<div class="kpi"><b>' + wrong.length + '</b><small>进入回炉队列</small></div></div>' +
    (wrong.length ? '<div class="card"><h2>需要回炉的题</h2>' + wrong.map((q) => '<div class="todo"><div class="dot">' + q.no + '</div><div class="grow"><b>' + esc(String(q.stem).slice(0, 42)) + '</b><p>' + esc(q.topicName || '') + ' · 正确答案 ' + T.res[q.id].answer + '</p></div></div>').join('') + '</div>' : '<div class="card flat">这一组没有错题，记忆稳定度已上调，下次回炉会更晚一些。</div>') +
    '<div class="footbar"><a class="btn" href="' + back + '">' + esc(backLabel) + '</a><a class="btn ghost" href="#/report">看诊断报告</a></div>';
  T.items = [];
}

/* ---------------- 考前特训 ---------------- */
async function renderSprint() {
  paintNav('sprint');
  const [me, m] = await Promise.all([loadMe(), api('/api/meta')]); S.meta = m;
  const rec = me.recommendPaper ? me.recommendPaper.key : null;
  const exams = m.papers.filter((p) => p.kind !== 'lesson');
  const group = (kind, title, desc) => {
    const list = exams.filter((p) => p.kind === kind).slice().sort((a, b) => a.title.localeCompare(b.title, 'zh', { numeric: true }));
    if (!list.length) return '';
    return '<div class="card"><h2>' + title + '</h2><p class="sub" style="margin:-4px 0 8px">' + desc + '</p>' +
      list.map((p) => '<div class="paper"><div class="grow"><b>' + esc(p.title) + '</b>' +
        (p.key === rec ? ' <span class="tag ok">推荐</span>' : '') +
        '<p>' + p.choiceCount + ' 道选择题' + (p.subCount ? ' · ' + p.subCount + ' 综合' : '') + ' · 建议 ' + (p.minutes || 40) + ' 分钟' + (p.topicName ? ' · ' + esc(p.topicName) : '') + '</p></div>' +
        (p.locked ? '<span class="tag lock">🔒 专业版</span>' : '<button class="btn sm" data-paper="' + p.key + '">开始限时</button>') + '</div>').join('') + '</div>';
  };
  view().innerHTML = '<span class="phase-tag">板块三 · 考前冲刺</span><h1>考前特训</h1>' +
    '<p class="sub">按浙江选考真实结构出卷，交卷后逐题给解析并自动排回炉。学完一个课时，用同专题的真题专练验收最有效。</p>' +
    group('zhuanti', '真题专练', '按专题切分的真题小卷，适合课时学完后当堂验收。') +
    group('module', '模块检测', '自然地理 / 人文地理 / 区域发展 / 资源环境 四大模块检测卷。') +
    group('zhengti', '浙江选考整卷', '历年浙江选考真题整卷，考前限时模拟。') +
    '<div class="card"><h2>专项动作</h2>' +
    '<div class="todo"><div class="dot">↻</div><div class="grow"><b>错题回炉</b><p>按间隔重复调度，到期才出现，避免无效刷题。</p></div><button class="btn sm" id="sDue">开始</button></div>' +
    '<div class="todo"><div class="dot">✎</div><div class="grow"><b>综合题踩点</b><p>对照评分要点逐条自评，训练「答到点上」。</p></div><a class="btn sm ghost" href="#/subjpick">选择专题</a></div></div>';
  $$('[data-paper]').forEach((b) => b.onclick = () => startExam(b.dataset.paper));
  $('#sDue').onclick = () => startDue();
}

async function startExam(key) {
  try {
    const r = await api('/api/exam?paper=' + key);
    resetT('exam', r, r.paper.title, '#/sprint', '返回特训', { examMs: 0, paper: r.paper, minutes: r.minutes || 40 });
    location.hash = '#/train';
  } catch (e) {
    toast(e.message);
    if (e.status === 402) location.hash = '#/plan';
  }
}

function renderExam() {
  paintNav('sprint');
  if (!T.items.length) { location.hash = '#/sprint'; return; }
  saveT();
  if (T.submitted) return renderExamResult();
  const q = T.items[T.idx];
  const picked = T.sel[q.no];
  const remain = Math.max(0, T.minutes * 60 - Math.floor((Date.now() - T.startAt) / 1000));
  const done = Object.keys(T.sel).length;
  view().innerHTML =
    '<div class="qhead"><div><b>' + esc(T.paper.title) + '</b> <span class="qmeta">已答 ' + done + '/' + T.items.length + '</span></div>' +
    '<div><span class="tag warn" id="timer">' + fmtTime(remain) + '</span></div></div>' +
    '<div class="card" id="qcard">' + questionHTML(q, picked, null) + '</div>' +
    '<div class="footbar"><div><button class="btn ghost sm" id="prevQ" ' + (T.idx === 0 ? 'disabled' : '') + '>← 上一题</button> ' +
    '<button class="btn ghost sm" id="nextQ" ' + (T.idx + 1 >= T.items.length ? 'disabled' : '') + '>下一题 →</button></div>' +
    '<button class="btn" id="submitExam">交卷</button></div>';
  $$('#qcard .opt').forEach((b) => b.onclick = () => { T.sel[q.no] = b.dataset.k; renderExam(); });
  $('#prevQ').onclick = () => { T.idx--; renderExam(); };
  $('#nextQ').onclick = () => { T.idx++; renderExam(); };
  $('#submitExam').onclick = submitExam;
  stopTimer();
  T.timer = setInterval(() => {
    const el = $('#timer'); if (!el) return stopTimer();
    const left = Math.max(0, T.minutes * 60 - Math.floor((Date.now() - T.startAt) / 1000));
    el.textContent = fmtTime(left);
    if (left <= 0) { stopTimer(); toast('时间到，自动交卷'); submitExam(); }
  }, 1000);
}

function fmtTime(s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }

async function submitExam() {
  stopTimer();
  const ms = Date.now() - T.startAt;
  try {
    const r = await api('/api/exam/submit', { method: 'POST', body: JSON.stringify({ paper: T.paper.key, answers: T.sel, ms }) });
    T.examResult = r; T.submitted = true; saveT(); renderExamResult();
  } catch (e) { toast(e.message); }
}

function renderExamResult() {
  paintNav('sprint');
  const r = T.examResult;
  const wrong = r.detail.filter((d) => !d.correct);
  const blank = r.detail.filter((d) => !d.pick);
  const rate = Math.round((r.score / r.total) * 100);
  view().innerHTML =
    '<h1>交卷结果</h1><p class="sub">' + esc(T.paper.title) + '</p>' +
    '<div class="kpis" style="margin:14px 0">' +
    '<div class="kpi"><b>' + r.score + '/' + r.total + '</b><small>得分（' + rate + '%）</small></div>' +
    '<div class="kpi"><b>' + (r.detail.length - wrong.length) + '/' + r.detail.length + '</b><small>答对题数</small></div>' +
    '<div class="kpi"><b>' + fmtTime(Math.round(r.usedMs / 1000)) + '</b><small>用时</small></div>' +
    '<div class="kpi"><b>' + blank.length + '</b><small>未作答</small></div></div>' +
    '<div class="card"><h2>错题与解析</h2>' + (wrong.length ? wrong.map((d) => {
      const q = T.items.find((x) => x.no === d.no) || {};
      return '<div class="todo"><div class="dot">' + d.no + '</div><div class="grow"><b>' + esc((q.stem || '').slice(0, 46)) + '</b>' +
        '<p>你选 ' + (d.pick || '未答') + ' · 正确答案 ' + d.answer + (d.analysis ? ' · ' + esc(d.analysis.slice(0, 120)) : '') + '</p></div></div>';
    }).join('') : '<div class="sub">全对，这套卷没有错题。</div>') + '</div>' +
    '<div class="footbar"><a class="btn" href="#/sprint">返回特训</a><a class="btn ghost" href="#/report">看诊断报告</a></div>';
  T.items = [];
}

/* ---------------- 综合题踩点 ---------------- */
function renderSubjPick() {
  paintNav('sprint');
  const list = S.meta ? S.meta.topics : [];
  view().innerHTML = '<h1>综合题踩点</h1><p class="sub">选一个专题，写出你的答案，再对照评分要点逐条自评。</p><div class="grid">' +
    list.map((t) => '<div class="tcard' + (t.locked ? ' locked' : '') + '" data-code="' + t.code + '"><div class="code">' + t.code + '</div><b>' + esc(t.name) + '</b>' +
      '<div class="meta"><span>' + t.subCount + ' 个小问</span><span>' + (t.locked ? '🔒' : '可练') + '</span></div></div>').join('') + '</div>';
  $$('.tcard').forEach((el) => el.onclick = () => {
    if (el.classList.contains('locked')) { toast('该专题属于专业版内容'); return; }
    startSubj(el.dataset.code);
  });
}

async function startSubj(code) {
  try {
    const r = await api('/api/subjective?topic=' + code + '&limit=2');
    if (!r.items.length) { toast('该专题暂无综合题'); return; }
    T.mode = 'subj'; T.subj = { code, items: r.items, i: 0, j: 0, points: null, hits: [], graded: null, draft: '' };
    location.hash = '#/subj';
  } catch (e) { toast(e.message); if (e.status === 402) location.hash = '#/plan'; }
}

function renderSubj() {
  paintNav('sprint');
  const st = T.subj;
  if (!st) { view().innerHTML = '<div class="empty">请先选择专题。</div>'; return; }
  const s = st.items[st.i];
  if (!s) { view().innerHTML = '<div class="empty">本组综合题已完成。<a class="link" href="#/subjpick">再选一个专题</a></div>'; return; }
  const sub = s.subs[st.j];
  const head = '<div class="qhead"><div><a class="sub" href="#/subjpick">← 换专题</a></div><div class="qmeta">' + esc(s.topicName || '') + ' · 第 ' + s.no + ' 题 · ' + (st.j + 1) + '/' + s.subs.length + ' 小问</div></div>';
  const body = '<div class="card">' + blocksHTML(s) + '<div class="stem">' + esc(sub.stem) + '</div>' +
    '<div class="sub">本小问 ' + sub.score + ' 分</div>' +
    (st.points === null
      ? '<div class="field" style="margin-top:12px"><label>写下你的答案（可以只写关键词）</label><textarea id="subjDraft" rows="4" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--c-line-2);font-family:inherit;font-size:14px;resize:vertical" placeholder="例如：地形以山地丘陵为主；降水集中多暴雨；坡地开垦破坏植被……">' + esc(st.draft || '') + '</textarea></div>' +
        '<div class="footbar"><span class="sub">写完再对照要点，避免「一看就会、一写就漏」。</span><button class="btn" id="showPts">对照评分要点</button></div>'
      : (st.graded
        ? '<div class="fb ' + (st.graded.got >= st.graded.full * 0.6 ? 'ok' : 'no') + '" style="margin-top:14px"><b>自评得分 ' + st.graded.got + ' / ' + st.graded.full + ' 分</b>' +
          (st.graded.analysis ? '<div class="ana" style="margin-top:8px"><b>解题思路：</b>' + esc(st.graded.analysis) + '</div>' : '') +
          '<div class="ana" style="margin-top:8px"><b>参考答案：</b>' + esc(st.graded.answer || '') + '</div>' +
          (st.graded.rubric ? '<div class="ana" style="margin-top:8px"><b>评分细则：</b>' + esc(st.graded.rubric) + '</div>' : '') +
          (st.graded.pitfall ? '<div class="ana" style="margin-top:8px"><b>典型错误：</b>' + esc(st.graded.pitfall) + '</div>' : '') + '</div>' +
          '<div class="footbar"><button class="btn ghost sm" id="againSubj">重做本小问</button><button class="btn" id="nextSub">' + (st.j + 1 < s.subs.length ? '下一小问 →' : '下一题 →') + '</button></div>'
        : '<div class="pts">' + st.points.map((p, i) => '<div class="pt ' + (st.hits[i] ? 'on' : '') + '" data-i="' + i + '"><span class="box"></span><span>' + esc(p) + '</span></div>').join('') + '</div>' +
          '<div class="footbar"><span class="sub">勾选你实际写到的要点</span><button class="btn" id="doGrade">提交自评</button></div>')) + '</div>';

  view().innerHTML = head + body;

  if (st.points === null) {
    $('#showPts').onclick = async () => {
      st.draft = $('#subjDraft').value;
      try {
        const r = await api('/api/subjective/check', { method: 'POST', body: JSON.stringify({ id: s.id, subNo: sub.no }) });
        st.points = r.points; st.hits = r.points.map(() => false);
        renderSubj();
      } catch (e) { toast(e.message); }
    };
  } else if (!st.graded) {
    $$('.pt').forEach((el) => el.onclick = () => { const i = Number(el.dataset.i); st.hits[i] = !st.hits[i]; renderSubj(); });
    $('#doGrade').onclick = async () => {
      try {
        const r = await api('/api/subjective/check', { method: 'POST', body: JSON.stringify({ id: s.id, subNo: sub.no, hits: st.hits }) });
        st.graded = r; renderSubj();
      } catch (e) { toast(e.message); }
    };
  } else {
    $('#againSubj').onclick = () => { st.points = null; st.hits = []; st.graded = null; st.draft = ''; renderSubj(); };
    $('#nextSub').onclick = () => {
      st.points = null; st.hits = []; st.graded = null; st.draft = '';
      if (st.j + 1 < s.subs.length) st.j++;
      else { st.j = 0; st.i++; }
      renderSubj();
    };
  }
}

/* ---------------- 诊断报告 ---------------- */
async function renderReport() {
  paintNav('report');
  const r = await api('/api/report'); S.report = r;
  const bars = r.topics.map((t) => {
    const pct = t.mastery == null ? 0 : t.mastery;
    const cls = t.mastery == null ? '' : (t.mastery >= 75 ? 'ok' : t.mastery >= 50 ? 'warn' : 'err');
    return '<div class="rep-topic"><div class="nm">' + t.code + ' ' + esc(t.name) + '</div>' +
      '<div class="bar ' + cls + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="val">' + (t.mastery == null ? '未练' : t.mastery + '% · ' + t.attempts + ' 题') + '</div></div>';
  }).join('');
  const lrep = (r.lessons || []).slice().sort((a, b) => (a.mastery || 0) - (b.mastery || 0)).map((l) => {
    const pct = l.mastery == null ? 0 : l.mastery;
    const cls = l.mastery == null ? '' : (l.mastery >= 80 ? 'ok' : l.mastery >= 50 ? 'warn' : 'err');
    return '<div class="rep-topic"><div class="nm"><a href="#/lesson/' + l.id + '">课时' + l.no + ' ' + esc(l.title) + '</a></div>' +
      '<div class="bar ' + cls + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="val">' + (l.mastery == null ? '已读未练' : l.mastery + '% · ' + l.attempts + ' 题') + '</div></div>';
  }).join('');
  const tagMax = Math.max(1, ...r.errTags.map((x) => x.count));
  const tags = r.errTags.length ? r.errTags.map((x) => '<div class="rep-topic"><div class="nm">' + esc(x.tag) + '</div><div class="bar warn"><i style="width:' + Math.round(x.count / tagMax * 100) + '%"></i></div><div class="val">' + x.count + ' 次</div></div>').join('')
    : '<div class="sub">还没有错因记录。答错后点一下归因，报告会更有用。</div>';
  view().innerHTML = '<h1>诊断报告</h1><p class="sub">掌握度 = 正确率（55%）+ 记忆稳定度（45%），随每次作答与回炉更新；课时达到 80% 记为「已掌握」。</p>' +
    '<div class="kpis" style="margin:14px 0">' +
    '<div class="kpi"><b>' + (r.accuracy == null ? '—' : r.accuracy + '%') + '</b><small>总正确率（' + r.correct + '/' + r.total + '）</small></div>' +
    '<div class="kpi"><b>' + r.avgSec + ' 秒</b><small>平均每题用时</small></div>' +
    '<div class="kpi"><b>' + r.slowWrong + '</b><small>超时做错（>60 秒）</small></div>' +
    '<div class="kpi"><b>' + r.fastWrong + '</b><small>秒错（<15 秒）</small></div>' +
    '<div class="kpi"><b>' + r.unsureRight + '</b><small>蒙对（不确定但答对）</small></div>' +
    '<div class="kpi"><b>' + (r.streak || 0) + ' 天</b><small>连续学习</small></div></div>' +
    (lrep ? '<div class="card"><h2>课时掌握度（练过的）</h2><p class="sub" style="margin:-4px 0 8px">从低到高排，最上面的就是最该回炉的课时。</p>' + lrep + '</div>' : '') +
    '<div class="card"><h2>专题掌握度</h2>' + bars + '</div>' +
    '<div class="card"><h2>错因分布</h2>' + tags + '</div>' +
    '<div class="card flat"><p class="sub" style="margin:0">读法：<b>秒错多</b> → 多半是概念不清或审题偏差；<b>超时做错多</b> → 知识链没接上，回到课时学案补链条；<b>蒙对多</b> → 记忆不稳定，靠回炉把稳定度拉上去。</p></div>';
}

/* ---------------- 专业版（云端保存进度） ---------------- */
async function renderPlan() {
  paintNav('plan');
  const me = await loadMe();
  let info = {};
  try { info = await api('/api/pro/info'); } catch (e) {}
  const isPro = me.plan === 'pro';
  const until = me.user.planUntil ? new Date(me.user.planUntil).toLocaleDateString('zh-CN') : '';
  if (isPro) {
    view().innerHTML = '<h1>专业版</h1><p class="sub">当前状态：<b style="color:#16a34a">已开通专业版</b>（有效期至 ' + esc(until) + '），所有学习进度自动保存到云端。</p>' +
      '<div class="card"><h2>我的昵称</h2><p class="sub">老师后台看到的学习记录会显示这个昵称（最多 16 字）。</p>' +
      '<div class="field"><label>昵称</label><input id="nickInput" maxlength="16" value="' + esc(me.user.name === '专业版学员' ? '' : (me.user.name || '')) + '" placeholder="例如 地理小达人"></div>' +
      '<div class="err-msg" id="nickErr"></div><button class="btn" id="nickBtn">保存昵称</button></div>' +
      '<div class="card"><h2>跨设备找回进度</h2><p class="sub">换电脑或换手机时，在另一台设备打开本站的「专业版」页，输入你的同一个激活码即可恢复全部云端进度。请务必保存好激活码。</p></div>' +
      '<div class="card"><h2>续期</h2><p class="sub">输入新的激活码，有效期将在当前基础上累加。</p>' +
      '<div class="field"><label>新激活码</label><input id="renewInput" placeholder="JW-XXXX-XXXX-XXXX" style="text-transform:uppercase"></div>' +
      '<div class="err-msg" id="codeErr"></div><button class="btn" id="renewBtn">立即续期</button></div>' +
      '<div class="card flat"><button class="btn ghost" id="backGuestBtn">退出当前专业版（切换到免费体验）</button> <span class="sub">退出后云端进度不会丢失</span></div>';
    $('#nickBtn').onclick = async () => {
      const nm = $('#nickInput').value.trim();
      if (!nm) { $('#nickErr').textContent = '请输入昵称（1~16 个字）'; return; }
      try {
        const r = await api('/api/pro/profile', { method: 'POST', body: JSON.stringify({ name: nm }) });
        toast('昵称已保存：' + r.name);
        await loadMe(); renderPlan();
      } catch (e) { $('#nickErr').textContent = e.message; }
    };
    $('#renewBtn').onclick = async () => {
      try {
        const r = await api('/api/redeem', { method: 'POST', body: JSON.stringify({ code: $('#renewInput').value }) });
        toast(r.message || '续期成功'); await loadMe(); renderPlan();
      } catch (e) { $('#codeErr').textContent = e.message; }
    };
    $('#backGuestBtn').onclick = async () => {
      localStorage.removeItem(PRO_TOKEN_KEY); AUTH.token = null;
      try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
      if (AUTH.demo) { await startGuestSession(); location.hash = '#/'; route(); }
      else { S.me = null; location.hash = '#/auth'; route(); }
    };
    return;
  }
  const isGuestMode = me.plan === 'guest';
  const cmpRows = isGuestMode
    ? '<tr><td>全部课时（36 课时）/ 专题（11 个）</td><td class="c">✓ 全部开放</td><td class="c">✓ 全部开放</td></tr>' +
      '<tr><td>每日题量 / 综合题踩点</td><td class="c">不限</td><td class="c">不限</td></tr>' +
      '<tr><td>限时套卷（59 套真题与模块卷）</td><td class="c">✓ 全部可练</td><td class="c">✓ 全部可练</td></tr>' +
      '<tr><td>自适应练习 / 间隔重复 / 诊断报告</td><td class="c">✓</td><td class="c">✓</td></tr>' +
      '<tr><td><b>进度是否保存</b></td><td class="c" style="color:#b45309"><b>不保存</b>（刷新/关闭即清零）</td><td class="c" style="color:#16a34a"><b>云端长期保存</b></td></tr>' +
      '<tr><td><b>换手机 / 换电脑继续学</b></td><td class="c">✗ 不支持</td><td class="c">✓ 输入激活码即可找回</td></tr>' +
      '<tr><td><b>费用</b></td><td class="c">¥0</td><td class="c"><b>' + esc(info.price || '29 元 / 180 天') + '</b></td></tr>'
    : '<tr><td>每日练习题量</td><td class="c">12 题</td><td class="c">不限</td></tr><tr><td>可学课时 / 专题</td><td class="c">T1–T3 范围内</td><td class="c">全部 36 课时 · 11 专题</td></tr><tr><td>可练试卷</td><td class="c">2 套</td><td class="c">全部 59 套</td></tr>';
  const contactLine = info.contact
    ? '<p style="font-size:14px;margin:6px 0">微信号 / 联系方式：<b>' + esc(info.contact) + '</b></p>'
    : '';
  const contactQrHtml = '<div class="qr-box" style="margin-top:8px"><img src="' + esc(info.contactQr || '/pay/contact_qr.png') + '" alt="老师微信二维码" onerror="this.parentNode.style.display=\'none\'"><div style="font-size:12px;color:#64748b;margin-top:4px">扫码添加老师微信领激活码</div></div>';
  view().innerHTML = '<h1>专业版 · 云端保存进度</h1><p class="sub">当前：' + (isGuestMode ? '免费体验模式（功能全开，进度不保存）' : '免费版') + '</p>' +
    '<div class="card"><table class="cmp"><tr><th>权益</th><th class="c">' + (isGuestMode ? '免费体验版' : '免费版') + '</th><th class="c">专业版</th></tr>' + cmpRows + '</table></div>' +
    '<div class="card"><h2>开通方式（微信付款领激活码）</h2>' +
      '<div class="pay-grid">' +
        '<div><div class="qr-box"><div id="payQrWrap"><img src="' + esc(info.payQr || '/pay/pay_qr.png') + '" alt="微信收款码" onerror="this.style.display=\'none\';document.getElementById(\'payMiss\').style.display=\'block\'"><div class="qr-miss" id="payMiss" style="display:none">收款码暂未上传<br>请将收款码图片放到 public/pay/pay_qr.png</div></div></div>' +
        contactLine + contactQrHtml +
        '<p class="sub" style="margin:4px 0">① 微信扫码支付 <b>' + esc(info.price || '29 元 / 180 天') + '</b>（可备注“地球密码”）<br>② 添加老师微信发送付款截图，领取你的专属激活码<br>③ 在右侧输入激活码，立即开通云端进度保存</p></div>' +
        '<div><div class="field"><label>输入专业版激活码（开通 / 找回进度通用）</label><input id="codeInput" placeholder="JW-XXXX-XXXX-XXXX" style="text-transform:uppercase;font-size:16px;letter-spacing:1px"></div>' +
        '<div class="err-msg" id="codeErr"></div>' +
        '<button class="btn" id="redeemBtn" style="width:100%">开通 / 找回专业版</button>' +
        '<p class="sub" style="margin-top:12px">• <b>第一次输入</b>：开通新的专业版档案，有效期开始计算，<b>本次尚未保存的做题进度也会一并带入云端</b>。<br>• <b>以后再次输入</b>：无论在电脑还是手机，直接恢复该激活码对应的云端进度。<br>• 请妥善保存激活码，它就是你的进度钥匙。</p></div>' +
      '</div></div>';
  $('#redeemBtn').onclick = async () => {
    const code = $('#codeInput').value.trim().toUpperCase();
    if (!code) { $('#codeErr').textContent = '请输入激活码'; return; }
    try {
      $('#codeErr').textContent = '';
      const r = await api('/api/pro/login', { method: 'POST', body: JSON.stringify({ code }) });
      AUTH.token = r.token;
      try { localStorage.setItem(PRO_TOKEN_KEY, r.token); } catch (e) {}
      toast(r.message || '已开通专业版');
      S.me = null; S.meta = null; T.items = [];
      await loadMe();
      location.hash = '#/';
      route();
    } catch (e) { $('#codeErr').textContent = e.message; }
  };
}

/* ---------------- 路由 ---------------- */
async function route() {
  stopTimer();
  cleanupReader();
  const lb = $('#lightbox'); if (lb) lb.classList.remove('on');
  const h = (location.hash || '#/').replace(/^#/, '');
  if (!S.me) {
    try { await loadMe(); } catch (e) { S.me = null; }
  }
  if (!S.me) { return renderAuth(); }
  const parts = h.split('/').filter(Boolean);
  const p0 = parts[0] || '';
  try {
    if (p0 === '') return renderHome();
    if (p0 === 'lessons') return renderLessons();
    if (p0 === 'lesson') return renderLesson(parts[1] || 'L5');
    if (p0 === 'weave') return renderWeave();
    if (p0 === 'topic') return renderTopic(parts[1] || 'T1');
    if (p0 === 'train') {
      if (!T.items.length) restoreT();
      if (!T.items.length) return renderHome();
      return T.mode === 'exam' ? renderExam() : renderTrain();
    }
    if (p0 === 'sprint') return renderSprint();
    if (p0 === 'subj') return renderSubj();
    if (p0 === 'subjpick') { if (!S.meta) S.meta = await api('/api/meta'); return renderSubjPick(); }
    if (p0 === 'report') return renderReport();
    if (p0 === 'plan') return renderPlan();
    if (p0 === 'auth') return renderAuth();
    return renderHome();
  } catch (e) {
    if (e.status === 401) {
      if (AUTH.demo) {
        try { await startGuestSession(); } catch (e2) { S.me = null; return renderAuth(); }
        return route();
      }
      S.me = null; return renderAuth();
    }
    view().innerHTML = '<div class="card"><h2>出错了</h2><p class="sub">' + esc(e.message) + '</p><p><a class="btn sm ghost" href="#/">回首页</a></p></div>';
  }
}

window.addEventListener('hashchange', route);
/* 在线演示模式：优先恢复本机专业版令牌；否则以免登录访客进入（全功能开放，刷新即清零进度）。源码默认关闭。 */
(async function () {
  try {
    const h = await fetch('/api/health').then((r) => r.json());
    if (h && h.demo) {
      AUTH.demo = true;
      const savedPro = localStorage.getItem(PRO_TOKEN_KEY);
      if (savedPro) {
        AUTH.token = savedPro;
        try { await loadMe(); if (S.me.plan !== 'pro') throw new Error('not pro'); }
        catch (e) { localStorage.removeItem(PRO_TOKEN_KEY); AUTH.token = null; S.me = null; }
      }
      if (!S.me) await startGuestSession();
    }
  } catch (e) { /* 演示自动进入失败则回退到正常登录页 */ }
  route();
})();
