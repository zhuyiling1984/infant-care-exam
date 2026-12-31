/* 育婴师在线测试 · 考生端 */
(function () {
  "use strict";
  var CFG = window.EXAM_CONFIG;
  var META = window.EXAM_META;
  var ALL = window.EXAM_QUESTIONS;
  var CODES = window.YBCodes;
  var LETTERS = "ABCD";
  var MODULES = [
    ["V", "职业素养与法规"],
    ["G", "生长发育与心理基础"],
    ["C", "生活照料"],
    ["S", "安全防护"],
    ["H", "保健与护理（非医疗）"],
    ["E", "教育实施"]
  ];

  var state = null;
  var timerId = null;
  var optCache = {};
  var lastSubmitReason = "";

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function fmtTime(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    return pad(Math.floor(s / 60)) + ":" + pad(s % 60);
  }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function hashSeed(str) {
    return parseInt(CODES.sha256Hex(str).slice(0, 8), 16) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, seedStr) {
    var a = arr.slice(), rnd = mulberry32(hashSeed(seedStr));
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------- storage ----------
  function stateKey(code) { return "yb_exam_state_v1:" + code; }
  function loadState(code) {
    try { return JSON.parse(localStorage.getItem(stateKey(code)) || "null"); } catch (e) { return null; }
  }
  function saveState() {
    if (!state) return;
    try { localStorage.setItem(stateKey(state.code), JSON.stringify(state)); } catch (e) {}
  }
  function deviceList() {
    try { return JSON.parse(localStorage.getItem("yb_exam_device_v1") || "[]"); } catch (e) { return []; }
  }
  function saveDeviceList(list) {
    try { localStorage.setItem("yb_exam_device_v1", JSON.stringify(list)); } catch (e) {}
  }

  // ---------- paper helpers ----------
  function paperQuestions(paper) {
    var list = ALL.filter(function (q) { return q.paper === paper; });
    list.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    return list;
  }
  function orderFor(st) {
    if (!st.order) {
      st.order = shuffled(paperQuestions(st.paper).map(function (q) { return q.id; }), "order|" + st.code);
      saveState();
    }
    return st.order;
  }
  function qById(id) {
    for (var i = 0; i < ALL.length; i++) if (ALL[i].id === id) return ALL[i];
    return null;
  }
  function optOrderFor(st, qid) {
    var key = st.code + "|" + qid;
    if (!optCache[key]) optCache[key] = shuffled([0, 1, 2, 3], "opt|" + key);
    return optCache[key];
  }
  function answeredSet(st) {
    var s = {};
    for (var k in st.answers) if (st.answers[k] && st.answers[k].length) s[k] = true;
    return s;
  }

  // ---------- view switching ----------
  function show(viewId) {
    ["viewLogin", "viewExam", "viewReport"].forEach(function (id) {
      $(id).classList.toggle("hidden", id !== viewId);
    });
    window.scrollTo(0, 0);
  }

  // ---------- login ----------
  function initLogin() {
    document.title = CFG.title;
    $("brandOrg").textContent = CFG.org;
    var meta = document.querySelectorAll("#topMeta .pill");
    if (meta[0]) meta[0].textContent = (META.singleCount + META.multiCount) + " 题 · 满分 " + META.totalScore;
    if (meta[1]) meta[1].textContent = (CFG.durationMinutes || 60) + " 分钟";

    if (CFG.showDemo && CFG.demoCodes && CFG.demoCodes.length) {
      $("demoBox").classList.remove("hidden");
      $("demoList").innerHTML = CFG.demoCodes.map(function (d, i) {
        return '<div>' + esc(d.name) + '｜手机 <code data-i="' + i + '" data-k="phone">' + esc(d.phone) + '</code>｜邀请码 <code data-i="' + i + '" data-k="code">' + esc(d.code) + '</code>（' + esc(d.paper) + '卷）</div>';
      }).join("");
      $("demoList").addEventListener("click", function (e) {
        var t = e.target.closest("code[data-i]");
        if (!t) return;
        var d = CFG.demoCodes[+t.getAttribute("data-i")];
        $("phone").value = d.phone;
        $("code").value = d.code;
        $("consent").checked = true;
        $("loginErr").classList.add("hidden");
        toast("已填入体验信息，点击“验证并进入测试”");
      });
    }

    $("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var err = $("loginErr");
      err.classList.add("hidden");
      var phone = $("phone").value.replace(/\s+/g, "");
      var rawCode = $("code").value;
      if (!/^1[3-9]\d{9}$/.test(phone)) return showErr("请输入正确的 11 位手机号");
      if (!$("consent").checked) return showErr("请先勾选同意说明后再开始测试");
      var v = CODES.verifyCode(rawCode);
      if (!v.ok) return showErr(v.reason);
      var code = v.code;

      var existing = loadState(code);
      if (existing) {
        if (existing.phone !== phone) {
          return showErr("该邀请码已绑定手机号尾号 " + existing.phone.slice(-4) + "，其他手机号不能使用。如非本人操作请联系发码人。");
        }
        state = existing;
        if (state.submitted) { showReport(); } else { enterExam(); }
        return;
      }

      // device rate limit
      var now = Date.now();
      var list = deviceList().filter(function (x) { return now - x.ts < 24 * 3600 * 1000; });
      if (list.length >= (CFG.deviceDailyLimit || 3)) {
        return showErr("当前设备 24 小时内已绑定 " + list.length + " 个邀请码，已达上限。请使用本人手机，或联系管理员处理。");
      }
      var demo = (CFG.demoCodes || []).filter(function (d) { return d.code === code; })[0];
      state = {
        code: code,
        phone: phone,
        name: demo ? demo.name : "",
        paper: v.paper,
        startedAt: now,
        deadline: now + (CFG.durationMinutes || 60) * 60000,
        answers: {},
        current: 0,
        submitted: false,
        switchCount: 0,
        result: null
      };
      list.push({ code: code, ts: now });
      saveDeviceList(list);
      saveState();
      enterExam();
    });

    function showErr(msg) {
      var box = $("loginErr");
      box.textContent = msg;
      box.classList.remove("hidden");
    }
  }

  // ---------- exam ----------
  function enterExam() {
    show("viewExam");
    $("examWho").textContent = (state.name ? state.name + " · " : "") + "手机尾号 " + state.phone.slice(-4);
    $("examPaper").textContent = state.paper + " 卷";
    $("switchWarn").classList.add("hidden");
    if (state.switchCount > 0) {
      $("switchWarn").textContent = "提示：已记录切屏 / 切换页面 " + state.switchCount + " 次。请诚信作答。";
      $("switchWarn").classList.remove("hidden");
    }
    renderExam();
    startTimer();
  }

  function renderExam() {
    var order = orderFor(state);
    var total = order.length;
    if (state.current >= total) state.current = total - 1;
    if (state.current < 0) state.current = 0;
    var q = qById(order[state.current]);
    var sel = state.answers[q.id] || [];
    var ord = optOrderFor(state, q.id);
    var isMulti = q.type === "multi";

    var html = '<div class="q-meta">' +
      '<span class="tag">第 ' + (state.current + 1) + ' / ' + total + ' 题</span>' +
      '<span class="tag ' + (isMulti ? "multi" : "single") + '">' + (isMulti ? "双选 · 选 2 项" : "单选 · 选 1 项") + '</span>' +
      '<span class="tag">' + esc(q.moduleName) + '</span>' +
      '<span class="tag">' + esc(q.topic) + '</span>' +
      '</div>' +
      '<div class="q-stem">' + esc(q.stem) + '</div>' +
      '<div class="q-hint">' + (isMulti ? "本题需选择 2 个正确选项；全部选对得 1 分，漏选、错选不得分。" : "本题为单选题，选出 1 个最佳答案。") + '</div>' +
      '<div class="opts" id="opts"></div>' +
      '<div class="exam-actions">' +
      '<div class="actions-left">' +
      '<button class="btn ghost" id="btnPrev"' + (state.current === 0 ? " disabled" : "") + '>上一题</button>' +
      '<button class="btn ghost" id="btnNext"' + (state.current === total - 1 ? " disabled" : "") + '>下一题</button>' +
      '</div>' +
      '<div class="actions-right">' +
      '<button class="btn soft" id="btnJumpUnanswered">下一道未答</button>' +
      '</div></div>';

    $("qCard").innerHTML = html;
    var optsEl = $("opts");
    for (var d = 0; d < 4; d++) {
      var orig = ord[d];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "opt" + (sel.indexOf(orig) >= 0 ? " selected" : "");
      b.setAttribute("data-orig", orig);
      b.innerHTML = '<span class="key">' + LETTERS[d] + '</span><span class="txt">' + esc(q.options[orig]) + '</span>';
      b.addEventListener("click", onSelectOption.bind(null, q, orig));
      optsEl.appendChild(b);
    }
    $("btnPrev").addEventListener("click", function () { go(state.current - 1); });
    $("btnNext").addEventListener("click", function () { go(state.current + 1); });
    $("btnJumpUnanswered").addEventListener("click", jumpUnanswered);
    renderGrid();
  }

  function onSelectOption(q, orig) {
    if (state.submitted) return;
    var arr = (state.answers[q.id] || []).slice();
    if (q.type === "single") {
      arr = [orig];
    } else {
      var at = arr.indexOf(orig);
      if (at >= 0) arr.splice(at, 1);
      else if (arr.length >= 2) { toast("双选只能选 2 项，请先取消已选的一项"); return; }
      else arr.push(orig);
      arr.sort();
    }
    if (arr.length) state.answers[q.id] = arr; else delete state.answers[q.id];
    saveState();
    renderExam();
    if (q.type === "single" && state.current < orderFor(state).length - 1) {
      setTimeout(function () { go(state.current + 1); }, 160);
    }
  }

  function go(idx) {
    var total = orderFor(state).length;
    if (idx < 0 || idx >= total) return;
    state.current = idx;
    saveState();
    renderExam();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function jumpUnanswered() {
    var order = orderFor(state), total = order.length;
    for (var i = 0; i < total; i++) {
      var idx = (state.current + 1 + i) % total;
      var qid = order[idx];
      if (!state.answers[qid] || !state.answers[qid].length) {
        if (idx === state.current) { toast("所有题目均已作答"); return; }
        go(idx); return;
      }
    }
    toast("所有题目均已作答");
  }

  function renderGrid() {
    var order = orderFor(state);
    var ans = answeredSet(state);
    var fc = document.createDocumentFragment();
    for (var i = 0; i < order.length; i++) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "q-dot" + (ans[order[i]] ? " answered" : "") + (i === state.current ? " current" : "");
      b.textContent = i + 1;
      b.addEventListener("click", go.bind(null, i));
      fc.appendChild(b);
    }
    var grid = $("qGrid");
    grid.innerHTML = "";
    grid.appendChild(fc);
    var cnt = Object.keys(ans).length;
    $("answeredCount").textContent = cnt + " / " + order.length;
    var cur = grid.querySelector(".current");
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }

  function startTimer() {
    if (timerId) clearInterval(timerId);
    tick();
    timerId = setInterval(tick, 1000);
  }
  function tick() {
    if (!state || state.submitted) { if (timerId) clearInterval(timerId); return; }
    var left = state.deadline - Date.now();
    var t = $("timer");
    if (t) {
      t.textContent = fmtTime(left);
      t.classList.toggle("low", left <= 5 * 60 * 1000);
    }
    if (left <= 0) {
      if (timerId) clearInterval(timerId);
      lastSubmitReason = "timeout";
      submitExam(true);
    }
  }

  // ---------- submit & grade ----------
  function requestSubmit() {
    var total = orderFor(state).length;
    var answered = Object.keys(answeredSet(state)).length;
    var left = total - answered;
    var msg = left > 0
      ? "还有 " + left + " 题未作答，未答按错题计 0 分。确认现在交卷吗？交卷后不能再修改。"
      : "已全部作答（" + total + " 题），确认交卷吗？交卷后不能再修改。";
    showModal("确认交卷", msg, "确认交卷", "再检查一下", function () { submitExam(false); });
  }

  function submitExam(auto) {
    if (state.submitted) return;
    if (timerId) clearInterval(timerId);
    var order = orderFor(state);
    var mod = {};
    MODULES.forEach(function (m) { mod[m[0]] = { total: 0, correct: 0 }; });
    var score = 0, correctCount = 0;
    var details = [];
    order.forEach(function (qid) {
      var q = qById(qid);
      var user = state.answers[qid] || [];
      var ok = user.length === q.answer.length && user.every(function (x) { return q.answer.indexOf(x) >= 0; });
      mod[q.module].total++;
      if (ok) { mod[q.module].correct++; score++; correctCount++; }
      else {
        var topics = q.topic;
        details.push({ id: qid, user: user, ok: false, topic: topics });
      }
    });
    var lv = CFG.levels.filter(function (l) { return score >= l.min; })[0] || CFG.levels[CFG.levels.length - 1];
    var start = state.startedAt, end = Math.min(Date.now(), state.deadline);
    state.submitted = true;
    state.submittedAt = Date.now();
    state.result = {
      score: score,
      total: order.length,
      correctCount: correctCount,
      wrongCount: order.length - correctCount,
      level: lv.name,
      levelCls: lv.cls,
      levelDesc: lv.desc,
      moduleStats: mod,
      usedMinutes: Math.max(1, Math.round((end - start) / 60000)),
      auto: !!auto
    };
    state.receipt = CODES.encodeReceipt({
      v: 1, c: state.code, n: state.name || "", ph: state.phone.slice(-4),
      s: score, l: lv.name, t: state.submittedAt,
      m: (function () { var o = {}; MODULES.forEach(function (m) { o[m[0]] = mod[m[0]].total ? Math.round(mod[m[0]].correct / mod[m[0]].total * 100) : 0; }); return o; })()
    });
    saveState();
    showReport();
  }

  // ---------- report ----------
  function showReport() {
    show("viewReport");
    var r = state.result;
    if (!r) { show("viewLogin"); return; }
    var order = orderFor(state);
    var percent = r.score;
    var circ = 2 * Math.PI * 52;
    var dash = circ * (1 - Math.min(1, percent / 100));
    var color = r.score >= 80 ? "#0f766e" : (r.score >= 60 ? "#d97706" : "#b42318");
    var modHtml = "";
    var weak = [];
    MODULES.forEach(function (m) {
      var s = r.moduleStats[m[0]] || { total: 0, correct: 0 };
      var p = s.total ? Math.round(s.correct / s.total * 100) : 0;
      if (p < 60) weak.push(m[1]);
      modHtml += '<div class="module-row"><div>' + esc(m[1]) + '</div><div class="bar"><i class="' + (p < 60 ? "low" : "") + '" style="width:' + p + '%"></i></div><div style="text-align:right;font-variant-numeric:tabular-nums">' + s.correct + '/' + s.total + '</div></div>';
    });

    var wrongIds = [];
    order.forEach(function (qid) {
      var q = qById(qid);
      var user = state.answers[qid] || [];
      var ok = user.length === q.answer.length && user.every(function (x) { return q.answer.indexOf(x) >= 0; });
      if (!ok) wrongIds.push({ q: q, user: user });
    });

    var wrongHtml = "";
    wrongIds.forEach(function (w, i) {
      var q = w.q;
      var optOrd = optOrderFor(state, q.id);
      function labelOf(orig) {
        var pos = optOrd.indexOf(orig);
        return LETTERS[pos] + "．" + esc(q.options[orig]);
      }
      var yours = w.user.length ? w.user.map(labelOf).join("；") : "未作答";
      var right = q.answer.map(labelOf).join("；");
      wrongHtml += '<div class="wrong-item">' +
        '<div class="w-stem">' + (i + 1) + '. ' + esc(q.stem) + '</div>' +
        '<div class="line">你的答案：<b class="you">' + yours + '</b></div>' +
        '<div class="line">正确答案：<b class="right">' + right + '</b></div>' +
        '<div class="exp">解析：' + esc(q.explanation) + '</div>' +
        '<div class="src">' + esc(q.moduleName) + ' · ' + esc(q.topic) + ' ｜ 依据：' + esc(q.source) + '</div>' +
        '</div>';
    });
    if (!wrongIds.length) wrongHtml = '<div class="alert ok">全部答对，没有错题。</div>';

    var weakHtml;
    if (weak.length) {
      weakHtml = '<div class="alert warn"><b>建议补训模块：</b>' + weak.map(function (x) { return "「" + esc(x) + "」"; }).join("、") + '。可结合错题解析回看培训包对应单元，或安排带教实操。</div>';
    } else {
      weakHtml = '<div class="alert ok">各知识模块得分率均在 60% 及以上，知识结构较均衡。建议继续保持，并通过实操带教巩固。</div>';
    }

    var html = '' +
      '<div class="card">' +
      '<div class="score-hero">' +
      '<div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="#e8eeea" stroke-width="10"></circle><circle cx="60" cy="60" r="52" fill="none" stroke="' + color + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + dash.toFixed(1) + '"></circle></svg><div class="val"><b>' + r.score + '</b><span>总分 / 100</span></div></div>' +
      '<div>' +
      '<div class="muted">' + esc(CFG.org) + ' · ' + esc(CFG.title) + '</div>' +
      '<h1 style="margin:4px 0 8px">' + (state.name ? esc(state.name) + "，" : "") + '你的测评结果</h1>' +
      '<div><span class="level-badge ' + r.levelCls + '">' + esc(r.level) + '</span> <span class="muted">手机尾号 ' + state.phone.slice(-4) + ' · ' + state.paper + ' 卷 · 用时约 ' + r.usedMinutes + ' 分钟 · ' + fmtDateTime(state.submittedAt) + '</span></div>' +
      '<p style="margin:10px 0 0;font-size:14px;color:var(--ink-2)">' + esc(r.levelDesc) + '</p>' +
      (r.auto ? '<div class="alert warn" style="margin-top:12px">考试时间已到，系统已自动交卷。</div>' : '') +
      '<p class="muted" style="margin:10px 0 0">答对 ' + r.correctCount + ' / ' + r.total + ' 题，错题 ' + r.wrongCount + ' 题。测评结果不替代职业资格证书，不作为唯一录用依据。</p>' +
      '</div></div>' +
      '<div class="row no-print" style="margin-top:18px">' +
      '<button class="btn primary" onclick="window.print()">打印 / 保存为 PDF</button>' +
      '<button class="btn ghost" id="btnCopyReceipt">复制成绩回执（发给管理员汇总）</button>' +
      '<button class="btn ghost" id="btnLogout">退出 / 返回登录</button>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="section-title">各模块得分</div>' +
      '<div class="module-list">' + modHtml + '</div>' +
      '<div style="margin-top:14px">' + weakHtml + '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="section-title">成绩回执</div>' +
      '<p class="small muted">把下面这串回执码复制发给管理员，管理员导入后即可汇总成绩（无需截图，不含完整手机号）。</p>' +
      '<div class="receipt no-print" id="receiptText">' + esc(state.receipt) + '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="section-title">错题解析（' + wrongIds.length + ' 题）</div>' +
      '<details class="review" open><summary>展开 / 收起错题列表</summary>' + wrongHtml + '</details>' +
      '</div>' +

      '<div class="card">' +
      '<div class="section-title">说明</div>' +
      '<p class="small muted" style="margin:0">本测试依据育婴员国家基本职业培训包（五级至三级）及 WHO 婴幼儿喂养指南编制，仅考查培训大纲级知识要点，不涉及疾病诊断、用药与治疗。若婴幼儿出现黄疸、发热、脐部感染、腹泻脱水等异常征象，正确做法是识别并转诊就医，不自行用药。专家包 v1.0.1。</p>' +
      '</div>';

    $("viewReport").innerHTML = html;
    $("btnCopyReceipt").addEventListener("click", function () { copyText(state.receipt, "成绩回执已复制"); });
    $("btnLogout").addEventListener("click", function () {
      state = null;
      if (timerId) clearInterval(timerId);
      show("viewLogin");
      $("code").value = "";
      $("loginErr").classList.add("hidden");
    });
  }

  // ---------- ui helpers ----------
  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || "已复制"); }, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast(okMsg || "已复制"); } catch (e) { toast("复制失败，请手动选择文本复制"); }
      document.body.removeChild(ta);
    }
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $("toastBox");
    if (!el) {
      el = document.createElement("div");
      el.id = "toastBox";
      el.style.cssText = "position:fixed;left:50%;bottom:34px;transform:translateX(-50%);background:#123c38;color:#fff;padding:10px 16px;border-radius:10px;font-size:13.5px;z-index:99;box-shadow:0 10px 30px rgba(0,0,0,.2);max-width:86vw;text-align:center;opacity:0;transition:opacity .2s";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = "1";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.opacity = "0"; }, 2200);
  }
  function showModal(title, msg, okText, cancelText, onOk) {
    var root = $("modalRoot");
    root.innerHTML = '<div class="modal-mask" id="modalMask"><div class="modal"><h3>' + esc(title) + '</h3><p>' + esc(msg) + '</p><div class="row"><button class="btn ghost" id="modalCancel">' + esc(cancelText) + '</button><button class="btn primary" id="modalOk">' + esc(okText) + '</button></div></div></div>';
    $("modalCancel").addEventListener("click", close);
    $("modalOk").addEventListener("click", function () { close(); onOk(); });
    $("modalMask").addEventListener("click", function (e) { if (e.target.id === "modalMask") close(); });
    function close() { root.innerHTML = ""; }
  }

  // ---------- anti-cheat light ----------
  function initAntiCheat() {
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && state && !state.submitted && !$("viewExam").classList.contains("hidden")) {
        state.switchCount = (state.switchCount || 0) + 1;
        saveState();
      } else if (!document.hidden && state && !state.submitted && $("switchWarn")) {
        var w = $("switchWarn");
        w.textContent = "提示：已记录切屏 / 切换页面 " + state.switchCount + " 次。请诚信作答。";
        w.classList.remove("hidden");
      }
    });
    ["copy", "cut", "contextmenu", "selectstart"].forEach(function (evt) {
      document.addEventListener(evt, function (e) {
        if (e.target.closest && e.target.closest("#qCard")) e.preventDefault();
      });
    });
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && ["c", "x", "a", "u", "s"].indexOf((e.key || "").toLowerCase()) >= 0) {
        if (state && !state.submitted && !$("viewExam").classList.contains("hidden")) e.preventDefault();
      }
    });
  }

  // ---------- boot ----------
  function boot() {
    initLogin();
    initAntiCheat();
    $("btnSubmit").addEventListener("click", requestSubmit);
    window.addEventListener("beforeunload", function (e) {
      if (state && !state.submitted && !$("viewExam").classList.contains("hidden")) {
        saveState();
        e.preventDefault(); e.returnValue = "";
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
