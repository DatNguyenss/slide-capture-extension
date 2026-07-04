(() => {
  if (window.__drivePdfCaptureApp) {
    window.__drivePdfCaptureApp.show();
    return;
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const encoder = new TextEncoder();
  const app = createPanel();
  let running = false;

  window.__drivePdfCaptureApp = app;
  app.onStart(startCapture);
  app.show();

  async function startCapture() {
    if (running) {
      sendStatus("Extension dang chay roi.", 0);
      return;
    }

    running = true;
    app.setBusy(true);
    app.clearRunLog();

    try {
      sendStatus("Dang tim vung PDF...", 5);

      const scroller = findBestScroller();
      const originalTop = getScrollTop(scroller);
      const captured = [];
      const seen = new Set();

      await scrollToPosition(scroller, 0);
      await sleep(700);

      const maxRounds = 4;
      for (let round = 0; round < maxRounds; round += 1) {
        let addedThisRound = 0;
        let top = 0;

        while (top <= getMaxScrollTop(scroller) + 20) {
          await scrollToPosition(scroller, top);
          await sleep(350);

          const added = captureAvailablePages(scroller, captured, seen);
          addedThisRound += added;

          const maxTop = getMaxScrollTop(scroller);
          const percent = maxTop > 0 ? Math.floor((top / maxTop) * 70) : 70;
          sendStatus(`Da thay ${captured.length} trang...`, 10 + percent);

          top += Math.max(420, getClientHeight(scroller) * 0.82);
        }

        await scrollToPosition(scroller, getMaxScrollTop(scroller));
        await sleep(600);
        addedThisRound += captureAvailablePages(scroller, captured, seen);

        if (addedThisRound === 0 && captured.length > 0) {
          break;
        }
      }

      await scrollToPosition(scroller, originalTop);

      captured.sort((a, b) => a.top - b.top || a.index - b.index);
      const pages = removeNearDuplicatePages(captured);

      if (pages.length === 0) {
        throw new Error("Khong tim thay anh PDF dang blob tren trang nay.");
      }

      sendStatus(`Dang tao PDF tu ${pages.length} trang...`, 88);

      const pdfBlob = createPdfBlob(pages);
      const filename = getPdfFilename();
      downloadBlob(pdfBlob, filename);

      sendStatus(`Da tai xuong ${filename}`, 100, { done: true, filename });
    } catch (error) {
      console.error("[Drive PDF Capture]", error);
      sendStatus(error.message || "Co loi khi chup PDF.", 0, { error: true });
    } finally {
      running = false;
      app.setBusy(false);
    }
  }

  function captureAvailablePages(scroller, captured, seen) {
    const images = Array.from(document.images).filter(isDrivePdfImage);
    let added = 0;

    for (const img of images) {
      const rect = img.getBoundingClientRect();
      const top = getElementTop(scroller, rect);
      const key = `${img.currentSrc || img.src}|${img.naturalWidth}x${img.naturalHeight}|${Math.round(top / 10)}`;

      if (seen.has(key)) {
        continue;
      }

      const page = imageToJpegPage(img, top, captured.length);
      if (!page) {
        continue;
      }

      seen.add(key);
      captured.push(page);
      added += 1;
    }

    return added;
  }

  function isDrivePdfImage(img) {
    if (!img.src?.startsWith("blob:https://drive.google.com/")) {
      return false;
    }

    if (!img.complete || img.naturalWidth < 100 || img.naturalHeight < 100) {
      return false;
    }

    const rect = img.getBoundingClientRect();
    return rect.width >= 220 && rect.height >= 220;
  }

  function imageToJpegPage(img, top, index) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;

      const context = canvas.getContext("2d", { alpha: false });
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
      const bytes = dataUrlToBytes(dataUrl);

      return {
        index,
        top,
        width: img.naturalWidth,
        height: img.naturalHeight,
        jpegBytes: bytes
      };
    } catch (error) {
      console.warn("[Drive PDF Capture] Bo qua mot anh khong the doc bang canvas.", error);
      return null;
    }
  }

  function removeNearDuplicatePages(pages) {
    const result = [];
    const seenPositions = new Set();

    for (const page of pages) {
      const positionKey = `${Math.round(page.top / 40)}|${page.width}x${page.height}`;
      if (seenPositions.has(positionKey)) {
        continue;
      }

      seenPositions.add(positionKey);
      result.push(page);
    }

    return result;
  }

  function createPdfBlob(pages) {
    const objects = [];
    const pageObjectIds = [];
    const catalogId = 1;
    const pagesId = 2;
    let nextObjectId = 3;

    for (let i = 0; i < pages.length; i += 1) {
      const page = pages[i];
      const pageId = nextObjectId;
      const imageId = nextObjectId + 1;
      const contentId = nextObjectId + 2;
      nextObjectId += 3;

      pageObjectIds.push(pageId);

      const content = `q\n${page.width} 0 0 ${page.height} 0 0 cm\n/Im${i + 1} Do\nQ`;

      objects[pageId] = ascii(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
          `/Resources << /XObject << /Im${i + 1} ${imageId} 0 R >> >> ` +
          `/Contents ${contentId} 0 R >>`
      );

      objects[imageId] = stream(
        `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>`,
        page.jpegBytes
      );

      objects[contentId] = stream(
        `<< /Length ${encoder.encode(content).length} >>`,
        ascii(content)
      );
    }

    objects[catalogId] = ascii(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    objects[pagesId] = ascii(
      `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`
    );

    return new Blob([buildPdf(objects)], { type: "application/pdf" });
  }

  function buildPdf(objects) {
    const chunks = [];
    const offsets = [0];
    let offset = 0;

    const add = (chunk) => {
      chunks.push(chunk);
      offset += chunk.length;
    };

    add(ascii("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n"));

    for (let id = 1; id < objects.length; id += 1) {
      offsets[id] = offset;
      add(ascii(`${id} 0 obj\n`));
      add(objects[id]);
      add(ascii("\nendobj\n"));
    }

    const xrefStart = offset;
    add(ascii(`xref\n0 ${objects.length}\n`));
    add(ascii("0000000000 65535 f \n"));

    for (let id = 1; id < objects.length; id += 1) {
      add(ascii(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`));
    }

    add(
      ascii(
        `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
      )
    );

    const pdfBytes = new Uint8Array(offset);
    let cursor = 0;

    for (const chunk of chunks) {
      pdfBytes.set(chunk, cursor);
      cursor += chunk.length;
    }

    return pdfBytes;
  }

  function stream(dictionary, body) {
    return concatBytes(ascii(`${dictionary}\nstream\n`), body, ascii("\nendstream"));
  }

  function ascii(value) {
    return encoder.encode(value);
  }

  function concatBytes(...parts) {
    const length = parts.reduce((total, part) => total + part.length, 0);
    const combined = new Uint8Array(length);
    let offset = 0;

    for (const part of parts) {
      combined.set(part, offset);
      offset += part.length;
    }

    return combined;
  }

  function dataUrlToBytes(dataUrl) {
    const base64 = dataUrl.split(",", 2)[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
  }

  function findBestScroller() {
    const scrollingElement = document.scrollingElement || document.documentElement;
    const candidates = [scrollingElement, ...document.querySelectorAll("*")].filter((element) => {
      const style = getComputedStyle(element);
      const canScroll = /(auto|scroll|overlay)/.test(style.overflowY);
      return canScroll && element.scrollHeight > element.clientHeight + 300;
    });

    return candidates.reduce((best, element) => {
      const bestScore = best.scrollHeight * Math.max(1, best.clientHeight);
      const score = element.scrollHeight * Math.max(1, element.clientHeight);
      return score > bestScore ? element : best;
    }, scrollingElement);
  }

  function getScrollTop(scroller) {
    return isDocumentScroller(scroller) ? window.scrollY : scroller.scrollTop;
  }

  function getMaxScrollTop(scroller) {
    if (isDocumentScroller(scroller)) {
      return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    }

    return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  }

  function getClientHeight(scroller) {
    return isDocumentScroller(scroller) ? window.innerHeight : scroller.clientHeight;
  }

  async function scrollToPosition(scroller, top) {
    if (isDocumentScroller(scroller)) {
      window.scrollTo(0, top);
    } else {
      scroller.scrollTop = top;
    }

    await sleep(80);
  }

  function getElementTop(scroller, rect) {
    if (isDocumentScroller(scroller)) {
      return window.scrollY + rect.top;
    }

    const scrollerRect = scroller.getBoundingClientRect();
    return scroller.scrollTop + rect.top - scrollerRect.top;
  }

  function isDocumentScroller(scroller) {
    return scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body;
  }

  function getPdfFilename() {
    const candidates = [
      ...getAttributeFilenameCandidates(),
      ...getVisibleTextFilenameCandidates(),
      {
        value: document.title,
        score: 500
      },
      {
        value: "drive-pdf-capture",
        score: 1000
      }
    ];

    candidates.sort((a, b) => a.score - b.score);

    for (const candidate of candidates) {
      const filename = normalizePdfFilename(candidate.value);
      if (filename) {
        return filename;
      }
    }

    return "drive-pdf-capture.pdf";
  }

  function getAttributeFilenameCandidates() {
    const candidates = [];
    const metaName = document.querySelector('meta[itemprop="name"]')?.content;

    if (metaName) {
      candidates.push({
        value: metaName,
        score: 20
      });
    }

    const selectors = [
      "[aria-label*='.pdf' i]",
      "[title*='.pdf' i]",
      "[data-tooltip*='.pdf' i]",
      "[data-original-title*='.pdf' i]"
    ];

    for (const element of document.querySelectorAll(selectors.join(","))) {
      for (const attribute of ["aria-label", "title", "data-tooltip", "data-original-title"]) {
        const value = element.getAttribute(attribute);
        if (!value) {
          continue;
        }

        const rect = element.getBoundingClientRect();
        candidates.push({
          value,
          score: scoreFilenameSource(rect)
        });
      }
    }

    return candidates;
  }

  function getVisibleTextFilenameCandidates() {
    const candidates = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = node.nodeValue?.trim();

        if (!text || !/\.pdf\b/i.test(text)) {
          return NodeFilter.FILTER_REJECT;
        }

        const element = node.parentElement;
        if (!element || !isVisibleElement(element)) {
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;
      }
    });

    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      const rect = element.getBoundingClientRect();

      candidates.push({
        value: node.nodeValue,
        score: scoreFilenameSource(rect)
      });
    }

    return candidates;
  }

  function scoreFilenameSource(rect) {
    if (!rect || rect.width === 0 || rect.height === 0) {
      return 900;
    }

    const topScore = Math.max(0, rect.top);
    const leftScore = Math.max(0, rect.left) / 6;
    const headerBonus = rect.top < 90 ? -120 : 0;

    return topScore + leftScore + headerBonus;
  }

  function isVisibleElement(element) {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);

    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      Number(style.opacity || "1") > 0
    );
  }

  function normalizePdfFilename(value) {
    const raw = String(value || "")
      .replace(/\s+-\s+Google Drive$/i, "")
      .trim();

    const match = raw.match(/([^\n\r\\/:*?"<>|]{1,180}\.pdf)\b/i);
    const filename = (match ? match[1] : raw)
      .replace(/[\\/:*?"<>|]+/g, "_")
      .replace(/\s+/g, " ")
      .trim();

    if (!filename) {
      return "";
    }

    return /\.pdf$/i.test(filename) ? filename : `${filename}.pdf`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function createPanel() {
    const host = document.createElement("div");
    host.id = "drive-pdf-capture-panel-host";
    const shadow = host.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          color: #202124;
          font-family: Arial, sans-serif;
        }

        .panel {
          position: fixed;
          top: 88px;
          right: 24px;
          z-index: 2147483647;
          width: min(360px, calc(100vw - 32px));
          overflow: hidden;
          border: 1px solid rgba(60, 64, 67, 0.18);
          border-radius: 12px;
          background: #ffffff;
          box-shadow: 0 16px 40px rgba(32, 33, 36, 0.28);
        }

        .panel[hidden] {
          display: none;
        }

        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 14px 16px 12px;
          border-bottom: 1px solid #eef0f3;
        }

        .brand {
          display: grid;
          gap: 2px;
        }

        .title {
          font-size: 15px;
          font-weight: 700;
          line-height: 1.2;
        }

        .subtitle {
          color: #5f6368;
          font-size: 12px;
          line-height: 1.2;
        }

        .close {
          display: grid;
          width: 32px;
          height: 32px;
          place-items: center;
          border: 0;
          border-radius: 50%;
          color: #5f6368;
          background: transparent;
          cursor: pointer;
          font: 20px/1 Arial, sans-serif;
        }

        .close:hover {
          background: #f1f3f4;
        }

        .body {
          display: grid;
          gap: 14px;
          padding: 14px 16px 16px;
        }

        .primary {
          width: 100%;
          min-height: 42px;
          border: 0;
          border-radius: 8px;
          color: #ffffff;
          background: #4f46e5;
          font: 700 14px/1 Arial, sans-serif;
          cursor: pointer;
        }

        .primary:hover {
          background: #4338ca;
        }

        .primary:disabled {
          cursor: wait;
          opacity: 0.68;
        }

        .status {
          display: grid;
          gap: 8px;
        }

        .status-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .message {
          min-width: 0;
          color: #3c4043;
          font-size: 13px;
          line-height: 1.35;
          word-break: break-word;
        }

        .percent {
          flex: 0 0 auto;
          color: #5f6368;
          font-size: 12px;
          font-weight: 700;
        }

        .track {
          height: 8px;
          overflow: hidden;
          border-radius: 999px;
          background: #edf1f7;
        }

        .bar {
          width: 0%;
          height: 100%;
          border-radius: inherit;
          background: linear-gradient(90deg, #1a73e8, #22c55e);
          transition: width 180ms ease;
        }

        .log {
          display: grid;
          gap: 8px;
          max-height: 180px;
          overflow: auto;
          padding: 0;
          margin: 0;
          list-style: none;
        }

        .log-item {
          display: grid;
          grid-template-columns: 22px 1fr;
          gap: 8px;
          align-items: start;
          padding: 10px;
          border: 1px solid #edf0f5;
          border-radius: 8px;
          background: #fafbff;
          color: #202124;
          font-size: 12px;
          line-height: 1.35;
        }

        .log-item.success {
          border-color: #c9ead4;
          background: #f3fbf6;
        }

        .log-item.error {
          border-color: #f5c7c7;
          background: #fff6f6;
        }

        .icon {
          display: grid;
          width: 22px;
          height: 22px;
          place-items: center;
          border-radius: 50%;
          color: #ffffff;
          background: #5f6368;
          font-size: 12px;
          font-weight: 700;
        }

        .success .icon {
          background: #16a34a;
        }

        .error .icon {
          background: #dc2626;
        }

        .empty {
          color: #5f6368;
          font-size: 12px;
          line-height: 1.4;
        }
      </style>

      <section class="panel" role="dialog" aria-label="Drive PDF Capture">
        <div class="header">
          <div class="brand">
            <div class="title">Drive PDF Capture</div>
            <div class="subtitle">Panel giu nguyen tren trang Drive</div>
          </div>
          <button class="close" type="button" title="An panel" aria-label="An panel">x</button>
        </div>
        <div class="body">
          <button class="primary" type="button">Chup PDF dang mo</button>

          <div class="status">
            <div class="status-row">
              <div class="message">Mo file PDF tren Google Drive roi bam nut.</div>
              <div class="percent">0%</div>
            </div>
            <div class="track" aria-hidden="true">
              <div class="bar"></div>
            </div>
          </div>

          <ul class="log" aria-label="Lich su tai file">
            <li class="empty">File tai thanh cong se hien o day.</li>
          </ul>
        </div>
      </section>
    `;

    document.documentElement.appendChild(host);

    const panel = shadow.querySelector(".panel");
    const button = shadow.querySelector(".primary");
    const closeButton = shadow.querySelector(".close");
    const message = shadow.querySelector(".message");
    const percent = shadow.querySelector(".percent");
    const bar = shadow.querySelector(".bar");
    const log = shadow.querySelector(".log");
    let startHandler = null;

    button.addEventListener("click", () => {
      if (startHandler) {
        startHandler();
      }
    });

    closeButton.addEventListener("click", () => {
      panel.hidden = true;
    });

    return {
      show() {
        panel.hidden = false;
      },
      onStart(handler) {
        startHandler = handler;
      },
      setBusy(isBusy) {
        button.disabled = isBusy;
        button.textContent = isBusy ? "Dang chup PDF..." : "Chup PDF dang mo";
      },
      setStatus(text, value) {
        const safeValue = typeof value === "number" ? Math.max(0, Math.min(100, value)) : 0;
        message.textContent = text;
        percent.textContent = `${safeValue}%`;
        bar.style.width = `${safeValue}%`;
      },
      clearRunLog() {
        log.innerHTML = "";
        addLogItem("Dang bat dau phien chup moi...", "info");
      },
      addLog(text, type = "info") {
        addLogItem(text, type);
      }
    };

    function addLogItem(text, type) {
      const empty = log.querySelector(".empty");
      if (empty) {
        empty.remove();
      }

      const item = document.createElement("li");
      item.className = `log-item ${type}`;

      const icon = document.createElement("span");
      icon.className = "icon";
      icon.textContent = type === "success" ? "OK" : type === "error" ? "!" : "i";

      const content = document.createElement("span");
      content.textContent = text;

      item.append(icon, content);
      log.prepend(item);
    }
  }

  function sendStatus(message, percent, extra = {}) {
    app.setStatus(message, percent);

    if (extra.done && extra.filename) {
      app.addLog(`Tai thanh cong: ${extra.filename}`, "success");
      return;
    }

    if (extra.error) {
      app.addLog(message, "error");
    }
  }
})();
