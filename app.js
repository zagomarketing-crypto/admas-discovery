(() => {
  "use strict";

  const SESSION_KEY = "admas_discovery_session_pass_v1";
  const LOCAL_KEY = "admas_discovery_device_pass_v1";
  const READ_HIST_KEY = "admas_discovery_read_history_v1";
  const FAV_KEY = "admas_discovery_favorites_v1";
  const CACHE_VAULT_KEY = "admas_discovery_cached_enc_latest_v1";
  const CACHE_MANIFEST_KEY = "admas_discovery_cached_enc_manifest_v1";

  const state = {
    passcode: "",
    manifest: null,
    vault: null,
    activeSnapshot: "latest",
    activeCategory: "all",
    activePlatform: "",
    activeNode: "",
    searchQuery: "",
    mode: "feed", // "feed" | "read_history" | "favorites"
    pageSize: 60,
    lastRefreshAt: 0,
    deferredInstallPrompt: null,
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function decryptEnvelope(envelope, passcode) {
    if (!envelope || envelope.alg !== "AES-256-GCM" || !envelope.ct) {
      throw new Error("无效的加密数据包格式");
    }
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(passcode.trim()),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: b64ToBytes(envelope.salt),
        iterations: Number(envelope.iter || 310000),
        hash: "SHA-256",
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(envelope.iv) },
      aesKey,
      b64ToBytes(envelope.ct)
    );
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  async function fetchEncryptedJson(relPath, localFallbackKey) {
    const bust = `${relPath}?t=${Date.now()}`;
    try {
      const res = await fetch(bust, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const fromSwCache = res.headers.get("X-ADMAS-From-Cache") === "1";
      const data = await res.json();
      if (!data || data.alg !== "AES-256-GCM") {
        throw new Error("无效的加密快照响应");
      }
      if (localFallbackKey && !fromSwCache) {
        try { localStorage.setItem(localFallbackKey, JSON.stringify(data)); } catch (_) {}
      }
      return { data, fromCache: fromSwCache || !navigator.onLine };
    } catch (err) {
      if (localFallbackKey) {
        const cached = localStorage.getItem(localFallbackKey);
        if (cached) {
          return { data: JSON.parse(cached), fromCache: true };
        }
      }
      throw err;
    }
  }

  function loadJsonList(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveJsonList(key, arr) {
    try {
      localStorage.setItem(key, JSON.stringify(arr.slice(0, 120)));
    } catch (_) {}
  }

  function recordReadHistory(item) {
    const list = loadJsonList(READ_HIST_KEY).filter((x) => x.id !== item.id);
    list.unshift({
      id: item.id,
      title_zh: item.title_zh,
      category: item.category,
      url: item.url,
      platform: item.platform,
      read_at: new Date().toISOString(),
    });
    saveJsonList(READ_HIST_KEY, list);
  }

  function toggleFavorite(itemId) {
    const set = new Set(loadJsonList(FAV_KEY));
    if (set.has(itemId)) set.delete(itemId);
    else set.add(itemId);
    saveJsonList(FAV_KEY, Array.from(set));
    renderCards();
  }

  function fmtViews(n) {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return "";
    if (num >= 1e8) return (num / 1e8).toFixed(1) + "亿";
    if (num >= 1e6) return (num / 1e6).toFixed(1) + "M";
    if (num >= 1e4) return (num / 1e4).toFixed(1) + "万";
    return num.toLocaleString();
  }

  // Inherited from Samsung V2 phone_update: title-type breakdown fallback for auto-collected YouTube items
  function ytLearn(title) {
    const t = String(title || "");
    const r = /\bvs\.?\b|versus|compar/i.test(t)
      ? ["对比型：两个对象放一起，观众想知道谁赢。", "开头先把两个都亮出来，中间逐项对比，结果留到最后。", "两台同价位车型对比空间、空调、后备箱，只做可实测对比。"]
      : /\$|\d{2,}|million|days?\b|hours?\b/i.test(t)
      ? ["数字型：标题带有强冲击数字，一眼觉得有分量。", "数字放在第一句与封面，过程中持续推进进度条。", "真实数字放开头：运了多少公里、装柜几分钟、一柜几台车。"]
      : /\?|^(why|how|what|is|can|does)\b/i.test(t)
      ? ["提问型：先抛核心问题，观众为答案留到最后。", "第1秒发问，中间给线索，最后10秒揭晓答案。", "用客户常问的问题开头：中国车在迪拜怎么修？一条只答一个。"]
      : /\b(I|my|we)\b/i.test(t)
      ? ["亲身经历型：第一视角实测，像朋友现场带你验证。", "先说目标，再拍过程与突发状况，最后给结果。", "出镜实拍：带你看一台车如何从中国验车装船到迪拜提车。"]
      : /review|test|impression|unbox/i.test(t)
      ? ["评测型：帮观众先踩坑先看一遍，降低决策成本。", "先给结论，再列 2–3 个实测点，最后说明适合谁。", "一台车只讲三点：最强项、短板、适合哪类买家。"]
      : ["悬念型：标题与画面留白，激发点击好奇心。", "第一帧放最具视觉反差的画面，第 3 秒再揭晓主角。", "先拍灯亮、门开、进集装箱特写，第 3 秒亮出车型与报价渠道。"];
    return { why: r[0], how: "【按标题类型自动判断】" + r[1], use: r[2] };
  }

  // Inherited from Samsung V2 phone_update: round-robin platform interleaving
  function mixByPlatform(list) {
    const groups = {};
    const keys = [];
    list.forEach((x) => {
      const p = x.platform || "Web";
      if (!groups[p]) {
        groups[p] = [];
        keys.push(p);
      }
      groups[p].push(x);
    });
    const out = [];
    for (let i = 0; out.length < list.length; i++) {
      keys.forEach((k) => {
        if (groups[k][i]) out.push(groups[k][i]);
      });
    }
    return out;
  }

  function updateNetworkBadge(fromCache) {
    const badge = $("netBadge");
    if (!navigator.onLine) {
      badge.className = "status-pill offline";
      badge.textContent = "离线缓存模式（本地已解密）";
    } else if (fromCache) {
      badge.className = "status-pill offline";
      badge.textContent = "历史缓存快照（联网重试中）";
    } else {
      badge.className = "status-pill online";
      badge.textContent = "已拉取最新云端快照（离线可用）";
    }
  }

  function formatSyncHeader(vault) {
    const cloudSync = vault.synced_at_dubai || vault.synced_at_utc || "-";
    const dataCol = vault.data_collected_at_dubai || vault.data_collected_at_utc;
    if (dataCol) {
      return `云端同步：${cloudSync} · 最新采集：${dataCol} · 共 ${vault.total_items} 条`;
    }
    return `云端同步：${cloudSync} · 共 ${vault.total_items} 条`;
  }

  function renderNodes() {
    const root = $("nodesGrid");
    const nodes = (state.vault && state.vault.device_nodes) || {};
    root.innerHTML = Object.entries(nodes)
      .map(([, n]) => {
        const isActive = n.status === "active";
        const badgeClass = isActive ? "active" : "reserved";
        const badgeText = isActive ? `已同步 · ${n.item_count} 条` : "预留就绪";
        const onlineTs = n.last_online_at || n.last_sync;
        const lastInfo = onlineTs
          ? `节点最新数据：${onlineTs}`
          : (n.expected_drive_file ? `接入路径：${n.expected_drive_file}` : "等待首次同步");
        const cloudInfo = n.cloud_synced_at && isActive ? `云端同步：${n.cloud_synced_at}` : "";
        return `
          <div class="node-card">
            <div class="node-top">
              <span>${esc(n.label)}</span>
              <span class="node-dot ${badgeClass}">${esc(badgeText)}</span>
            </div>
            <div class="node-sub">${esc(n.role)}</div>
            <div class="node-sub">${esc(lastInfo)}</div>
            ${cloudInfo ? `<div class="node-sub">${esc(cloudInfo)}</div>` : ""}
          </div>`;
      })
      .join("");

    const modGrid = $("moduleFreshnessGrid");
    const modMap = (state.vault && state.vault.module_freshness) || null;
    if (modGrid) {
      if (modMap && Object.keys(modMap).length > 0) {
        const todayStr = (state.vault && state.vault.dubai_date) || "";
        const chips = Object.entries(modMap)
          .filter(([, m]) => (m.item_count || 0) > 0 || m.collected_at_dubai)
          .map(([, m]) => {
            const tsLabel = m.collected_at_dubai ? m.collected_at_dubai.replace(" (迪拜 UTC+4)", "") : "未更新";
            const isStale = todayStr && m.collected_at_dubai && !m.collected_at_dubai.startsWith(todayStr);
            return `<span class="mod-chip ${isStale ? "stale" : ""}"><strong>${esc(m.label)}</strong> · ${esc(m.item_count)}条 · 采集 ${esc(tsLabel)}</span>`;
          });
        modGrid.innerHTML = chips.join("");
        modGrid.classList.remove("hidden");
      } else {
        modGrid.innerHTML = "";
        modGrid.classList.add("hidden");
      }
    }

    const radar = state.vault && state.vault.radar_summary;
    const strip = $("radarStrip");
    if (radar) {
      strip.classList.remove("hidden");
      strip.textContent = `ADMAS 全球商机雷达：${radar.successful_feeds}/${radar.requested_feeds} 国在线 · 扫描热词 ${radar.total_hot_topics} 条 · 真实命中 ${radar.signal_count} 条 · 采集于 ${radar.generated_at_dubai || radar.generated_at || "-"}`;
    } else {
      strip.classList.add("hidden");
    }
  }

  function renderHistorySelect() {
    const sel = $("historySelect");
    const dates = (state.manifest && state.manifest.history_dates) || [];
    const latestDate = (state.manifest && state.manifest.latest_date) || (state.vault && state.vault.dubai_date) || "latest";
    const opts = [`<option value="latest">最新合并快照 (${esc(latestDate)})</option>`];
    dates.forEach((d) => {
      opts.push(`<option value="${esc(d)}">历史快照 · ${esc(d)}</option>`);
    });
    sel.innerHTML = opts.join("");
    sel.value = state.activeSnapshot;
  }

  function getBaseItems() {
    const items = (state.vault && state.vault.items) || [];
    if (state.mode === "favorites") {
      const favSet = new Set(loadJsonList(FAV_KEY));
      return items.filter((it) => favSet.has(it.id));
    }
    if (state.mode === "read_history") {
      const hist = loadJsonList(READ_HIST_KEY);
      const byId = new Map(items.map((it) => [it.id, it]));
      return hist.map((h) => byId.get(h.id)).filter(Boolean);
    }
    return items;
  }

  function renderCategoryPills() {
    const items = getBaseItems();
    const cats = (state.vault && state.vault.categories) || [];
    const counts = {};
    items.forEach((it) => {
      counts[it.category] = (counts[it.category] || 0) + 1;
    });

    const bar = $("categoryPills");
    const allBtn = `<button type="button" class="cat-pill ${state.activeCategory === "all" ? "active" : ""}" data-cat="all">全部情报<span class="pill-count">${items.length}</span></button>`;
    const catBtns = cats.map((c) => {
      const cnt = counts[c.id] || 0;
      const active = state.activeCategory === c.id ? "active" : "";
      return `<button type="button" class="cat-pill ${active}" data-cat="${esc(c.id)}" title="${esc(c.subtitle || "")}">${esc(c.label)}<span class="pill-count">${cnt}</span></button>`;
    });
    bar.innerHTML = allBtn + catBtns.join("");
    bar.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeCategory = btn.dataset.cat || "all";
        state.activePlatform = "";
        renderCategoryPills();
        renderPlatformPills();
        renderCards();
      });
    });
  }

  function renderPlatformPills() {
    const bar = $("platformPills");
    if (state.activeCategory !== "youtube_trending" && state.activeCategory !== "global_ads") {
      bar.classList.add("hidden");
      return;
    }
    const items = getBaseItems().filter((it) => it.category === state.activeCategory);
    const platforms = ["", "YouTube", "TikTok", "Instagram"];
    bar.classList.remove("hidden");
    bar.innerHTML = platforms
      .map((p) => {
        const cnt = items.filter((x) => !p || x.platform === p).length;
        const active = state.activePlatform === p ? "active" : "";
        return `<button type="button" class="cat-pill ${active}" data-plat="${esc(p)}">${esc(p || "全部平台 (轮播混排)")}<span class="pill-count">${cnt}</span></button>`;
      })
      .join("");
    bar.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activePlatform = btn.dataset.plat || "";
        renderPlatformPills();
        renderCards();
      });
    });
  }

  function renderCards() {
    const root = $("cardsRoot");
    const q = state.searchQuery.trim().toLowerCase();
    const favSet = new Set(loadJsonList(FAV_KEY));

    let list = getBaseItems().filter((it) => {
      if (state.activeCategory !== "all" && it.category !== state.activeCategory) return false;
      if (state.activePlatform && it.platform !== state.activePlatform) return false;
      if (state.activeNode && it.device_node !== state.activeNode) return false;
      if (q) {
        const hay = [
          it.title_zh,
          it.original_title,
          it.summary_zh,
          it.key_takeaways,
          it.business_model,
          it.middle_east_auto_insight,
          it.source_name,
          it.region,
          (it.tags || []).join(" "),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if ((state.activeCategory === "youtube_trending" || state.activeCategory === "global_ads") && !state.activePlatform) {
      list = mixByPlatform(list);
    }

    $("resultCount").textContent = `当前显示 ${list.length} 条情报${state.mode === "favorites" ? "（我的收藏）" : state.mode === "read_history" ? "（最近阅读记录）" : ""}`;

    if (list.length === 0) {
      const isXiaomiSlot = state.activeCategory === "china_goods" || state.activeCategory === "china_auto";
      root.innerHTML = isXiaomiSlot
        ? `<div class="empty-state">
             <h3>${state.activeCategory === "china_goods" ? "🇨🇳 小米节点 #1（中国商品情报）已预留就绪" : "🚗 小米节点 #2（中国汽车情报）已预留就绪"}</h3>
             <p>云端数据模型、多设备栏目与加密同步通道均已打通。</p>
             <p>未来小米手机只需按统一 JSON 协议写入现有 Google Drive <code>ADMAS/Discovery/Market_Intelligence/${state.activeCategory === "china_goods" ? "xiaomi_china_goods_latest.json" : "xiaomi_china_auto_latest.json"}</code>，云端将在下一次同步中自动展示，无需新建数据库。</p>
           </div>`
        : `<div class="empty-state"><h3>暂无匹配情报</h3><p>可切换分类、清空搜索词或选择其他历史日期快照。</p></div>`;
      return;
    }

    const visibleList = list.slice(0, state.pageSize);
    const html = visibleList.map((it) => {
      const isHotVideo = it.category === "youtube_trending" || it.category === "global_ads";
      const isSocialRank = it.source_type === "social_ranking";
      const learned =
        isHotVideo && !isSocialRank && it.platform === "YouTube" && !it.key_takeaways
          ? ytLearn(it.original_title)
          : { why: it.key_takeaways, how: it.business_model, use: it.middle_east_auto_insight };

      const labels = isHotVideo
        ? ["讲了什么", "为什么会火", "它是怎么拍的", "怎么用到我的视频"]
        : ["中文内容解读", "值得学习的部分", "可借鉴的商业模式", "对中东汽车、配件、物流及全球外贸的启发"];

      const rows = [
        [labels[0], it.summary_zh],
        [labels[1], learned.why],
        [labels[2], learned.how],
        [labels[3], learned.use],
      ].filter(([, val]) => val && String(val).trim().length > 0);

      const viewsStr = fmtViews(it.views);
      const vpdStr = fmtViews(it.estimated_views_per_day);
      const thumbHtml = it.thumbnail_url
        ? `<div class="card-thumb-wrap">
             <img class="card-thumb" src="${esc(it.thumbnail_url)}" alt="${esc(it.title_zh)}" loading="lazy" onerror="this.parentElement.style.display='none'">
             ${it.media_type === "video" ? `<span class="play-badge">▶ ${esc(it.platform)} 视频</span>` : ""}
           </div>`
        : "";

      const isSaved = favSet.has(it.id);
      const primaryBtnText = it.media_type === "video" ? `▶ 观看 ${it.platform} 视频` : "🔗 查看原文链接";

      return `
        <article class="card" data-id="${esc(it.id)}">
          ${thumbHtml}
          <div class="card-body">
            <div class="card-meta-row">
              <span class="tag plat">${esc(it.platform)}</span>
              ${it.is_outlier_viral ? '<span class="tag viral">🔥 异常爆款</span>' : ""}
              ${viewsStr ? `<span class="tag">${esc(viewsStr)} 播放</span>` : ""}
              ${vpdStr ? `<span class="tag">${esc(vpdStr)}/天</span>` : ""}
              ${it.region ? `<span class="tag muted">${esc(it.region)}</span>` : ""}
              ${it.published_at ? `<span class="tag muted">${esc(it.published_at)}</span>` : ""}
            </div>
            <h3 class="card-title">${esc(it.title_zh)}</h3>
            ${it.original_title && it.original_title !== it.title_zh ? `<div class="card-orig">${esc(it.original_title)}</div>` : ""}
            ${
              rows.length
                ? `<div class="insight-block">
                     ${rows.map(([k, v]) => `<div class="insight-row"><strong>${esc(k)}</strong>${esc(v)}</div>`).join("")}
                   </div>`
                : ""
            }
            <div class="card-actions">
              ${it.markdown_body ? `<button type="button" class="action-link open-report-btn" data-id="${esc(it.id)}">📄 阅读完整报告</button>` : ""}
              ${it.url ? `<a class="action-link track-read" data-id="${esc(it.id)}" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${esc(primaryBtnText)}</a>` : ""}
              ${it.source_url ? `<a class="action-link secondary track-read" data-id="${esc(it.id)}" href="${esc(it.source_url)}" target="_blank" rel="noopener noreferrer">来源页</a>` : ""}
              <button type="button" class="fav-btn ${isSaved ? "saved" : ""}" data-fav="${esc(it.id)}">${isSaved ? "★ 已收藏" : "☆ 收藏"}</button>
            </div>
          </div>
        </article>`;
    });

    const remaining = list.length - visibleList.length;
    const pagerHtml =
      remaining > 0
        ? `<div class="pagination-bar">
             <button type="button" id="loadMoreBtn" class="tool-btn">加载更多（剩余 ${remaining} 条）</button>
             <button type="button" id="showAllBtn" class="tool-btn">展开全部 ${list.length} 条</button>
           </div>`
        : "";

    root.innerHTML = html.join("") + pagerHtml;

    const loadMoreBtn = $("loadMoreBtn");
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", () => {
        state.pageSize += 60;
        renderCards();
      });
    }
    const showAllBtn = $("showAllBtn");
    if (showAllBtn) {
      showAllBtn.addEventListener("click", () => {
        state.pageSize = list.length;
        renderCards();
      });
    }

    const byId = new Map(list.map((it) => [it.id, it]));
    root.querySelectorAll(".track-read").forEach((el) => {
      el.addEventListener("click", () => {
        const item = byId.get(el.dataset.id);
        if (item) recordReadHistory(item);
      });
    });
    root.querySelectorAll(".fav-btn").forEach((el) => {
      el.addEventListener("click", () => toggleFavorite(el.dataset.fav));
    });
    root.querySelectorAll(".open-report-btn").forEach((el) => {
      el.addEventListener("click", () => {
        const item = byId.get(el.dataset.id);
        if (!item) return;
        recordReadHistory(item);
        $("modalTitle").textContent = item.title_zh;
        $("modalBody").textContent = item.markdown_body || item.summary_zh || "";
        $("reportModal").classList.remove("hidden");
      });
    });
  }

  async function loadSnapshot(snapshotKey) {
    const path = snapshotKey === "latest" ? "./vault/latest.enc.json" : `./vault/history/${snapshotKey}.enc.json`;
    const cacheKey = snapshotKey === "latest" ? CACHE_VAULT_KEY : `admas_hist_${snapshotKey}`;
    const { data: encVault, fromCache } = await fetchEncryptedJson(path, cacheKey);
    const decrypted = await decryptEnvelope(encVault, state.passcode);
    state.vault = decrypted;
    state.activeSnapshot = snapshotKey;
    state.pageSize = 60;
    state.lastRefreshAt = Date.now();
    updateNetworkBadge(fromCache);

    $("syncMeta").textContent = formatSyncHeader(decrypted);
    $("syncScheduleHint").textContent = decrypted.sync_schedule_note || "";
    renderNodes();
    renderHistorySelect();
    renderCategoryPills();
    renderPlatformPills();
    renderCards();
  }

  async function refreshLatestSilently() {
    if (!state.passcode || !navigator.onLine || state.activeSnapshot !== "latest") return;
    if (Date.now() - state.lastRefreshAt < 60000) return;
    try {
      const { data: encManifest } = await fetchEncryptedJson("./vault/manifest.enc.json", CACHE_MANIFEST_KEY);
      const manifest = await decryptEnvelope(encManifest, state.passcode);
      const prevSynced = state.vault && state.vault.synced_at_utc;
      state.manifest = manifest;
      if (!prevSynced || (manifest.synced_at_utc && manifest.synced_at_utc !== prevSynced)) {
        await loadSnapshot("latest");
      } else {
        state.lastRefreshAt = Date.now();
        updateNetworkBadge(false);
      }
    } catch (_) {}
  }

  async function unlockWithPasscode(passcode, persistOnDevice) {
    const errBox = $("unlockError");
    const btn = $("unlockBtn");
    errBox.classList.add("hidden");
    btn.disabled = true;
    btn.textContent = "正在验证并本地解密…";

    try {
      const [{ data: encManifest }, { data: encLatest, fromCache }] = await Promise.all([
        fetchEncryptedJson("./vault/manifest.enc.json", CACHE_MANIFEST_KEY),
        fetchEncryptedJson("./vault/latest.enc.json", CACHE_VAULT_KEY),
      ]);
      const [manifest, latest] = await Promise.all([
        decryptEnvelope(encManifest, passcode),
        decryptEnvelope(encLatest, passcode),
      ]);

      state.passcode = passcode;
      state.manifest = manifest;
      state.vault = latest;
      state.activeSnapshot = "latest";
      state.pageSize = 60;
      state.lastRefreshAt = Date.now();

      sessionStorage.setItem(SESSION_KEY, passcode);
      if (persistOnDevice) localStorage.setItem(LOCAL_KEY, passcode);
      else localStorage.removeItem(LOCAL_KEY);

      $("lockScreen").classList.add("hidden");
      $("appShell").classList.remove("hidden");
      updateNetworkBadge(fromCache);
      $("syncMeta").textContent = formatSyncHeader(latest);
      $("syncScheduleHint").textContent = latest.sync_schedule_note || "";

      renderNodes();
      renderHistorySelect();
      renderCategoryPills();
      renderPlatformPills();
      renderCards();
    } catch (err) {
      errBox.textContent = "访问口令错误或无法加载加密快照，请确认口令后重试。";
      errBox.classList.remove("hidden");
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LOCAL_KEY);
    } finally {
      btn.disabled = false;
      btn.textContent = "解密并进入情报中心";
    }
  }

  function lockApp() {
    state.passcode = "";
    state.vault = null;
    state.manifest = null;
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(LOCAL_KEY);
    $("cardsRoot").innerHTML = "";
    $("nodesGrid").innerHTML = "";
    if ($("moduleFreshnessGrid")) $("moduleFreshnessGrid").innerHTML = "";
    $("passcodeInput").value = "";
    $("appShell").classList.add("hidden");
    $("lockScreen").classList.remove("hidden");
  }

  function wireEvents() {
    $("unlockForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const pass = $("passcodeInput").value.trim();
      if (!pass) return;
      unlockWithPasscode(pass, $("rememberDevice").checked);
    });

    $("togglePassBtn").addEventListener("click", () => {
      const inp = $("passcodeInput");
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      $("togglePassBtn").textContent = show ? "隐藏" : "显示";
    });

    $("lockBtn").addEventListener("click", lockApp);

    $("refreshBtn").addEventListener("click", async () => {
      if (!state.passcode) return;
      $("refreshBtn").textContent = "同步中…";
      try {
        const { data: encManifest } = await fetchEncryptedJson("./vault/manifest.enc.json", CACHE_MANIFEST_KEY);
        state.manifest = await decryptEnvelope(encManifest, state.passcode);
        await loadSnapshot(state.activeSnapshot);
      } finally {
        $("refreshBtn").textContent = "↻ 刷新";
      }
    });

    $("historySelect").addEventListener("change", (e) => {
      state.mode = "feed";
      state.pageSize = 60;
      $("historyTabBtn").classList.remove("active");
      $("favTabBtn").classList.remove("active");
      loadSnapshot(e.target.value);
    });

    $("searchInput").addEventListener("input", (e) => {
      state.searchQuery = e.target.value || "";
      state.pageSize = 60;
      $("clearSearchBtn").classList.toggle("hidden", !state.searchQuery);
      renderCards();
    });

    $("clearSearchBtn").addEventListener("click", () => {
      state.searchQuery = "";
      state.pageSize = 60;
      $("searchInput").value = "";
      $("clearSearchBtn").classList.add("hidden");
      renderCards();
    });

    $("nodeFilter").addEventListener("change", (e) => {
      state.activeNode = e.target.value || "";
      state.pageSize = 60;
      renderCards();
    });

    $("historyTabBtn").addEventListener("click", () => {
      state.mode = state.mode === "read_history" ? "feed" : "read_history";
      state.pageSize = 60;
      $("historyTabBtn").classList.toggle("active", state.mode === "read_history");
      $("favTabBtn").classList.remove("active");
      state.activeCategory = "all";
      renderCategoryPills();
      renderPlatformPills();
      renderCards();
    });

    $("favTabBtn").addEventListener("click", () => {
      state.mode = state.mode === "favorites" ? "feed" : "favorites";
      state.pageSize = 60;
      $("favTabBtn").classList.toggle("active", state.mode === "favorites");
      $("historyTabBtn").classList.remove("active");
      state.activeCategory = "all";
      renderCategoryPills();
      renderPlatformPills();
      renderCards();
    });

    $("toggleNodesBtn").addEventListener("click", () => {
      $("nodesGrid").classList.toggle("hidden");
      if ($("moduleFreshnessGrid") && $("moduleFreshnessGrid").innerHTML) {
        $("moduleFreshnessGrid").classList.toggle("hidden");
      }
    });

    $("closeModalBtn").addEventListener("click", () => $("reportModal").classList.add("hidden"));
    $("reportModal").addEventListener("click", (e) => {
      if (e.target === $("reportModal")) $("reportModal").classList.add("hidden");
    });

    window.addEventListener("online", () => {
      updateNetworkBadge(false);
      refreshLatestSilently();
    });
    window.addEventListener("offline", () => updateNetworkBadge(true));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        refreshLatestSilently();
      }
    });

    // PWA Install Prompt
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      $("installPwaBtn").classList.remove("hidden");
    });

    $("installPwaBtn").addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      $("installPwaBtn").classList.add("hidden");
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .then((reg) => {
          if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
          reg.addEventListener("updatefound", () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener("statechange", () => {
              if (nw.state === "installed" && navigator.serviceWorker.controller) {
                nw.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => {});
    }

    // Auto-unlock only if this browser already has an active unlocked session/device token
    const saved = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(LOCAL_KEY);
    if (saved) {
      $("rememberDevice").checked = Boolean(localStorage.getItem(LOCAL_KEY));
      unlockWithPasscode(saved, Boolean(localStorage.getItem(LOCAL_KEY)));
    }
  }

  document.addEventListener("DOMContentLoaded", wireEvents);
})();
