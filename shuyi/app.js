/* 数一 · 大观学习台 —— 纯前端，离线可用 */
(function () {
  "use strict";

  const D = window.DATA;
  if (!D) { document.body.innerHTML = "<p style='padding:2rem'>缺少 data.js，请先运行 build.py</p>"; return; }

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("shuyi." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("shuyi." + k, JSON.stringify(v)); } catch (e) {} }
  };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  const TOPICS = D.topics || [{ id: "all", title: "全部", ex: 0 }];
  const TT = {}; TOPICS.forEach(t => (TT[t.id] = t.title));

  const S = {
    topic: store.get("topic", TOPICS[0].id),
    view: store.get("view", "kp"),
    unit: store.get("unit", null),
    q: "",
    done: store.get("done", {}),
    fav: store.get("fav", {}),
    open: store.get("open", {}),
    autoOpen: store.get("autoOpen", false),
    tableFilter: { chapter: "", kind: "", kp: "", text: "" },
    tfilter: store.get("tfilter", "all")
  };

  /* ================= Markdown + 公式 ================= */
  function mdToHtml(md) {
    const bag = [];
    let s = md.replace(/\$\$([\s\S]+?)\$\$/g, (m, b) => {
      bag.push({ tex: b.trim(), d: 1 }); return "\u0000" + (bag.length - 1) + "\u0000";
    });
    s = s.replace(/\$([^$\n]+?)\$/g, (m, b) => {
      bag.push({ tex: b.trim(), d: 0 }); return "\u0000" + (bag.length - 1) + "\u0000";
    });
    const canMarked = window.marked && typeof window.marked.parse === "function";
    // marked 缺失/解析失败（老 WebView）时退回极简渲染，保证正文可读
    let html;
    if (canMarked) {
      try {
        html = window.marked.parse(s, { gfm: true, breaks: true });
      } catch (e) {
        html = mdFallback(s);
      }
    } else {
      html = mdFallback(s);
    }
    html = html.replace(/\u0000(\d+)\u0000/g, (m, i) => '<span class="mth" data-i="' + i + '"></span>');
    return { html: html, bag: bag };
  }

  const KATEX_OPTS = { displayMode: false, throwOnError: false, strict: false, output: "html" };

  function paintMath(root, bag) {
    $$(".mth", root).forEach(el => {
      const m = bag[+el.dataset.i];
      if (!m) return;
      if (m.d) el.classList.add("mth-display");
      try { window.katex.render(m.tex, el, Object.assign({}, KATEX_OPTS, { displayMode: !!m.d })); }
      catch (e) { el.textContent = m.tex; }
    });
  }

  /* 某专题的例题总数（不能直接用单元数，单元里含板块小节点） */
  function problemCount(tid) {
    let n = 0;
    for (const p of D.problems) if (p.topic === tid) n++;
    return n;
  }

  /* 给表格单元格补上列名，窄屏堆叠成卡片时用作前缀 */
  function labelTables(root) {
    /* 宽表：外面套一层横向滚动容器，避免把正文挤变形 */
    $$("table", root).forEach(t => {
      const p = t.parentNode;
      if (p && !(p.classList && p.classList.contains("tblwrap"))) {
        const w = document.createElement("div");
        w.className = "tblwrap";
        p.insertBefore(w, t);
        w.appendChild(t);
      }
    });
    $$("table", root).forEach(t => {
      const ths = $$("thead th", t).map(x => x.textContent.trim());
      if (!ths.length) return;
      $$("tbody tr", t).forEach(tr => {
        $$("td", tr).forEach((td, i) => {
          if (!td.getAttribute("data-label")) td.setAttribute("data-label", ths[i] || "");
        });
      });
    });
  }

  /* 行间公式放不下时自动缩小字号，避免出现横向滚动条 */
  /* 公式排版原则：**绝不缩小字号**。太宽就允许横向滑动，并给一个 ⇄ 提示。 */
  function markWide(el) {
    if (!el || !el.clientWidth) return;
    const wide = el.scrollWidth > el.clientWidth + 2;
    el.classList.toggle("wide", wide);
  }
  function fitMath(root) {
    $$(".mth-display, .mth", root).forEach(markWide);
    if (!window.__shuyiWideBound) {
      window.__shuyiWideBound = 1;
      let t = 0;
      window.addEventListener("resize", () => {
        clearTimeout(t);
        t = setTimeout(() => {
          $$(".mth-display, .mth", $("#doc")).forEach(markWide);
          // 宽度回到桌面时撤销抽屉锁定，防止页面滚动被冻住
          if (window.innerWidth > 860 && document.body.classList.contains("drawer")) {
            document.body.classList.remove("drawer");
            const side = $("#side");
            if (side) side.removeAttribute("data-open");
          }
        }, 160);
      });
    }
  }

  /* marked 不可用时的极简兜底渲染：至少保证正文可读 */
  function mdFallback(md) {
    const esc0 = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return md.split(/\n{2,}/).map(block => {
      const t = block.trim();
      if (!t) return "";
      let m = t.match(/^(#{1,4})\s+(.*)$/);
      if (m) return "<h" + m[1].length + ">" + esc0(m[2]) + "</h" + m[1].length + ">";
      if (/^[-*]\s+/m.test(t)) {
        return "<ul>" + t.split(/\n/).filter(x => /^[-*]\s+/.test(x.trim()))
          .map(x => "<li>" + esc0(x.replace(/^\s*[-*]\s+/, "")) + "</li>").join("") + "</ul>";
      }
      if (t.startsWith(">")) {
        return "<blockquote>" + esc0(t.replace(/^>\s?/gm, "")) + "</blockquote>";
      }
      return "<p>" + esc0(t).replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }

  /* A. B. C. D. 选项 → 网格 */
  function tidyOpts(root) {
    const kids = Array.prototype.slice.call(root.children);
    const isOpt = el => el && el.tagName === "P" && /^[A-D][.．、]/.test(el.textContent.trim());
    for (let i = 0; i < kids.length; i++) {
      if (!isOpt(kids[i])) continue;
      let j = i;
      while (j < kids.length && isOpt(kids[j])) j++;
      const run = kids.slice(i, j);
      if (run.length < 2) { i = j; continue; }
      const box = document.createElement("div");
      box.className = "opts";
      const longest = Math.max.apply(null, run.map(r => r.textContent.trim().length));
      if (longest > 26) box.classList.add("stack");
      root.insertBefore(box, run[0]);
      run.forEach(p => {
        const d = document.createElement("div");
        d.className = "opt";
        d.innerHTML = p.innerHTML.replace(/^(\s*)([A-D])([.．、])/, (m, a, b, c) => a + "<b>" + b + c + "</b>");
        box.appendChild(d);
        p.remove();
      });
      return tidyOpts(root);
    }
  }

  function render(md, root) {
    const r = mdToHtml(md);
    root.innerHTML = r.html;
    paintMath(root, r.bag);
    tidyOpts(root);
    labelTables(root);
    fitMath(root);
  }

  /* ================= 例题：题干 / 考点 / 解析 ================= */
  function splitQ(md) {
    const lines = md.split("\n");
    let hi = -1;
    for (let i = 0; i < lines.length; i++) if (/^>\s*\*\*考点细则/.test(lines[i].trim())) { hi = i; break; }
    let si = -1;
    for (let i = hi < 0 ? 0 : hi + 1; i < lines.length; i++) {
      if (/^\*\*(解|证|证明|答案)\*\*/.test(lines[i].trim())) { si = i; break; }
    }
    return {
      q: lines.slice(0, hi < 0 ? (si < 0 ? lines.length : si) : hi).join("\n"),
      hint: hi >= 0 ? lines.slice(hi, si < 0 ? lines.length : si).join("\n") : "",
      sol: si >= 0 ? lines.slice(si).join("\n") : ""
    };
  }

  function buildPart(md) {
    const box = document.createElement("div");
    box.className = "part";
    const r = mdToHtml(md);
    box.innerHTML = r.html;
    paintMath(box, r.bag);
    tidyOpts(box);
    labelTables(box);
    fitMath(box);
    return box;
  }

  function wrapAcc(box, label, kind) {
    const d = document.createElement("details");
    d.className = "acc";
    d.dataset.kind = kind;
    if (S.autoOpen && kind === "sol") d.open = true;
    const s = document.createElement("summary");
    s.textContent = label;
    const openLabel = kind === "sol" ? "收起解析" : "收起考点细则";
    d.addEventListener("toggle", () => {
      s.textContent = d.open ? openLabel : label;
      if (d.open) fitMath(d);
    });
    d.appendChild(s);
    d.appendChild(box);
    return d;
  }

  /* 题目卡：把「### 题号」小节重组为一张卡——题干常显，解析/答案各折一块 */
  function questionCards(root) {
    // 两种字段写法都认：**【题目】** 与题库式 - **题干**：
    const FMAP = { 题目: "q", 题干: "q", 解析: "sol", 答案: "ans", 考点: "tag" };
    const fieldOf = el => {
      if (el.nodeType !== 1) return null;
      const t = el.textContent.trim();
      let m = /^【(题目|解析|答案|考点)】/.exec(t);
      if (m) return FMAP[m[1]];
      if (el.tagName !== "LI" && el.tagName !== "P") return null;
      m = /^(题干|考点|解析|答案)\s*[：:]/.exec(t);
      return m ? FMAP[m[1]] : null;
    };
    // 字段装在 <ul> 里时先把列表拆开，好按字段搬动
    $$("ul", root).forEach(ul => {
      const kids = Array.prototype.slice.call(ul.children);
      if (!kids.length || !kids.some(li => fieldOf(li))) return;
      const frag = document.createDocumentFragment();
      kids.forEach(li => {
        const p = document.createElement("p");        // li → p，去掉列表圆点
        p.innerHTML = li.innerHTML;
        frag.appendChild(p);
      });
      ul.parentNode.replaceChild(frag, ul);
    });
    const isLabel = el => fieldOf(el) !== null;
    const hs = $$("h3", root).filter(h => h.parentElement === root);
    hs.forEach(h => {
      const nodes = [];
      let n = h.nextSibling;
      while (n && !(n.nodeType === 1 && /^H[1-3]$/.test(n.tagName))) {
        nodes.push(n); n = n.nextSibling;
      }
      if (!nodes.some(isLabel)) return;
      const buckets = { q: [], sol: [], ans: [], tag: [] };
      let mode = "q";
      nodes.forEach(el => {
        const f = fieldOf(el);
        if (f) { mode = f; buckets[mode].push(el); return; }   // 标签自带首行内容，一起收进桶
        buckets[mode].push(el);
      });
      const sec = document.createElement("section");
      sec.className = "qa";
      h.parentNode.insertBefore(sec, h);          // 先占住 h 的位置
      const head = document.createElement("div");
      head.className = "qa-head";
      head.appendChild(h);                        // h 移入卡头
      sec.appendChild(head);
      const body = document.createElement("div");
      body.className = "qa-body";
      buckets.q.forEach(el => body.appendChild(el));
      (function stripStem() {                  // 题干首段去掉「题干：」前缀，与例题卡一致
        const first = buckets.q.find(el => el.nodeType === 1);
        if (!first) return;
        const st = first.querySelector("strong");
        if (!st || !/^题干$/.test(st.textContent.trim())) return;
        let n = st.nextSibling;
        if (n && n.nodeType === 3) n.textContent = n.textContent.replace(/^\s*[：:]\s*/, "");
        st.remove();
      })();
      sec.appendChild(body);
      const wrapInto = (list, label, kind) => {
        if (!list.length) return;
        const box = document.createElement("div");
        box.className = "qa-part";
        list.forEach(el => box.appendChild(el));
        sec.appendChild(wrapAcc(box, label, kind));
      };
      wrapInto(buckets.sol, "展开解析", "sol");
      wrapInto(buckets.ans, "展开答案", "ans");
      if (buckets.tag.length) {
        const tag = document.createElement("div");
        tag.className = "qa-tag";
        buckets.tag.forEach(el => tag.appendChild(el));
        sec.appendChild(tag);
      }
      nodes.forEach(el => { if (el.parentNode === root) el.remove(); });   // 清掉遗留的标签段
      fitMath(sec);
    });
  }

  function metaOf(md) {
    let src = "";
    const mS = md.match(/^\*来源：(.*?)\*\s*$/m);
    if (mS) { src = mS[1]; md = md.replace(/^\*来源：.*?\*\s*$/m, ""); }
    md = md.replace(/^\*关联：.*?\*\s*$/m, "");
    return { md: md.trim(), src: src };
  }

  function gotoUnit(id) {
    const t = D.units[id];
    if (!t) return;
    if (t.topic && t.topic !== S.topic) { S.topic = t.topic; store.set("topic", S.topic); drawTopics(); }
    S.view = t.book; store.set("view", S.view); drawViews(); openUnit(id, true);
  }

  function metaBar(u, src) {
    const bar = document.createElement("div");
    bar.className = "meta";
    if (src) {
      const s = document.createElement("span");
      s.className = "src"; s.textContent = "来源：" + src; bar.appendChild(s);
    }
    (u.refs || []).forEach(id => {
      const k = D.units[id];
      if (!k) return;
      const b = document.createElement("button");
      const cross = k.topic && k.topic !== S.topic;
      b.className = "chip" + (cross ? " cross" : "");
      b.textContent = (cross ? (D.topicTitle || {})[k.topic] + " · " : "") + "§ " + k.title;
      b.title = "跳到 " + k.title;
      b.onclick = () => gotoUnit(id);
      bar.appendChild(b);
    });
    return bar;
  }

  function relatedInto(root, u) {
    let ids = (D.backlinks || {})[u.id] || [];
    if (!ids.length && u.book === "kp" && u.chapterId) {
      const seen = {};
      Object.keys(D.units).forEach(id => {
        const v = D.units[id];
        if (v.book === "kp" && v.chapterId === u.chapterId) {
          ((D.backlinks || {})[id] || []).forEach(x => { if (!seen[x]) { seen[x] = 1; } });
        }
      });
      ids = Object.keys(seen);
      ids.sort((a, b) => flatList().indexOf(a) - flatList().indexOf(b));
    }
    if (!ids.length) {
      if (u.book === "kp" && /^\d/.test(u.title)) {
        const tip = document.createElement("div");
        tip.className = "rel-empty";
        tip.textContent = "本节暂无对应例题，可在「题目总表」按知识点筛选查看相关题。";
        root.appendChild(tip);
      }
      return;
    }
    const sec = document.createElement("section");
    sec.className = "related";
    const h = document.createElement("h3");
    const isChap = u.book === "kp" && !(D.backlinks || {})[u.id];
    h.innerHTML = (isChap ? "本章例题" : "本节例题") + ' <span class="cnt">' + ids.length + "</span>";
    sec.appendChild(h);
    const list = document.createElement("div");
    list.className = "rel-list";
    ids.forEach(id => {
      const p = D.units[id];
      if (!p) return;
      const seg = p.title.split(" · ");
      const code = (seg[0] || p.title).replace("例 ", "");
      const cross = p.topic && p.topic !== S.topic;
      const b = document.createElement("button");
      b.className = "rel" + (S.done[id] ? " done" : "") + (cross ? " cross" : "");
      b.innerHTML = (cross ? '<span class="rtopic">' + esc((D.topicTitle || {})[p.topic] || "") + "</span>" : "") +
        '<span class="rc">' + esc(code) + '</span><span class="rt">' +
        esc(seg.slice(1).join(" · ") || "") + "</span>" + (S.done[id] ? '<span class="rok">✓</span>' : "");
      b.onclick = () => gotoUnit(id);
      list.appendChild(b);
    });
    sec.appendChild(list);
    root.appendChild(sec);
  }

  /* 站内跳转链接：md 里写 [文字](#/unit/<unitId>) 即可跳到任意单元 */
  function installUnitLinks(root) {
    $$("a[href^='#/unit/']", root).forEach(a => {
      a.classList.add("u-link");
      a.onclick = ev => {
        ev.preventDefault();
        const id = decodeURIComponent(a.getAttribute("href").slice(7));
        if (D.units[id]) openUnit(id, true);
      };
    });
  }

  let activePdfReader = null;
  function renderPdfUnit(u, root) {
    const pdf = u.pdf;
    const single = /数一学习台\.html$/.test(decodeURIComponent(location.pathname));
    const prefix = single ? "app/" : "";
    const url = prefix + "pdf/" + encodeURIComponent(pdf.file);
    root.classList.remove("has-rail");
    root.classList.add("pdf-document");
    if (!window.PdfReader) {
      root.innerHTML = '<p class="empty">PDF 阅读器未载入，请在新标签打开原文件。</p>';
      const link = document.createElement("a");
      link.href = url;
      link.textContent = "打开原 PDF";
      root.append(link);
      return;
    }
    activePdfReader = window.PdfReader.mount(root, pdf, {
      title: u.title,
      url: url,
      workerBase: prefix,
      onPage: page => {
        let active = 1;
        pdf.toc.forEach(item => { if (item.page <= page) active = item.page; });
        $$("#tree .pdf-section").forEach(row =>
          row.classList.toggle("on", Number(row.dataset.page) === active));
      }
    });
  }

  function renderUnit(u) {
    const root = $("#doc");
    if (u.pdf) { renderPdfUnit(u, root); return; }
    root.classList.remove("pdf-document");
    if (u.book !== "ex") {
      /* 知识点：正文 + 右侧"本节目录"栏（窄屏时目录自动回到正文上方） */
      root.innerHTML = "";
      const main = document.createElement("div");
      main.className = "doc-main";
      const rail = document.createElement("aside");
      rail.className = "doc-rail";
      root.classList.add("has-rail");
      root.append(main, rail);
      render(u.md, main);
      questionCards(main);
      installUnitLinks(main);
      relatedInto(main, u);
      miniToc(main, rail);
      return;
    }
    root.classList.remove("has-rail");
    const meta = metaOf(u.md);
    const parts = splitQ(meta.md);
    root.innerHTML = "";
    root.appendChild(metaBar(u, meta.src));
    root.appendChild(buildPart(parts.q));
    if (parts.hint) root.appendChild(wrapAcc(buildPart(parts.hint), "考点细则（先自己想）", "hint"));
    if (parts.sol) root.appendChild(wrapAcc(buildPart(parts.sol), "展开解析（解 + 答案）", "sol"));
    installUnitLinks(root);
    fitMath(root);
  }

  /* 长小节自动生成"本节目录"（正文 h3 足够多时才出）——放进右侧栏 */
  function miniToc(root, rail) {
    const hs = $$("h3", root);
    if (!rail) return;
    rail.innerHTML = "";
    if (hs.length < 5) { rail.hidden = true; return; }
    rail.hidden = false;
    const d = document.createElement("details");
    d.className = "minitoc";
    const sm = document.createElement("summary");
    sm.textContent = "本节目录（" + hs.length + " 项）";
    d.appendChild(sm);
    const ol = document.createElement("ol");
    hs.forEach((h, i) => {
      if (!h.id) h.id = "sec-" + i + "-" + Math.random().toString(36).slice(2, 6);
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = "#" + h.id;
      a.textContent = h.textContent.trim().slice(0, 28);
      a.onclick = ev => { ev.preventDefault(); h.scrollIntoView({ behavior: "smooth", block: "start" }); };
      li.appendChild(a); ol.appendChild(li);
    });
    d.appendChild(ol);
    rail.appendChild(d);
  }

  /* ================= 检索索引 ================= */
  const plain = md => md
    .replace(/\$\$[\s\S]+?\$\$/g, " ")
    .replace(/\$[^$\n]+?\$/g, " ")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/[>*_`|]/g, " ")
    .replace(/\s+/g, " ");

  const IDX = Object.keys(D.units).map(id => {
    const u = D.units[id];
    return { id: id, title: u.title, text: plain(u.md), topic: u.topic };
  });

  function search(q) {
    const key = q.trim().toLowerCase();
    if (!key) return [];
    const hits = [];
    IDX.forEach(it => {
      const hay = (it.title + " " + it.text).toLowerCase();
      let pos = hay.indexOf(key), n = 0;
      while (pos >= 0 && n < 3) { n++; pos = hay.indexOf(key, pos + key.length); }
      if (!n) return;
      const src = it.title + " " + it.text;
      const p0 = Math.max(0, src.toLowerCase().indexOf(key) - 34);
      hits.push({ id: it.id, title: it.title, seg: src.slice(p0, p0 + 110), n: n, topic: it.topic });
    });
    const rank = hit => (subjectOf(hit.topic) === subjectOf(S.topic) ? 4 : 0)
      + (isDspCourse(hit.topic) ? 2 : 0) + hit.n;
    hits.sort((a, b) => rank(b) - rank(a));
    return hits.slice(0, 40);
  }

  function markSeg(s, q) {
    const key = q.trim();
    if (!key) return esc(s);
    const re = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    return esc(s).replace(re, m => "<mark>" + m + "</mark>");
  }

  /* ================= 侧栏 ================= */
  const keyOf = () => S.topic + ":" + S.view;
  const navList = () => D.nav[keyOf()] || [];
  const flatList = () => D.flat[keyOf()] || [];
  const topicProblems = () => D.problems.filter(p => p.topic === S.topic);
  const isOpen = id => !!S.open[id];
  const setOpen = (id, v) => { if (v) S.open[id] = 1; else delete S.open[id]; store.set("open", S.open); };

  function expandPath(unitId) {
    const u = D.units[unitId];
    if (!u) return;
    let p = u.parentId;
    while (p) {
      S.open[p] = 1;
      const nu = D.units[p];
      p = nu ? nu.parentId : null;
    }
    store.set("open", S.open);
  }

  const topicOf = id => TOPICS.find(t => t.id === id);
  const subjectOf = id => (topicOf(id) || {}).subject || "其他";
  const isDspCourse = id => id === "dsp_pdf";
  const is819 = id => subjectOf(id) === "819";
  const hasInlineExample = u => u && isDspCourse(u.topic) && /^\d+\.\d+\s/.test(u.title);
  const subjectVisits = store.get("subjectVisits", {}) || {};

  function syncViewButtons() {
    const inlineExample = isDspCourse(S.topic);
    const views = $(".views");
    if (views) views.hidden = is819(S.topic);
    $$(".views button").forEach(b => {
      const view = b.dataset.view;
      b.classList.toggle("on", view === S.view);
      if (view === "ex") {
        b.textContent = inlineExample ? "本节例题" : "例题";
        b.hidden = inlineExample && !hasInlineExample(D.units[S.unit]);
      }
      if (view === "table") b.hidden = inlineExample;
    });
  }

  function showInlineExample() {
    const heading = $$("#doc h3").find(h => h.textContent.trim().startsWith("例题"));
    if (!heading) return;
    closeDrawer();
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }

  function pickTopic(id) {
    const t = topicOf(id);
    if (!t) return;
    if (S.unit) saveScroll(S.unit);
    S.topic = t.id;
    S.unit = null;
    if (is819(id) || (S.view === "ex" && !t.ex)) S.view = "kp";
    store.set("topic", S.topic);
    store.set("view", S.view);
    drawTopics();
    drawViews();
    drawTopTitle();
    if (S.unit && D.units[S.unit]) {
      store.set("unit", S.unit);
      const want = hashOf(S.unit);
      if (location.hash !== want) {
        try { history.pushState({ shuyiUnit: S.unit }, "", want); }
        catch (e) { location.hash = want; }
      }
    }
  }

  function drawTopics() {
    const chapter = $("#topicSel"), subject = $("#subjectSel");
    if (!chapter || !subject) return;
    const active = topicOf(S.topic) || TOPICS[0];
    const key = subjectOf(active.id);
    const available = Array.from(new Set(TOPICS.map(t => subjectOf(t.id))));
    const order = Array.from(new Set([...(D.subjects || []), ...available]))
      .filter(name => available.includes(name));
    const option = (value, label, selected) =>
      '<option value="' + esc(value) + '"' + (selected ? " selected" : "") + '>' + esc(label) + '</option>';
    subject.innerHTML = order.map(name => option(name, name, name === key)).join("");
    const items = TOPICS.filter(t => subjectOf(t.id) === key);
    chapter.innerHTML = items.map(t => option(t.id, t.title, t.id === active.id)).join("");
    chapter.title = active.title;
    subjectVisits[key] = active.id;
    store.set("subjectVisits", subjectVisits);
    chapter.onchange = () => pickTopic(chapter.value);
    subject.onchange = () => {
      const inSubject = TOPICS.filter(t => subjectOf(t.id) === subject.value);
      const saved = inSubject.find(t => t.id === subjectVisits[subject.value]);
      if (inSubject.length) pickTopic((saved || inSubject[0]).id);
    };
  }

  function readerOrder(id) {
    return (D.dspReading || []).includes(id)
      ? D.dspReading
      : flatList().filter(x => !/preface$/.test(x));
  }

  function drawTree(scrollToCur) {
    const nav = $("#tree");
    if (S.topic === "dsp_pdf" || S.topic === "sigsys") {
      nav.innerHTML = "";
      const filter = $("#treefilter");
      if (filter) filter.style.display = "none";
      const progress = $("#progress");
      if (progress) progress.style.display = "none";
      flatList().forEach(uid => {
        const u = D.units[uid];
        if (!u || !u.pdf) return;
        const row = document.createElement("button");
        row.type = "button";
        row.className = "pdf-chapter" + (S.unit === uid ? " on" : "");
        row.textContent = u.title;
        row.onclick = () => { openUnit(uid, true); closeDrawer(); };
        nav.append(row);
        if (S.unit !== uid) return;
        u.pdf.toc.forEach(item => {
          const section = document.createElement("button");
          section.type = "button";
          section.className = "pdf-section";
          section.dataset.page = item.page;
          const label = document.createElement("span");
          label.textContent = item.title;
          const num = document.createElement("small");
          num.textContent = String(item.page);
          section.append(label, num);
          section.onclick = () => {
            if (activePdfReader) activePdfReader.goToPage(item.page);
            closeDrawer();
          };
          nav.append(section);
        });
      });
      return;
    }
    let list = navList();
    // 知识点视图：按「全部 / 知识点 / 方法与技巧」过滤（单元带 tag=method 的算方法）
    const bar = $("#treefilter");
    if (bar) {
      const kpView = S.view === "kp" && !is819(S.topic);
      bar.style.display = kpView ? "" : "none";
      $$("button", bar).forEach(b => b.classList.toggle("on", b.dataset.f === S.tfilter));
      if (kpView && S.tfilter !== "all") {
        list = list.filter(n => {
          if (!n.unit) return true;
          const u = D.units[n.unit] || {};
          const isM = u.tag === "method";
          return S.tfilter === "method" ? isM : !isM;
        });
      }
    }
    nav.innerHTML = "";
    let chap = null, sec = null;
    list.forEach(n => {
      if (n.depth === 1 && (n.group || hasKids(list, n.id))) { chap = n; sec = null; }
      if (n.depth === 2) { sec = n; }
      const visible = n.depth === 1 ? true
        : n.depth === 2 ? (!chap || isOpen(chap.id))
        : (!chap || (isOpen(chap.id) && sec && isOpen(sec.id)));
      if (!visible) return;

      /* 可折叠行：真正的章节点（group）或任何有子项的节点——
         概统/线代按章拆开后，板块要点是「一级 + 有子项」，也必须能展开 */
      if (n.group || hasKids(list, n.id)) {
        const open = isOpen(n.id);
        const row = document.createElement("div");
        row.className = "row grp depth-" + n.depth;
        let extra = "";
        if (n.depth === 1 && S.view === "ex") {
          const kids = list.filter(x => x.parent === n.id && x.unit);
          const ids = kids.map(x => x.unit);
          const ps = D.problems.filter(p => ids.indexOf(p.chapter) >= 0 || p.chapter === n.title);
          let mine = D.problems.filter(p => p.topic === S.topic && p.chapter === n.title);
          if (!mine.length) mine = D.problems.filter(p => p.topic === S.topic && p.section === n.title);
          if (mine.length) {
            const dn = mine.filter(p => S.done[p.id]).length;
            extra = '<span class="cnt">' + dn + "/" + mine.length + "</span>";
          }
        }
        const meth = n.unit && D.units[n.unit] && D.units[n.unit].tag === "method";
        row.innerHTML = '<span class="caret">' + (open ? "▾" : "▸") + "</span><span class=\"lbl\">" + esc(n.title) + "</span>" +
          (meth ? '<span class="tag method">法</span>' : "") + extra +
          (n.unit && S.done[n.unit] ? '<span class="done">✓</span>' : "");
        row.onclick = () => {
          const willOpen = !open;
          // 手风琴只对"真正的章节点"生效；拍平后的一级板块彼此独立展开
          if (willOpen && n.depth === 1 && n.group) {
            list.filter(x => x.depth === 1 && x.group && x.id !== n.id)
              .forEach(x => { delete S.open[x.id]; });
          }
          setOpen(n.id, willOpen);
          // 板块要点本身有正文：展开时顺手把它的正文打开（openUnit 会重画树）
          if (willOpen && n.unit && !n.group) { openUnit(n.unit, true); return; }
          drawTree();
        };
        nav.appendChild(row);
        return;
      }
      if (!n.unit) return;
      const row = document.createElement("div");
      row.className = "row depth-" + n.depth + (S.unit === n.unit ? " on" : "");
      const meth2 = D.units[n.unit] && D.units[n.unit].tag === "method";
      row.innerHTML = '<span class="caret"></span><span class="lbl">' + esc(n.title) + "</span>" +
        (meth2 ? '<span class="tag method">法</span>' : "") +
        (S.done[n.unit] ? '<span class="done">✓</span>' : "");
      row.title = n.title;
      row.onclick = () => openUnit(n.unit, true);
      nav.appendChild(row);
    });

    if (scrollToCur) {
      const cur = nav.querySelector(".row.on");
      if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: "center" }); } catch (e) {} }
    }

    const p = $("#progress");
    if (S.view === "ex" && S.topic !== "all") {
      const ps = topicProblems(), tot = ps.length, dn = ps.filter(x => S.done[x.id]).length;
      p.style.display = "";
      $("#pbar").textContent = dn + " / " + tot;
      $("#bar").firstElementChild.style.width = (tot ? dn / tot * 100 : 0) + "%";
    } else {
      p.style.display = "none";
    }
  }

  function hasKids(list, id) { return list.some(x => x.parent === id); }

  /* ================= 导航 · 记忆 · 手机框架 ================= */

  /* 当前滚动容器：宽屏滚 #main，窄屏滚页面 */
  const isPhone = () => window.matchMedia && window.matchMedia("(max-width: 860px)").matches;
  function getScroll() {
    return isPhone() ? (window.scrollY || document.documentElement.scrollTop || 0) : ($("#main").scrollTop || 0);
  }
  function setScroll(y) {
    if (isPhone()) window.scrollTo(0, y || 0);
    else $("#main").scrollTop = y || 0;
  }

  /* 每个单元的阅读位置（sessionStorage，关掉浏览器即清） */
  const scrollMem = (() => {
    try { return JSON.parse(sessionStorage.getItem("shuyi.scroll") || "{}"); } catch (e) { return {}; }
  })();
  function saveScroll(id) {
    if (!id) return;
    scrollMem[id] = getScroll();
    try { sessionStorage.setItem("shuyi.scroll", JSON.stringify(scrollMem)); } catch (e) {}
  }

  /* 最近浏览 */
  function pushRecent(id) {
    const list = store.get("recent", []).filter(x => x.id !== id);
    list.unshift({ id: id, t: Date.now() });
    store.set("recent", list.slice(0, 20));
  }
  function drawResume() {
    const box = $("#resume");
    if (!box) return;
    const last = (store.get("recent", [])[0] || {}).id;
    const u = last && D.units[last];
    if (!u || last === S.unit) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = "继续上次阅读<b>" + esc(u.title) + " · " + esc(TT[u.topic] || "") + "</b>";
    box.onclick = () => { goUnit(last); closeDrawer(); };
  }

  /* ---- 路由：#/u/<单元 id> ---- */
  let routing = false;
  function hashOf(id) { return "#/u/" + encodeURIComponent(id); }
  function parseHash() {
    const m = /^#\/u\/(.+)$/.exec(location.hash || "");
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return null; }
  }
  function goUnit(id) { openUnit(id, true); }

  function onRoute() {
    if (routing) return;
    const id = parseHash() || ((history.state && history.state.shuyiUnit) || null) || S.home || null;
    if (!id) return;
    const u = D.units[id];
    if (!u) return;
    if (id === S.unit && S.view === u.book && S.topic === u.topic) return;
    routing = true;
    openUnit(id, false, true, true);
    routing = false;
  }

  /* ---- 抽屉 ---- */
  function openDrawer() {
    if (!isPhone()) return;
    document.body.classList.add("drawer");
    $("#scrim").hidden = false;
    try { history.pushState({ shuyiDrawer: 1 }, "", location.href); } catch (e) {}
  }
  function closeDrawer() {
    document.body.classList.remove("drawer");
    $("#scrim").hidden = true;
  }

  /* ---- 底部工具条 ---- */
  function drawBottom(id) {
    const bar = $("#bottombar");
    if (!bar) return;
    const list = readerOrder(id);
    const i = list.indexOf(id);
    const prev = i > 0 ? list[i - 1] : null;
    const next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
    const pb = bar.querySelector('[data-nav="prev"]'), nb = bar.querySelector('[data-nav="next"]');
    pb.disabled = !prev; nb.disabled = !next;
    const section = is819(S.topic);
    pb.textContent = section ? "‹ 上一节" : "‹ 上一题";
    nb.textContent = section ? "下一节 ›" : "下一题 ›";
    pb.title = prev ? D.units[prev].title : "";
    nb.title = next ? D.units[next].title : "";
    pb.onclick = () => prev && goUnit(prev);
    nb.onclick = () => next && goUnit(next);
    const pos = $("#bbPos");
    bar.style.display = S.view === "table" ? "none" : "";
    pos.textContent = i >= 0 && list.length ? (i + 1) + " / " + list.length : "—";
  }

  /* ---- 顶栏标题 ---- */
  function drawTopTitle() {
    const t = $("#topTopic");
    if (!t) return;
    const v = S.view === "kp" ? "知识点" : S.view === "ex" ? "例题" : "总表";
    t.textContent = is819(S.topic) ? ("819 · " + (TT[S.topic] || "")) : ((TT[S.topic] || "数一 · 大观") + " · " + v);
    t.setAttribute("title", t.textContent);   // 窄屏被省略时可悬停/长按查看全称
    const sub = $("#brandSub");
    if (sub) sub.textContent = subjectOf(S.topic);
  }

  /* ---- 阅读字号：正文 / 普通公式 / 表格文字 / 表格内公式，各自独立 ---- */
  const FONT_DEFAULTS = { body: 1.12, math: 1.12, table: 1, tableMath: 1.12 };
  const FONT_KEYS = ["body", "math", "table", "tableMath"];
  const FONT_MIN = { body: .9, math: .85, table: .85, tableMath: .85 };
  const FONT_MAX = { body: 1.4, math: 1.4, table: 1.25, tableMath: 1.3 };

  function loadFonts() {
    const out = Object.assign({}, FONT_DEFAULTS);
    const saved = store.get("fonts", null);
    if (saved && typeof saved === "object") {
      FONT_KEYS.forEach(k => {
        const v = Number(saved[k]);
        if (isFinite(v)) out[k] = Math.min(FONT_MAX[k], Math.max(FONT_MIN[k], v));
      });
      return out;
    }
    /* 旧偏好只有 shuyi.fs = 1/2/3：迁移到正文字号，公式同步旧观感 */
    const old = String(store.get("fs", "2"));
    const body = old === "1" ? 1 : old === "3" ? 1.25 : 1.12;
    out.body = body; out.math = body;
    return out;
  }
  let FONTS = loadFonts();

  function applyFonts(persist) {
    const root = document.documentElement;
    root.style.setProperty("--fs-body", FONTS.body);
    root.style.setProperty("--fs-math", FONTS.math);
    root.style.setProperty("--fs-table", FONTS.table);
    root.style.setProperty("--fs-table-math", FONTS.tableMath);
    $$("#fsheet input[data-font]").forEach(inp => {
      const k = inp.dataset.font;
      if (k && FONTS[k]) inp.value = String(Math.round(FONTS[k] * 100));
    });
    $$("#fsheet output[data-out]").forEach(o => {
      const k = o.dataset.out;
      if (k && FONTS[k]) o.textContent = Math.round(FONTS[k] * 100) + "%";
    });
    if (persist !== false) store.set("fonts", FONTS);
    setTimeout(() => { if (S.unit) fitMath($("#doc")); }, 60);
  }

  function openFontSheet() {
    const sheet = $("#fsheet");
    if (!sheet) return;
    sheet.hidden = false;
    applyFonts(false);
    const first = $("#fsheet input[data-font]");
    if (first) setTimeout(() => { try { first.focus(); } catch (e) {} }, 30);
  }
  function closeFontSheet() {
    const sheet = $("#fsheet");
    if (sheet) sheet.hidden = true;
  }

  /* ================= 主区 ================= */
  function openUnit(id, push, fromRoute, noHash) {
    const u = D.units[id];
    if (!u) return;
    const prevId = S.unit;
    if (prevId && prevId !== id) saveScroll(prevId);
    if (S.topic !== u.topic) {
      S.topic = u.topic;
      store.set("topic", S.topic);
      drawTopics();
    }
    if (S.view !== u.book) {
      S.view = u.book;
      store.set("view", S.view);
    }
    S.unit = id;
    syncViewButtons();
    if (push) store.set("unit", id);
    expandPath(id);
    drawTree(true);
    drawTopTitle();

    const crumbArr = [TT[u.topic] || "全部"].concat(u.crumbs);
    const crumbTitle = crumbArr.join(" › ");
    $("#crumb").innerHTML =
      '<span class="crumb-trail" title="' + esc(crumbTitle) + '">' +
      crumbArr.map((c, i) => (i === crumbArr.length - 1 ? "<b>" + esc(c) + "</b>" : esc(c))).join(" › ") +
      '</span>' +
      '<button class="btn' + (S.fav[id] ? " on" : "") + '" id="favBtn">' + (S.fav[id] ? "★" : "☆") + "</button>" +
      '<button class="btn' + (S.done[id] ? " on" : "") + '" id="doneBtn">' + (S.done[id] ? "✓ 已掌握" : "○ 标记掌握") + "</button>" +
      (u.book === "ex" && /\*\*解\*\*/.test(u.md) ? '<button class="btn" id="accBtn">展开全部</button>' : "") +
      (hasInlineExample(u) ? '<button class="btn dsp-example-btn" id="dspExample">本节例题</button>' : "") +
      '<button class="btn" id="fsBtnDesk" title="阅读字号">Aa</button>';
    const exampleBtn = $("#dspExample");
    if (exampleBtn) exampleBtn.onclick = showInlineExample;

    $("#favBtn").onclick = () => {
      if (S.fav[id]) delete S.fav[id]; else S.fav[id] = 1;
      store.set("fav", S.fav); openUnit(id, false);
    };
    $("#doneBtn").onclick = () => {
      if (S.done[id]) delete S.done[id]; else S.done[id] = 1;
      store.set("done", S.done); openUnit(id, false);
    };

    renderUnit(u);
    const keep = scrollMem[id];
    setScroll(fromRoute || push || noHash ? (keep || 0) : 0);
    if (!noHash && (fromRoute || push)) {
      const want = hashOf(id);
      if (location.hash !== want) { try { history.pushState({ shuyiUnit: id }, "", want); } catch (e) { location.hash = want; } }
    }
    pushRecent(id);
    drawResume();
    drawBottom(id);
    drawPager(id);

    const fbd = $("#fsBtnDesk");
    if (fbd) fbd.onclick = openFontSheet;
    const ab = $("#accBtn");
    if (ab) ab.onclick = () => {
      const ds = $$("#doc details.acc");
      const anyClosed = ds.some(d => !d.open);
      ds.forEach(d => (d.open = anyClosed));
      ab.textContent = anyClosed ? "收起全部" : "展开全部";
    };
  }

  function drawPager(id) {
    const flat = (D.dspReading || []).includes(id) ? readerOrder(id) : flatList();
    const i = flat.indexOf(id), p = $("#pager");
    const prev = i > 0 ? D.units[flat[i - 1]] : null;
    const next = i >= 0 && i < flat.length - 1 ? D.units[flat[i + 1]] : null;
    p.innerHTML =
      (prev ? '<button class="btn" data-go="' + flat[i - 1] + '">← ' + esc(prev.title) + "</button>" : "<span></span>") +
      (next ? '<button class="btn" data-go="' + flat[i + 1] + '">' + esc(next.title) + " →</button>" : "<span></span>");
    $$("[data-go]", p).forEach(b => (b.onclick = () => openUnit(b.dataset.go, true)));
  }

  /* ================= 题目总表 ================= */
  function drawTable() {
    const pool = topicProblems();
    const chapters = Array.from(new Set(pool.map(p => p.chapter)));
    $("#doc").classList.remove("has-rail");
    $("#crumb").innerHTML = "<b>题目总表 · " + esc(TT[S.topic] || "") + "</b><span class='spacer'></span><span>" +
      pool.length + " 题 · 已掌握 " + pool.filter(p => S.done[p.id]).length + "</span>";
    $("#doc").innerHTML =
      '<h1>题目总表</h1><div class="filters">' +
      '<select id="fCh"><option value="">全部板块</option>' +
      chapters.map(c => '<option' + (S.tableFilter.chapter === c ? " selected" : "") + ">" + esc(c) + "</option>").join("") + "</select>" +
      '<select id="fKind"><option value="">全部类型</option><option' + (S.tableFilter.kind === "原题" ? " selected" : "") + '>原题</option><option' + (S.tableFilter.kind === "自编" ? " selected" : "") + '>自编</option></select>' +
      '<select id="fKp"><option value="">全部知识点</option>' +
      ((D.kpSections || {})[S.topic] || []).map(x => '<option value="' + x.no + '"' + (S.tableFilter.kp === x.no ? " selected" : "") + ">" + esc(x.title) + "</option>").join("") +
      '</select>' +
      '<input id="fText" placeholder="筛选题号 / 关键词" value="' + esc(S.tableFilter.text) + '"></div><div id="tbl"></div>';

    const rows = pool.filter(p =>
      (!S.tableFilter.chapter || p.chapter === S.tableFilter.chapter) &&
      (!S.tableFilter.kind || p.kind === S.tableFilter.kind) &&
      (!S.tableFilter.kp || (p.refsNo || []).indexOf(S.tableFilter.kp) >= 0) &&
      (!S.tableFilter.text || (p.no + " " + p.title + " " + p.section).toLowerCase().indexOf(S.tableFilter.text.toLowerCase()) >= 0));

    $("#tbl").innerHTML = '<table class="qtable"><thead><tr><th>编号</th><th>板块</th><th>知识点</th><th>类型</th><th>考点</th><th class="st">掌握</th></tr></thead><tbody>' +
      rows.map(p =>
        '<tr data-id="' + p.id + '"><td><b>' + esc(p.no) + "</b></td><td>" + esc(p.section) + "</td><td class=\"kp\">" + esc(((p.refsLabel || p.refsNo) || []).join(", ")) + "</td><td>" +
        '<span class="tag ' + (p.kind === "自编" ? "selfmade" : "") + '">' + esc(p.kind) + "</span></td><td>" +
        esc((p.short || p.title).replace(/^例\s*/, "")) + '</td><td class="st"><input type="checkbox" data-chk="' + p.id + '"' + (S.done[p.id] ? " checked" : "") + "></td></tr>"
      ).join("") + "</tbody></table>";

    $("#fCh").onchange = e => { S.tableFilter.chapter = e.target.value; drawTable(); };
    $("#fKind").onchange = e => { S.tableFilter.kind = e.target.value; drawTable(); };
    $("#fKp").onchange = e => { S.tableFilter.kp = e.target.value; drawTable(); };
    $("#fText").oninput = e => { S.tableFilter.text = e.target.value; const v = e.target.value; drawTable(); $("#fText").value = v; $("#fText").focus(); };
    $$("tr[data-id]", $("#tbl")).forEach(tr => {
      tr.onclick = ev => {
        if (ev.target.tagName === "INPUT") return;
        S.view = "ex"; store.set("view", "ex"); drawViews(); openUnit(tr.dataset.id, true);
      };
    });
    $$("input[data-chk]", $("#tbl")).forEach(cb => {
      cb.onclick = ev => {
        const id = cb.dataset.chk;
        if (cb.checked) S.done[id] = 1; else delete S.done[id];
        store.set("done", S.done); ev.stopPropagation(); drawTree();
      };
    });
    $("#pager").innerHTML = "";
  }

  /* ================= 搜索 ================= */
  function drawResults() {
    const box = $("#results");
    if (!S.q.trim()) { box.hidden = true; $("#tree").hidden = false; return; }
    const hits = search(S.q);
    box.hidden = false; $("#tree").hidden = true;
    box.innerHTML = hits.length
      ? hits.map(h => '<div class="hit" data-id="' + h.id + '"><div class="t">' + esc(h.title) +
          ' <span class="meta">· ' + esc(subjectOf(h.topic)) + " / " + esc(TT[h.topic] || "") + " · " + h.n + " 处</span></div><div class=\"s\">" +
          markSeg(h.seg, S.q) + "</div></div>").join("")
      : '<div class="empty">没有匹配的内容</div>';
    $$(".hit", box).forEach(el => (el.onclick = () => {
      const u = D.units[el.dataset.id];
      if (u.topic && u.topic !== S.topic) { S.topic = u.topic; store.set("topic", S.topic); drawTopics(); }
      S.view = u.book; store.set("view", u.book); drawViews(); openUnit(el.dataset.id, true);
    }));
  }

  /* ================= 视图 ================= */
  function bindTreeFilter() {
    const bar = $("#treefilter");
    if (!bar) return;
    $$("button", bar).forEach(b => {
      b.onclick = () => { S.tfilter = b.dataset.f; store.set("tfilter", S.tfilter); drawTree(); };
    });
  }

  function drawViews() {
    syncViewButtons();
    $("#results").hidden = true;
    $("#tree").hidden = false;
    if (S.view === "table") { drawTable(); drawTree(); return; }
    drawTree();
    if (S.unit && D.units[S.unit] && D.units[S.unit].book === S.view && (D.units[S.unit].topic === S.topic)) {
      openUnit(S.unit, false);
    } else {
      const noPre = flatList().filter(id => !/preface$/.test(id) && D.units[id]);
      const first = noPre.filter(id => /^\d/.test(D.units[id].title))[0] || noPre[0] || flatList()[0];
      if (first) openUnit(first, false);
      else { $("#doc").innerHTML = '<div class="empty">暂无内容</div>'; }
    }
  }

  /* ================= 启动 ================= */
  function boot() {
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : false;
    document.documentElement.dataset.theme = store.get("theme", mq ? "dark" : "light");
    $("#theme").onclick = () => {
      const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = t; store.set("theme", t);
    };
    const aa = $("#autoAcc");
    if (aa) {
      const sync = () => { aa.textContent = "解析" + (S.autoOpen ? "常开" : "折叠"); aa.classList.toggle("on", S.autoOpen); };
      sync();
      aa.onclick = () => { S.autoOpen = !S.autoOpen; store.set("autoOpen", S.autoOpen); sync(); if (S.unit) openUnit(S.unit, false); };
    }
    $$(".views button").forEach(b => (b.onclick = () => {
      if (b.dataset.view === "ex" && isDspCourse(S.topic)) { showInlineExample(); return; }
      S.view = b.dataset.view; store.set("view", S.view); S.q = ""; $("#q").value = ""; drawViews();
    }));
    const q = $("#q");
    q.oninput = () => { S.q = q.value; $("#clearq").style.display = q.value ? "block" : "none"; drawResults(); };
    q.onkeydown = e => { if (e.key === "Escape") { q.value = ""; S.q = ""; $("#clearq").style.display = "none"; drawResults(); q.blur(); } };
    $("#clearq").onclick = () => { q.value = ""; S.q = ""; $("#clearq").style.display = "none"; drawResults(); };
    document.addEventListener("keydown", e => {
      if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); }
    });
    let rz = null;
    window.addEventListener("resize", () => {
      clearTimeout(rz);
      rz = setTimeout(() => { if (S.unit) fitMath($("#doc")); }, 160);
    });

    /* ---- 手机框架：抽屉 / 底栏 / 字号 / 回顶 ---- */
    applyFonts(true);

    const mb = $("#menuBtn"), cb = $("#closeSide"), sc = $("#scrim"), tt = $("#topTitle");
    if (mb) mb.onclick = openDrawer;
    if (tt) tt.onclick = openDrawer;
    if (cb) cb.onclick = closeDrawer;
    if (sc) sc.onclick = closeDrawer;

    const sheet = $("#fsheet");
    const fsb = $("#fsBtn"), more = $("#moreBtn"), fsc = $("#fsClose");
    const fscx = $("#fsCloseX"), fsr = $("#fsReset");
    if (fsb) fsb.onclick = openFontSheet;
    if (more) more.onclick = openFontSheet;
    if (fsc) fsc.onclick = closeFontSheet;
    if (fscx) fscx.onclick = closeFontSheet;
    if (sheet) sheet.onclick = ev => { if (ev.target === sheet) closeFontSheet(); };
    if (fsr) fsr.onclick = () => { FONTS = Object.assign({}, FONT_DEFAULTS); applyFonts(true); };
    $$("#fsheet input[data-font]").forEach(inp => {
      inp.addEventListener("input", () => {
        const k = inp.dataset.font;
        if (!k || !(k in FONTS)) return;
        const v = Number(inp.value) / 100;
        FONTS[k] = Math.min(FONT_MAX[k], Math.max(FONT_MIN[k], v));
        applyFonts(true);
      });
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && sheet && !sheet.hidden) closeFontSheet();
    });

    /* 字号面板里补一个深浅色开关 */
    const card = $(".sheet-card");
    if (card) {
      const row = document.createElement("div");
      row.className = "fs-row";
      row.style.marginTop = "8px";
      const tb = document.createElement("button");
      const syncTheme = () => (tb.textContent = document.documentElement.dataset.theme === "dark" ? "☾ 深色：开" : "☀ 深色：关");
      syncTheme();
      tb.onclick = () => {
        const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = t; store.set("theme", t); syncTheme();
      };
      row.appendChild(tb);
      const actions = card.querySelector(".sheet-actions");
      if (actions) card.insertBefore(row, actions); else card.appendChild(row);
    }

    /* 回顶 */
    const top = $("#toTop");
    if (top) top.onclick = () => setScroll(0);
    let st = 0;
    const onScroll = () => {
      clearTimeout(st);
      st = setTimeout(() => {
        const y = getScroll();
        if (top) top.hidden = y < 320;
        if (S.unit) saveScroll(S.unit);
      }, 120);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const mEl = $("#main");
    if (mEl) mEl.addEventListener("scroll", onScroll, { passive: true });

    /* ---- 路由：浏览器返回键 ---- */
    window.addEventListener("hashchange", onRoute);
    window.addEventListener("popstate", () => {
      if (document.body.classList.contains("drawer")) { closeDrawer(); return; }
      onRoute();
    });

    drawTopics();
    bindTreeFilter();
    drawViews();
    drawResume();

    /* 冷启动：有 hash 就按 hash 打开，否则用上次位置 */
    const bootId = parseHash();
    if (bootId && D.units[bootId]) openUnit(bootId, true, true);
    else if (S.unit && D.units[S.unit]) openUnit(S.unit, false, false);
    S.home = S.unit || (flatList()[0] || null);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
