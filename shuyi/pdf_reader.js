/* PDF.js 阅读器：左侧主目录控制页码，正文按需渲染原 PDF。 */
(function () {
  "use strict";
  const lib = window.pdfjsLib;
  window.PdfReader = {
    mount(root, pdfInfo, opts) {
      root.innerHTML = "";
      const wrap = document.createElement("div");
      wrap.className = "pdf-reader";
      const title = document.createElement("h1");
      title.textContent = opts.title;
      const bar = document.createElement("div");
      bar.className = "pdf-bar";
      const prev = document.createElement("button");
      const next = document.createElement("button");
      const smaller = document.createElement("button");
      const larger = document.createElement("button");
      const count = document.createElement("span");
      const open = document.createElement("a");
      prev.textContent = "‹";
      next.textContent = "›";
      smaller.textContent = "−";
      larger.textContent = "+";
      open.textContent = "原 PDF ↗";
      open.href = opts.url;
      open.target = "_blank";
      open.rel = "noopener";
      prev.setAttribute("aria-label", "上一页");
      next.setAttribute("aria-label", "下一页");
      smaller.setAttribute("aria-label", "缩小 PDF");
      larger.setAttribute("aria-label", "放大 PDF");
      const pageGroup = document.createElement("div");
      pageGroup.className = "pdf-bar-pages";
      pageGroup.append(prev, count, next);
      const zoomGroup = document.createElement("div");
      zoomGroup.className = "pdf-bar-zoom";
      zoomGroup.append(smaller, larger);
      bar.append(pageGroup, zoomGroup, open);
      const viewport = document.createElement("div");
      viewport.className = "pdf-pages";
      const message = document.createElement("div");
      message.className = "pdf-load";
      message.textContent = "正在打开原 PDF…";
      viewport.append(message);
      wrap.append(title, bar, viewport);
      root.append(wrap);

      if (location.protocol === "file:") {
        zoomGroup.remove();
        let current = 1;
        let frame = null;
        const goToPage = n => {
          n = Math.max(1, Math.min(pdfInfo.pages, Math.floor(Number(n) || 1)));
          current = n;
          const fresh = document.createElement("iframe");
          fresh.className = "pdf-file-frame";
          fresh.title = opts.title + "，第 " + n + " 页";
          fresh.src = opts.url + "#page=" + n + "&toolbar=0&navpanes=0";
          if (frame) frame.replaceWith(fresh);
          else { viewport.innerHTML = ""; viewport.append(fresh); }
          frame = fresh;
          count.textContent = n + " / " + pdfInfo.pages;
          prev.disabled = n <= 1;
          next.disabled = n >= pdfInfo.pages;
          if (opts.onPage) opts.onPage(n);
        };
        prev.onclick = () => goToPage(current - 1);
        next.onclick = () => goToPage(current + 1);
        goToPage(1);
        return { goToPage, destroy() {} };
      }

      if (!lib) {
        message.textContent = "阅读器未载入。";
        const link = open.cloneNode(true);
        message.append(document.createTextNode(" "), link);
        return { goToPage() {}, destroy() {} };
      }

      let doc = null;
      let loading = null;
      let observer = null;
      let resized = null;
      let destroyed = false;
      let pageCount = pdfInfo.pages;
      let current = 1;
      let pending = 1;
      let zoom = 1;
      let aspect = 1.414;
      let generation = 0;
      const sheets = [];
      const rendered = new Set();
      const inFlight = new Map();
      const tasks = new Map();
      const workerBase = opts.workerBase || "";
      // worker 必须与主线程同一个版本号，否则 SW 新旧缓存混用时会出现
      // "The API version does not match the Worker version" 而整份 PDF 打不开。
      const ver = (document.currentScript && document.currentScript.src.match(/\?v=([^&]+)/) || [])[1] || "";
      const suffix = ver ? "?v=" + ver : "";
      const workerSrc = workerBase + "vendor/pdfjs/pdf.worker.js" + suffix;
      lib.GlobalWorkerOptions.workerSrc = workerSrc;
      const docParams = { url: opts.url, disableAutoFetch: false, disableStream: false };

      const updatePage = n => {
        n = Math.max(1, Math.min(pageCount, n));
        current = n;
        count.textContent = n + " / " + pageCount;
        prev.disabled = n <= 1;
        next.disabled = n >= pageCount;
        if (opts.onPage) opts.onPage(n);
        for (const p of Array.from(rendered)) {
          if (Math.abs(p - n) <= 4) continue;
          const sheet = sheets[p - 1];
          const canvas = sheet && sheet.querySelector("canvas");
          if (canvas) canvas.remove();
          rendered.delete(p);
        }
      };
      updatePage(1);

      // 基础宽度按"容器可用宽度"取（手机上就是屏宽），不再设 420/620 的硬下限，
      // 否则手机端 zoom 缩到 0.65 仍然超过屏宽、页面横向溢出——这就是"缩放不对"的原因。
      const ZOOM_MIN = .6, ZOOM_MAX = 3;
      const fitWidth = () => Math.max(240, viewport.clientWidth - 24);
      const sheetWidth = () => {
        const base = Math.min(fitWidth(), 1100);
        return Math.round(base * zoom);
      };
      const sizeSheets = () => {
        const w = sheetWidth();
        sheets.forEach(s => {
          s.style.width = w + "px";
          s.style.height = Math.round(w * aspect) + "px";
        });
      };
      const renderPage = async n => {
        if (!doc || destroyed || n < 1 || n > pageCount || rendered.has(n) || inFlight.has(n)) return;
        const token = generation;
        inFlight.set(n, token);
        const sheet = sheets[n - 1];
        try {
          const page = await doc.getPage(n);
          if (destroyed || token !== generation) return;
          const natural = page.getViewport({ scale: 1 });
          const cssWidth = sheetWidth();
          const cssHeight = Math.round(cssWidth * natural.height / natural.width);
          sheet.style.height = cssHeight + "px";
          const density = Math.min(window.devicePixelRatio || 1, 2);
          const view = page.getViewport({ scale: cssWidth * density / natural.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(view.width);
          canvas.height = Math.ceil(view.height);
          canvas.style.width = cssWidth + "px";
          canvas.style.height = cssHeight + "px";
          sheet.append(canvas);
          const task = page.render({ canvasContext: canvas.getContext("2d"), viewport: view });
          tasks.set(n, task);
          await task.promise;
          if (destroyed || token !== generation) canvas.remove();
          else rendered.add(n);
        } catch (e) {
          if (!destroyed && token === generation && e && e.name !== "RenderingCancelledException")
            sheet.textContent = "本页加载失败，请用「原 PDF」打开。";
        } finally {
          tasks.delete(n);
          if (inFlight.get(n) === token) inFlight.delete(n);
        }
      };
      const pageFromScroll = () => {
        const y = viewport.scrollTop + 72;
        let found = 1;
        for (let i = 0; i < sheets.length; i++) {
          if (sheets[i].offsetTop > y) break;
          found = i + 1;
        }
        if (found !== current) updatePage(found);
      };
      const onScroll = () => pageFromScroll();
      viewport.addEventListener("scroll", onScroll, { passive: true });

      const goToPage = n => {
        n = Math.max(1, Math.min(pageCount, Math.floor(Number(n) || 1)));
        pending = n;
        updatePage(n);
        const sheet = sheets[n - 1];
        if (sheet) {
          viewport.scrollTop = sheet.offsetTop;
          renderPage(n);
          renderPage(n + 1);
        }
      };
      prev.onclick = () => goToPage(current - 1);
      next.onclick = () => goToPage(current + 1);
      const clampZoom = v => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v));
      const changeZoom = factor => {
        zoom = clampZoom(zoom * factor);
        generation++;
        tasks.forEach(t => { try { t.cancel(); } catch (_) {} });
        inFlight.clear();
        sheets.forEach(s => { const c = s.querySelector("canvas"); if (c) c.remove(); });
        rendered.clear();
        sizeSheets();
        goToPage(current);
      };
      smaller.onclick = () => changeZoom(1 / 1.25);
      larger.onclick = () => changeZoom(1.25);

      // ——— 触屏手势：双指捏合缩放、双击在"适宽"与 2 倍之间切换 ———
      let pinchStart = 0, pinchZoom = 1, pinching = false, lastTap = 0;
      const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      viewport.addEventListener("touchstart", e => {
        if (e.touches.length === 2) {
          pinching = true;
          pinchStart = dist(e.touches);
          pinchZoom = zoom;
          e.preventDefault();
        }
      }, { passive: false });
      viewport.addEventListener("touchmove", e => {
        if (!pinching || e.touches.length !== 2) return;
        const ratio = dist(e.touches) / (pinchStart || 1);
        zoom = clampZoom(pinchZoom * ratio);
        sheets.forEach(s => {
          const w = sheetWidth();
          s.style.width = w + "px";
          s.style.height = Math.round(w * aspect) + "px";
        });
        e.preventDefault();
      }, { passive: false });
      viewport.addEventListener("touchend", e => {
        if (!pinching) {
          if (e.touches.length === 0 && e.changedTouches.length === 1) {
            const now = Date.now();
            if (now - lastTap < 320) {
              zoom = clampZoom(zoom > 1.4 ? 1 : 2);
              changeZoom(1);
              lastTap = 0;
            } else {
              lastTap = now;
            }
          }
          return;
        }
        if (e.touches.length === 0) {
          pinching = false;
          changeZoom(1);      // 手势结束后按新 zoom 重新清晰渲染
        }
      });
      const onResize = () => {
        clearTimeout(resized);
        resized = setTimeout(() => {
          if (!destroyed) {
            generation++;
            tasks.forEach(t => { try { t.cancel(); } catch (_) {} });
            inFlight.clear();
            sheets.forEach(s => { const c = s.querySelector("canvas"); if (c) c.remove(); });
            rendered.clear();
            sizeSheets();
            goToPage(current);
          }
        }, 180);
      };
      window.addEventListener("resize", onResize);

      loading = lib.getDocument(docParams);
      loading.promise.then(async opened => {
        if (destroyed) return;
        doc = opened;
        pageCount = doc.numPages;
        const first = await doc.getPage(1);
        if (destroyed) return;
        const v = first.getViewport({ scale: 1 });
        aspect = v.height / v.width;
        message.remove();
        for (let n = 1; n <= pageCount; n++) {
          const sheet = document.createElement("div");
          sheet.className = "pdf-sheet";
          sheet.dataset.page = String(n);
          sheets.push(sheet);
          viewport.append(sheet);
        }
        sizeSheets();
        observer = new IntersectionObserver(entries => {
          entries.forEach(entry => {
            if (entry.isIntersecting) renderPage(Number(entry.target.dataset.page));
          });
        }, { root: viewport, rootMargin: "700px 0px" });
        sheets.forEach(s => observer.observe(s));
        goToPage(pending);
      }).catch(err => {
        if (destroyed) return;
        message.textContent = "无法在页面内载入 PDF（" + ((err && err.name) || "错误") + "）。可直接打开原文件：";
        const link = open.cloneNode(true);
        message.append(document.createTextNode(" "), link);
        if (opts.onError) opts.onError(err);
      });

      return {
        goToPage,
        destroy() {
          destroyed = true;
          if (observer) observer.disconnect();
          window.removeEventListener("resize", onResize);
          viewport.removeEventListener("scroll", onScroll);
          clearTimeout(resized);
          tasks.forEach(t => { try { t.cancel(); } catch (_) {} });
          if (loading) loading.destroy();
        }
      };
    }
  };
})();
