// ==UserScript==
// @name         ADMAS 全球视野与视频发现 (Global Vision)
// @name:en      ADMAS Global Vision — YouTube Discovery & Knowledge Sync
// @namespace    https://admas-ai-gateway-xwyld6bwrq-ew.a.run.app/global-vision
// @version      1.1.0
// @description  ADMAS 全球视频探索 V1.1：跨地区 YouTube 热门探索 + 一键收藏视频到 ADMAS 私人视频知识库（支持三星 Edge、小米、Windows Edge/Chrome，自动更新）
// @author       ADMAS AI Gateway
// @homepageURL  https://admas-ai-gateway-xwyld6bwrq-ew.a.run.app/global-vision
// @supportURL   https://admas-ai-gateway-xwyld6bwrq-ew.a.run.app/global-vision
// @updateURL    https://admas-ai-gateway-xwyld6bwrq-ew.a.run.app/global-vision/admas-global-vision.meta.js
// @downloadURL  https://admas-ai-gateway-xwyld6bwrq-ew.a.run.app/global-vision/admas-global-vision.user.js
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://youtu.be/*
// @icon         https://zagomarketing-crypto.github.io/admas-discovery/icons/icon-192.png
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_info
// @connect      admas-ai-gateway-xwyld6bwrq-ew.a.run.app
// @connect      zagomarketing-crypto.github.io
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const SCRIPT_VERSION = (typeof GM_info !== "undefined" && GM_info.script && GM_info.script.version) || "1.1.0";
  const DEFAULT_GATEWAY_URL = "https://admas-ai-gateway-xwyld6bwrq-ew.a.run.app";
  const KEY_GATEWAY_URL = "admas_gv_gateway_url_v1";
  const KEY_GATEWAY_TOKEN = "admas_gv_gateway_token_v1";
  const KEY_LOCAL_BOOKMARKS = "admas_gv_local_bookmarks_v1";
  const KEY_LAST_CATEGORY = "admas_gv_last_category_v1";

  const CATEGORIES = [
    { id: "middle_east_auto", label: "🚗 中东汽车与出海" },
    { id: "viral_video_breakdown", label: "🎬 爆款视频拆解" },
    { id: "global_business_opportunity", label: "🎯 全球商机与选品" },
    { id: "ai_tools_workflow", label: "🤖 AI 工具与效率" },
    { id: "supply_chain_logistics", label: "🚢 供应链与物流" },
    { id: "business_mindset", label: "📚 商业与认知" },
    { id: "other", label: "📌 其他收藏" },
  ];

  // Preserved & upgraded from Samsung Edge V1.0 Global Video Explorer presets
  const GLOBAL_EXPLORE_PRESETS = [
    { label: "🇦🇪 阿联酋中国车", query: "Chinese cars Dubai UAE BYD Jetour 2026 review", sp: "EgIIAw%253D%253D" },
    { label: "🇸🇦 沙特汽车/配件", query: "سيارات صينية السعودية قطع غيار BYD Jetour", sp: "EgIIAw%253D%253D" },
    { label: "🌍 全球科技飙升", query: "new AI gadgets viral products 2026", sp: "EgIIAw%253D%253D" },
    { label: "🏭 义乌/中国供应链", query: "China factory wholesale sourcing Dubai export", sp: "EgIIAw%253D%253D" },
    { label: "🔥 短视频爆款创意", query: "viral product commercial ad creative breakdown", sp: "EgIIAw%253D%253D" },
    { label: "⚡ 全球新能源评测", query: "Chinese EV SUV desert offroad review", sp: "EgIIAw%253D%253D" },
  ];

  function detectDeviceLabel() {
    const ua = navigator.userAgent || "";
    const isEdge = /EdgA|Edg\//i.test(ua);
    const isChrome = /Chrome\//i.test(ua) && !isEdge;
    if (/SM-|Samsung/i.test(ua)) return isEdge ? "Samsung Edge" : "Samsung Mobile";
    if (/Xiaomi|Redmi|POCO|MiuiBrowser/i.test(ua)) return isEdge ? "Xiaomi Edge" : "Xiaomi Mobile";
    if (/Windows/i.test(ua)) return isEdge ? "Windows Edge" : isChrome ? "Windows Chrome" : "Windows Browser";
    if (/iPhone|iPad/i.test(ua)) return "iOS Safari/PWA";
    if (/Android/i.test(ua)) return isEdge ? "Android Edge" : "Android Browser";
    return "Desktop Browser";
  }

  function gmGet(key, fallback) {
    try {
      if (typeof GM_getValue === "function") return GM_getValue(key, fallback);
    } catch (_) {}
    try {
      const v = localStorage.getItem(key);
      return v !== null ? JSON.parse(v) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function gmSet(key, val) {
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(key, val);
        return;
      }
    } catch (_) {}
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function extractVideoInfo() {
    const href = location.href;
    let videoId = "";
    try {
      const u = new URL(href);
      if (u.hostname.includes("youtu.be")) {
        videoId = u.pathname.replace(/^\/+/, "").split("/")[0] || "";
      } else if (u.pathname.startsWith("/shorts/")) {
        videoId = u.pathname.split("/")[2] || "";
      } else if (u.pathname === "/watch") {
        videoId = u.searchParams.get("v") || "";
      }
    } catch (_) {}

    const titleSelectors = [
      "h1.ytd-watch-metadata yt-formatted-string",
      "h1.ytd-video-primary-info-renderer",
      "h2.slim-video-information-title",
      ".slim-video-information-title .yt-core-attributed-string",
      "yt-shorts-video-title-view-model h2",
      "meta[name='title']",
    ];
    let title = "";
    for (const sel of titleSelectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const txt = el.tagName === "META" ? el.getAttribute("content") : el.textContent;
      if (txt && txt.trim()) {
        title = txt.trim();
        break;
      }
    }
    if (!title) {
      title = (document.title || "").replace(/\s*-\s*YouTube\s*$/i, "").trim();
    }

    const channelSelectors = [
      "#owner #channel-name a",
      "ytd-channel-name a",
      ".slim-owner-channel-name",
      "ytm-slim-owner-renderer .slim-owner-channel-name",
    ];
    let channelName = "";
    for (const sel of channelSelectors) {
      const el = document.querySelector(sel);
      if (el && el.textContent && el.textContent.trim()) {
        channelName = el.textContent.trim();
        break;
      }
    }

    const canonicalUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : href;
    return {
      videoId,
      url: canonicalUrl,
      title: title || canonicalUrl,
      channelName,
      thumbnailUrl: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "",
      isVideoPage: Boolean(videoId),
    };
  }

  function gatewayRequest(method, path, bodyObj) {
    const baseUrl = String(gmGet(KEY_GATEWAY_URL, DEFAULT_GATEWAY_URL) || DEFAULT_GATEWAY_URL).replace(/\/+$/, "");
    const token = String(gmGet(KEY_GATEWAY_TOKEN, "") || "").trim();
    const url = `${baseUrl}${path}`;
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method,
          url,
          headers,
          data: bodyObj ? JSON.stringify(bodyObj) : undefined,
          timeout: 15000,
          onload(resp) {
            let parsed = null;
            try {
              parsed = JSON.parse(resp.responseText || "{}");
            } catch (_) {
              parsed = { raw: resp.responseText };
            }
            resolve({ ok: resp.status >= 200 && resp.status < 300, status: resp.status, data: parsed });
          },
          onerror(err) {
            reject(new Error(err && err.error ? err.error : "Network error"));
          },
          ontimeout() {
            reject(new Error("Gateway request timeout"));
          },
        });
      } else {
        fetch(url, {
          method,
          headers,
          body: bodyObj ? JSON.stringify(bodyObj) : undefined,
        })
          .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }))
          .then(resolve)
          .catch(reject);
      }
    });
  }

  function saveLocalBookmark(entry) {
    const list = gmGet(KEY_LOCAL_BOOKMARKS, []);
    const arr = Array.isArray(list) ? list.filter((x) => x && x.url !== entry.url) : [];
    arr.unshift(entry);
    gmSet(KEY_LOCAL_BOOKMARKS, arr.slice(0, 300));
    return arr;
  }

  function injectStyles() {
    if (document.getElementById("admas-gv-style")) return;
    const style = document.createElement("style");
    style.id = "admas-gv-style";
    style.textContent = `
      #admas-gv-fab {
        position: fixed;
        right: 14px;
        bottom: calc(74px + env(safe-area-inset-bottom, 0px));
        z-index: 2147483640;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 9px 13px;
        border-radius: 999px;
        border: 1.5px solid #d4af37;
        background: rgba(7, 10, 20, 0.94);
        color: #f5d57a;
        font: 700 13px/1 system-ui, -apple-system, "Segoe UI", "PingFang SC", sans-serif;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }
      #admas-gv-panel {
        position: fixed;
        right: 12px;
        bottom: calc(124px + env(safe-area-inset-bottom, 0px));
        width: min(370px, calc(100vw - 24px));
        max-height: 76vh;
        overflow-y: auto;
        z-index: 2147483641;
        background: #0b1121;
        color: #eef2ff;
        border: 1px solid rgba(212, 175, 55, 0.6);
        border-radius: 16px;
        padding: 14px;
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
        font-family: system-ui, -apple-system, "Segoe UI", "PingFang SC", sans-serif;
        font-size: 13px;
        line-height: 1.45;
      }
      #admas-gv-panel.admas-hidden { display: none !important; }
      .admas-gv-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; border-bottom: 1px solid #1e2a4a; padding-bottom: 8px; }
      .admas-gv-title { font-weight: 800; color: #f5d57a; font-size: 14px; }
      .admas-gv-ver { font-size: 11px; color: #94a3b8; }
      .admas-gv-close { background: #162242; border: 1px solid #2a3c6b; color: #cbd5e1; border-radius: 8px; padding: 4px 9px; cursor: pointer; font-size: 12px; }
      .admas-gv-tabs { display: flex; gap: 6px; margin-bottom: 10px; }
      .admas-gv-tab { flex: 1; padding: 7px 6px; border-radius: 9px; border: 1px solid #1e2a4a; background: #101933; color: #cbd5e1; font-size: 12px; font-weight: 700; cursor: pointer; text-align: center; }
      .admas-gv-tab.active { background: rgba(212, 175, 55, 0.2); border-color: #d4af37; color: #f5d57a; }
      .admas-gv-field { margin-bottom: 9px; }
      .admas-gv-field label { display: block; font-size: 11px; color: #f5d57a; margin-bottom: 4px; font-weight: 600; }
      .admas-gv-field input, .admas-gv-field select, .admas-gv-field textarea {
        width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 9px;
        border: 1px solid #22345c; background: #070c18; color: #fff; font-size: 13px;
      }
      .admas-gv-field textarea { min-height: 62px; resize: vertical; }
      .admas-gv-btn { width: 100%; padding: 10px 12px; border-radius: 10px; border: none; background: linear-gradient(135deg, #d4af37, #f5d57a); color: #070a14; font-weight: 800; font-size: 13px; cursor: pointer; }
      .admas-gv-btn-sec { width: 100%; padding: 8px 10px; border-radius: 9px; border: 1px solid #263a66; background: #111c38; color: #dbeafe; font-weight: 600; font-size: 12px; cursor: pointer; margin-top: 6px; }
      .admas-gv-presets { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
      .admas-gv-preset { padding: 8px 9px; border-radius: 9px; border: 1px solid #22345c; background: #101933; color: #e2e8f0; font-size: 12px; font-weight: 600; cursor: pointer; text-align: left; }
      .admas-gv-preset:hover { border-color: #d4af37; color: #f5d57a; }
      .admas-gv-msg { margin-top: 8px; padding: 7px 9px; border-radius: 8px; font-size: 12px; background: #101a33; border: 1px solid #233660; color: #cbd5e1; word-break: break-word; }
      .admas-gv-msg.ok { border-color: rgba(52, 211, 153, 0.5); color: #6ee7b7; }
      .admas-gv-msg.warn { border-color: rgba(251, 191, 36, 0.5); color: #fde68a; }
      .admas-gv-list { display: flex; flex-direction: column; gap: 7px; margin-top: 8px; }
      .admas-gv-item { padding: 8px; border-radius: 9px; background: #070d1b; border: 1px solid #1d2b4f; }
      .admas-gv-item a { color: #93c5fd; font-weight: 700; text-decoration: none; font-size: 12px; display: block; margin-bottom: 3px; }
      .admas-gv-meta { font-size: 11px; color: #94a3b8; }
    `;
    document.head.appendChild(style);
  }

  function buildUi() {
    if (document.getElementById("admas-gv-fab")) return;
    injectStyles();

    const fab = document.createElement("button");
    fab.id = "admas-gv-fab";
    fab.type = "button";
    fab.textContent = "🌐 ADMAS 收藏/探索";

    const panel = document.createElement("div");
    panel.id = "admas-gv-panel";
    panel.className = "admas-hidden";

    let activeTab = "save";

    function renderPanel() {
      const info = extractVideoInfo();
      const savedCat = gmGet(KEY_LAST_CATEGORY, "middle_east_auto");
      const gatewayUrl = gmGet(KEY_GATEWAY_URL, DEFAULT_GATEWAY_URL);
      const hasToken = Boolean(String(gmGet(KEY_GATEWAY_TOKEN, "") || "").trim());
      const localList = gmGet(KEY_LOCAL_BOOKMARKS, []);

      panel.innerHTML = `
        <div class="admas-gv-head">
          <div>
            <div class="admas-gv-title">🌐 ADMAS 全球视野与视频发现</div>
            <div class="admas-gv-ver">v${SCRIPT_VERSION} · ${detectDeviceLabel()} · ${hasToken ? "云端已配令牌" : "本地模式(可连云端)"}</div>
          </div>
          <button type="button" class="admas-gv-close" id="admas-gv-close">✕</button>
        </div>
        <div class="admas-gv-tabs">
          <button type="button" class="admas-gv-tab ${activeTab === "save" ? "active" : ""}" data-tab="save">⭐ 收藏本视频</button>
          <button type="button" class="admas-gv-tab ${activeTab === "explore" ? "active" : ""}" data-tab="explore">🌍 全球探索</button>
          <button type="button" class="admas-gv-tab ${activeTab === "config" ? "active" : ""}" data-tab="config">⚙️ 网关与收藏(${Array.isArray(localList) ? localList.length : 0})</button>
        </div>
        <div id="admas-gv-body"></div>
      `;

      panel.querySelector("#admas-gv-close").addEventListener("click", () => panel.classList.add("admas-hidden"));
      panel.querySelectorAll(".admas-gv-tab").forEach((b) => {
        b.addEventListener("click", () => {
          activeTab = b.dataset.tab;
          renderPanel();
        });
      });

      const body = panel.querySelector("#admas-gv-body");

      if (activeTab === "save") {
        body.innerHTML = `
          <div class="admas-gv-field">
            <label>视频标题</label>
            <input id="admas-gv-in-title" type="text" value="${info.title.replace(/"/g, "&quot;")}" placeholder="自动识别当前 YouTube 标题">
          </div>
          <div class="admas-gv-field">
            <label>视频链接${info.isVideoPage ? "（已识别视频 ID：" + info.videoId + "）" : "（当前非播放页，可手动粘贴）"}</label>
            <input id="admas-gv-in-url" type="url" value="${info.url.replace(/"/g, "&quot;")}">
          </div>
          <div class="admas-gv-field">
            <label>情报分类</label>
            <select id="admas-gv-in-cat">
              ${CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === savedCat ? "selected" : ""}>${c.label}</option>`).join("")}
            </select>
          </div>
          <div class="admas-gv-field">
            <label>个人备注（灵感 / 商业价值 / 拍摄借鉴）</label>
            <textarea id="admas-gv-in-notes" placeholder="例如：阿联酋车主实测 BYD 配件痛点，可做成短视频选题..."></textarea>
          </div>
          <button type="button" class="admas-gv-btn" id="admas-gv-save-btn">⭐ 保存到 ADMAS 视频知识库</button>
          <div id="admas-gv-status" class="admas-gv-msg">${hasToken ? "点击后将同时保存到本机并同步至 ADMAS AI Gateway（供 ChatGPT / Claude / Gemini 读取）。" : "当前未填写 Gateway Token：会先安全保存在本机 Tampermonkey，填写 Token 后可一键同步到云端。"}</div>
        `;

        body.querySelector("#admas-gv-save-btn").addEventListener("click", async () => {
          const title = body.querySelector("#admas-gv-in-title").value.trim();
          const url = body.querySelector("#admas-gv-in-url").value.trim();
          const category = body.querySelector("#admas-gv-in-cat").value;
          const notes = body.querySelector("#admas-gv-in-notes").value.trim();
          const statusEl = body.querySelector("#admas-gv-status");
          if (!url) {
            statusEl.className = "admas-gv-msg warn";
            statusEl.textContent = "请先打开 YouTube 视频页面或填写有效视频链接。";
            return;
          }
          gmSet(KEY_LAST_CATEGORY, category);
          const payload = {
            url,
            title: title || url,
            channel_name: info.channelName || "",
            category,
            notes,
            saved_at: new Date().toISOString(),
            source_device: detectDeviceLabel(),
          };
          saveLocalBookmark(payload);

          if (!hasToken) {
            statusEl.className = "admas-gv-msg warn";
            statusEl.textContent = "✅ 已保存到本机缓存！如需同步给 ChatGPT / Claude / Gemini，请切换到「⚙️ 网关与收藏」填入 Gateway Token。";
            return;
          }

          statusEl.className = "admas-gv-msg";
          statusEl.textContent = "正在同步到 ADMAS AI Gateway…";
          try {
            const resp = await gatewayRequest("POST", "/api/global-vision/bookmarks", payload);
            if (resp.ok) {
              statusEl.className = "admas-gv-msg ok";
              statusEl.textContent = `✅ 已同步至 ADMAS 云端视频知识库（总收藏 ${resp.data.totalBookmarks ?? "-"} 条）！`;
            } else {
              statusEl.className = "admas-gv-msg warn";
              statusEl.textContent = `⚠️ 本机已保存，但云端返回 HTTP ${resp.status}（${resp.data?.error || "请检查 Token"}）。`;
            }
          } catch (err) {
            statusEl.className = "admas-gv-msg warn";
            statusEl.textContent = `⚠️ 本机已保存，云端暂未连通：${err.message}`;
          }
        });
      } else if (activeTab === "explore") {
        body.innerHTML = `
          <div class="admas-gv-meta" style="margin-bottom:8px;">继承三星 Edge V1.0 全球视频探索：一键直达各核心市场本周高热 YouTube 视频</div>
          <div class="admas-gv-presets">
            ${GLOBAL_EXPLORE_PRESETS.map(
              (p, i) => `<button type="button" class="admas-gv-preset" data-idx="${i}">${p.label}</button>`
            ).join("")}
          </div>
          <button type="button" class="admas-gv-btn-sec" id="admas-gv-open-portal">🌐 打开 ADMAS 全球视野云端中心</button>
        `;
        body.querySelectorAll(".admas-gv-preset").forEach((btn) => {
          btn.addEventListener("click", () => {
            const preset = GLOBAL_EXPLORE_PRESETS[Number(btn.dataset.idx)];
            if (!preset) return;
            const host = location.hostname.startsWith("m.") ? "https://m.youtube.com" : "https://www.youtube.com";
            location.href = `${host}/results?search_query=${encodeURIComponent(preset.query)}&sp=${preset.sp}`;
          });
        });
        body.querySelector("#admas-gv-open-portal").addEventListener("click", () => {
          window.open(`${String(gatewayUrl).replace(/\/+$/, "")}/global-vision`, "_blank", "noopener");
        });
      } else {
        const currentToken = String(gmGet(KEY_GATEWAY_TOKEN, "") || "");
        const itemsHtml = (Array.isArray(localList) ? localList.slice(0, 8) : [])
          .map(
            (it) => `<div class="admas-gv-item">
              <a href="${String(it.url || "").replace(/"/g, "&quot;")}" target="_blank" rel="noopener">${String(it.title || it.url).replace(/</g, "&lt;")}</a>
              <div class="admas-gv-meta">${String(it.category || "")} · ${String(it.saved_at || "").slice(0, 16).replace("T", " ")}</div>
              ${it.notes ? `<div class="admas-gv-meta">备注：${String(it.notes).replace(/</g, "&lt;")}</div>` : ""}
            </div>`
          )
          .join("");

        body.innerHTML = `
          <div class="admas-gv-field">
            <label>ADMAS AI Gateway 地址</label>
            <input id="admas-gv-cfg-url" type="url" value="${String(gatewayUrl).replace(/"/g, "&quot;")}">
          </div>
          <div class="admas-gv-field">
            <label>Gateway Bearer Token（仅存本机 Tampermonkey，不公开）</label>
            <input id="admas-gv-cfg-token" type="password" value="${currentToken.replace(/"/g, "&quot;")}" placeholder="输入 ADMAS Gateway Bearer Token">
          </div>
          <button type="button" class="admas-gv-btn" id="admas-gv-cfg-save">保存配置并测试连接</button>
          <button type="button" class="admas-gv-btn-sec" id="admas-gv-sync-all">☁️ 将本机 ${Array.isArray(localList) ? localList.length : 0} 条收藏批量同步到云端</button>
          <div id="admas-gv-cfg-msg" class="admas-gv-msg">自动更新地址已指向 ADMAS Gateway（@updateURL / @downloadURL）。</div>
          <div class="admas-gv-list">${itemsHtml || '<div class="admas-gv-meta">暂无本机收藏记录。</div>'}</div>
        `;

        body.querySelector("#admas-gv-cfg-save").addEventListener("click", async () => {
          const u = body.querySelector("#admas-gv-cfg-url").value.trim() || DEFAULT_GATEWAY_URL;
          const t = body.querySelector("#admas-gv-cfg-token").value.trim();
          gmSet(KEY_GATEWAY_URL, u);
          gmSet(KEY_GATEWAY_TOKEN, t);
          const msg = body.querySelector("#admas-gv-cfg-msg");
          if (!t) {
            msg.className = "admas-gv-msg warn";
            msg.textContent = "已清空 Token（仅本机缓存模式）。";
            return;
          }
          msg.textContent = "正在验证 ADMAS Gateway 连接…";
          try {
            const resp = await gatewayRequest("GET", "/api/global-vision/status");
            if (resp.ok) {
              msg.className = "admas-gv-msg ok";
              msg.textContent = `✅ 连接成功！Gateway v${resp.data.gatewayVersion} · 云端收藏 ${resp.data.bookmarkCount} 条 · 每日精选 ${resp.data.curatedCount} 条。`;
            } else {
              msg.className = "admas-gv-msg warn";
              msg.textContent = `❌ 验证失败（HTTP ${resp.status}）：${resp.data?.error || "Token 无效"}`;
            }
          } catch (err) {
            msg.className = "admas-gv-msg warn";
            msg.textContent = `❌ 网络请求失败：${err.message}`;
          }
        });

        body.querySelector("#admas-gv-sync-all").addEventListener("click", async () => {
          const msg = body.querySelector("#admas-gv-cfg-msg");
          if (!Array.isArray(localList) || localList.length === 0) {
            msg.textContent = "暂无本机收藏可同步。";
            return;
          }
          let okCount = 0;
          msg.textContent = `正在同步 ${localList.length} 条本地收藏…`;
          for (const it of localList) {
            try {
              const r = await gatewayRequest("POST", "/api/global-vision/bookmarks", it);
              if (r.ok) okCount += 1;
            } catch (_) {}
          }
          msg.className = okCount > 0 ? "admas-gv-msg ok" : "admas-gv-msg warn";
          msg.textContent = `同步完成：成功 ${okCount}/${localList.length} 条。`;
        });
      }
    }

    fab.addEventListener("click", () => {
      const opening = panel.classList.contains("admas-hidden");
      panel.classList.toggle("admas-hidden");
      if (opening) renderPanel();
    });

    document.body.appendChild(fab);
    document.body.appendChild(panel);
  }

  // Handle YouTube SPA navigation smoothly on both desktop (www.youtube.com) & mobile (m.youtube.com)
  function init() {
    buildUi();
    window.addEventListener("yt-navigate-finish", buildUi);
    let lastHref = location.href;
    setInterval(() => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        buildUi();
      }
    }, 2000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
