/* 管理员台 · 生成邀请码 / 导入回执 / 导出汇总 */
(function () {
  "use strict";
  var CFG = window.EXAM_CONFIG;
  var CODES = window.YBCodes;
  var K = "yb_admin_roster_v1";

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function fmt(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(K) || "[]"); } catch (e) { return []; }
  }
  function save(rows) {
    localStorage.setItem(K, JSON.stringify(rows));
  }
  var rows = load();

  // ---------- gate ----------
  function initGate() {
    if (sessionStorage.getItem("yb_admin_ok") === "1") return enter();
    $("btnGate").addEventListener("click", tryPass);
    $("pass").addEventListener("keydown", function (e) { if (e.key === "Enter") tryPass(); });
    function tryPass() {
      if ($("pass").value === CFG.adminPass) { sessionStorage.setItem("yb_admin_ok", "1"); enter(); }
      else { $("gateErr").textContent = "口令不正确"; $("gateErr").classList.remove("hidden"); }
    }
  }
  function enter() {
    $("gate").classList.add("hidden");
    $("adminMain").classList.remove("hidden");
    bindTabs();
    bindActions();
    renderAll();
  }

  function bindTabs() {
    $("tabs").addEventListener("click", function (e) {
      var t = e.target.closest(".tab"); if (!t) return;
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === t); });
      var tab = t.getAttribute("data-tab");
      ["gen", "receipt", "help"].forEach(function (k) { $("tab-" + k).classList.toggle("hidden", k !== tab); });
    });
  }

  function nextPaper() {
    var active = rows.filter(function (r) { return r.status !== "已作废"; }).length;
    return ["A", "B", "C"][active % 3];
  }
  function newCode(paper) {
    for (var i = 0; i < 20; i++) {
      var serial = CODES.randomSerial();
      var code = CODES.makeCode(paper, serial);
      if (!rows.some(function (r) { return r.code === code; }) && !(CFG.demoCodes || []).some(function (d) { return d.code === code; })) return code;
    }
    return CODES.makeCode(paper, CODES.randomSerial());
  }
  function addRow(name, phone, paper, fixedCode) {
    var code = fixedCode || newCode(paper);
    rows.push({ name: name, phone: phone, code: code, paper: paper, status: "未测试", score: "", level: "", time: "", receipt: "" });
  }

  function bindActions() {
    $("btnGenerate").addEventListener("click", function () {
      var lines = $("rosterInput").value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (!lines.length) return msg("genMsg", "error", "请先粘贴名单（每行：姓名,手机号）");
      var added = 0, skipped = [];
      lines.forEach(function (line, i) {
        var parts = line.split(/[,，\t]+|\s{1,}/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (parts.length < 2) { skipped.push("第 " + (i + 1) + " 行格式不对"); return; }
        var name = parts[0], phone = parts[1].replace(/\D/g, "");
        if (!/^1[3-9]\d{9}$/.test(phone)) { skipped.push("第 " + (i + 1) + " 行手机号无效"); return; }
        if (rows.some(function (r) { return r.phone === phone && r.status !== "已作废"; })) { skipped.push(name + " 手机号已存在"); return; }
        addRow(name, phone, nextPaper());
        added++;
      });
      save(rows); renderAll();
      var text = "成功生成 " + added + " 个邀请码";
      if (skipped.length) text += "；跳过 " + skipped.length + " 行：" + skipped.slice(0, 4).join("；") + (skipped.length > 4 ? " 等" : "");
      msg("genMsg", added ? "ok" : "warn", text);
      if (added) $("rosterInput").value = "";
    });

    $("btnDemoGenerate").addEventListener("click", function () {
      var added = 0;
      (CFG.demoCodes || []).forEach(function (d) {
        if (!rows.some(function (r) { return r.code === d.code; })) { addRow(d.name, d.phone, d.paper, d.code); added++; }
      });
      save(rows); renderAll();
      msg("genMsg", "ok", added ? "已加入 " + added + " 个体验码（与考生端“体验通道”一致）" : "体验码已存在");
    });

    $("btnDownloadRoster").addEventListener("click", function () { downloadCSV("邀请码发放表"); });
    $("btnDownloadSummary").addEventListener("click", function () { downloadCSV("成绩汇总表"); });
    $("btnDownloadSummary2").addEventListener("click", function () { downloadCSV("成绩汇总表"); });
    $("btnClearRoster").addEventListener("click", function () {
      if (!rows.length) return;
      if (!confirm("确认清空本机全部名单与成绩？此操作不可恢复，建议先下载 CSV 备份。")) return;
      rows = []; save(rows); renderAll(); msg("genMsg", "warn", "已清空本机名单");
    });

    $("btnImport").addEventListener("click", function () {
      var list = $("receiptInput").value.split(/\r?\n|[\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (!list.length) return msg("importMsg", "error", "请粘贴至少一条回执码");
      var ok = 0, fail = [];
      list.forEach(function (raw, i) {
        var r = CODES.decodeReceipt(raw);
        if (!r.ok) { fail.push("第 " + (i + 1) + " 条：" + r.reason); return; }
        var d = r.data;
        var row = rows.filter(function (x) { return x.code === d.c; })[0];
        if (!row) {
          row = { name: d.n || "未登记考生", phone: d.ph ? "尾号" + d.ph : "", code: d.c, paper: d.c.charAt(3) || "A", status: "已交卷", score: "", level: "", time: "", receipt: "" };
          rows.push(row);
        }
        row.score = d.s;
        row.level = d.l || "";
        row.time = d.t ? fmt(d.t) : "";
        row.receipt = raw;
        if (row.status !== "已作废") row.status = "已交卷";
        ok++;
      });
      save(rows); renderAll();
      var text = "成功导入 " + ok + " 条回执";
      if (fail.length) text += "；失败 " + fail.length + " 条：" + fail.slice(0, 3).join("；");
      msg("importMsg", ok ? "ok" : "error", text);
      if (ok) $("receiptInput").value = "";
    });
  }

  function msg(id, type, text) {
    $(id).innerHTML = '<div class="alert ' + type + '">' + esc(text) + '</div>';
  }

  function hasScore(r) { return r.score !== "" && r.score !== null && r.score !== undefined; }
  function renderAll() {
    renderRoster();
    renderSummary();
    var submitted = rows.filter(hasScore).length;
    $("rosterStat").textContent = "共 " + rows.length + " 条 · 已交卷 " + submitted + " 人";
  }

  function renderRoster() {
    var h = "<thead><tr><th>#</th><th>姓名</th><th>手机号</th><th>邀请码</th><th>试卷</th><th>状态</th><th>得分</th><th>等级</th><th>交卷时间</th><th>操作</th></tr></thead><tbody>";
    if (!rows.length) h += '<tr><td colspan="10" style="color:var(--ink-3);padding:22px;text-align:center">暂无名单，请在上方粘贴“姓名,手机号”后生成邀请码</td></tr>';
    rows.forEach(function (r, i) {
      var canReissue = r.status !== "已作废";
      h += "<tr>" +
        "<td>" + (i + 1) + "</td>" +
        "<td>" + esc(r.name) + "</td>" +
        "<td>" + esc(r.phone) + "</td>" +
        '<td><code style="font-family:ui-monospace,Consolas,monospace">' + esc(r.code) + '</code> <button class="btn ghost" style="padding:2px 7px;font-size:12px" data-copy="' + i + '">复制</button></td>' +
        "<td>" + esc(r.paper) + "</td>" +
        '<td>' + esc(r.status) + "</td>" +
        "<td>" + esc(r.score === "" ? "—" : r.score) + "</td>" +
        "<td>" + esc(r.level === "" ? "—" : r.level) + "</td>" +
        "<td>" + esc(r.time || "—") + "</td>" +
        '<td><button class="btn ghost" style="padding:2px 7px;font-size:12px" data-reissue="' + i + '"' + (canReissue ? "" : " disabled") + '>补发</button> <button class="btn danger" style="padding:2px 7px;font-size:12px" data-del="' + i + '">删除</button></td>' +
        "</tr>";
    });
    h += "</tbody>";
    var tb = $("rosterTable");
    tb.innerHTML = h;
    tb.onclick = function (e) {
      var t = e.target.closest("button"); if (!t) return;
      if (t.dataset.copy != null) {
        var r0 = rows[+t.dataset.copy];
        copy(r0.code, "已复制邀请码 " + r0.code);
      } else if (t.dataset.reissue != null) {
        var r = rows[+t.dataset.reissue];
        if (!confirm("为 " + r.name + " 补发新邀请码？旧码将标记为已作废。")) return;
        r.status = "已作废";
        addRow(r.name, r.phone, r.paper); save(rows); renderAll();
      } else if (t.dataset.del != null) {
        var d = rows[+t.dataset.del];
        if (!confirm("删除 " + d.name + "（" + d.code + "）？")) return;
        rows.splice(+t.dataset.del, 1); save(rows); renderAll();
      }
    };
  }

  function renderSummary() {
    var h = "<thead><tr><th>#</th><th>姓名</th><th>手机号</th><th>邀请码</th><th>试卷</th><th>得分</th><th>等级</th><th>交卷时间</th></tr></thead><tbody>";
    var sub = rows.filter(hasScore);
    if (!sub.length) h += '<tr><td colspan="8" style="color:var(--ink-3);padding:22px;text-align:center">暂无成绩，交卷回执导入后显示</td></tr>';
    sub.forEach(function (r, i) {
      h += "<tr><td>" + (i + 1) + "</td><td>" + esc(r.name) + "</td><td>" + esc(r.phone) + "</td><td>" + esc(r.code) + "</td><td>" + esc(r.paper) + "</td><td><b>" + esc(r.score) + "</b></td><td>" + esc(r.level) + "</td><td>" + esc(r.time) + "</td></tr>";
    });
    h += "</tbody>";
    $("summaryTable").innerHTML = h;
  }

  function downloadCSV(kind) {
    if (!rows.length) return alert("暂无数据可导出");
    var header, body;
    if (kind === "邀请码发放表") {
      header = ["序号", "岗位", "姓名", "手机号", "邀请码", "试卷", "状态", "得分", "等级", "交卷时间"];
      body = rows.map(function (r, i) { return [i + 1, "育婴师", r.name, r.phone, r.code, r.paper, r.status, r.score, r.level, r.time]; });
    } else {
      header = ["序号", "岗位", "姓名", "手机号", "邀请码", "试卷", "得分", "等级", "交卷时间"];
      body = rows.filter(hasScore).map(function (r, i) { return [i + 1, "育婴师", r.name, r.phone, r.code, r.paper, r.score, r.level, r.time]; });
    }
    var csv = [header].concat(body).map(function (line) {
      return line.map(function (c) {
        var s = String(c == null ? "" : c);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\r\n");
    var blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = kind + "_育婴师_" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function copy(text, okText) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okText); }, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast(okText); } catch (e) {}
      document.body.removeChild(ta);
    }
  }
  var tt = null;
  function toast(m) {
    var el = $("toastBox");
    if (!el) {
      el = document.createElement("div"); el.id = "toastBox";
      el.style.cssText = "position:fixed;left:50%;bottom:30px;transform:translateX(-50%);background:#123c38;color:#fff;padding:9px 15px;border-radius:10px;font-size:13px;z-index:99;opacity:0;transition:opacity .2s";
      document.body.appendChild(el);
    }
    el.textContent = m; el.style.opacity = "1";
    if (tt) clearTimeout(tt);
    tt = setTimeout(function () { el.style.opacity = "0"; }, 2000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initGate);
  else initGate();
})();
