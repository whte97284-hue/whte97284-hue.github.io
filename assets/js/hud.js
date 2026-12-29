/* ==========================================================================
   かたわれ時 — 极简浮层终端 HUD（按需懒加载，首屏 0 字节开销）
   指令（兼容拼音缩写）：
     s <词> / s <类> <词>  全站搜索 / 分类搜索（支持拼音首字母）
     ls / fl [分类]        列出全部分类或指定分类文章
     go / tz <去处>        跳转 首页 / 文库 / 画廊 / 追番 / 站外
     rand / sj             随机漫步一篇站内文章
     theme / t <昼|夜|随>  切换纸色
     login / dl · tc       指挥官登录 / 退出（JWT）
     wj [路径]             私有文件库（↑↓ 选 · Enter 进目录/探活 · 1/2 选源下载）
     ? / help / bz         指令速查
   ========================================================================== */
(function () {
  "use strict";
  if (window.KataHUD) return;

  const inSub = /\/posts\//.test(location.pathname);
  const pre = inSub ? "../" : "";
  const API_BASE = ((window.KATA_CONFIG && window.KATA_CONFIG.api) || "https://api-worker.wh1te.top").replace(/\/$/, "");
  const AUTH_KEY = "kata:auth";

  const LOCAL_ESSAYS = (window.KataAPI && window.KataAPI.LOCAL) || [
    { id: "local:tasogare", local: true, href: "/posts/tasogare", title: "誰そ彼", excerpt: "以一天之中光线的流转为线索，重看《你的名字。》里的五段时刻。", date: "2026-10-04T17:30:00", catNames: ["特辑"] },
    { id: "local:two-cities", local: true, href: "/posts/two-cities", title: "两座城的色温", excerpt: "东京与糸守，两种光线与空间密度。", date: "2026-10-04T12:15:00", catNames: ["特辑"] },
    { id: "local:kumihimo", local: true, href: "/posts/kumihimo", title: "组纽", excerpt: "结与时间。", date: "2026-10-04T20:40:00", catNames: ["特辑"] },
  ];

  const DESTS = [
    { keys: ["home", "index", "sy", "shouye", "首页", "主页", "/"], name: "首页", sub: "/", href: "/" },
    { keys: ["archive", "wk", "wenku", "文库", "归档", "全部"], name: "文库", sub: "/archive", href: "/archive" },
    { keys: ["gallery", "hl", "hualang", "画廊", "pixiv", "图"], name: "画廊", sub: "/gallery", href: "/gallery" },
    { keys: ["bangumi", "zf", "zhuifan", "追番", "番剧", "bgm"], name: "追番", sub: "/bangumi", href: "/bangumi" },
    { keys: ["github", "gh", "代码"], name: "GitHub", sub: "@whte97284-hue", href: "https://github.com/whte97284-hue", ext: true },
    { keys: ["bilibili", "b站", "bili"], name: "Bilibili", sub: "space.bilibili.com", href: "https://space.bilibili.com/551898501", ext: true },
  ];

  const HELP_ROWS = [
    { tag: "s 词", title: "全站搜索文章（支持拼音）", sub: "例：s 近况 · s richang", fill: "s " },
    { tag: "s 分类 词", title: "按分类检索关键词", sub: "例：s 日常 近况", fill: "s 日常 " },
    { tag: "ls / fl", title: "列出全部分类或分类文章", sub: "例：ls · fl 特辑", fill: "ls" },
    { tag: "go / tz", title: "直达首页 / 文库 / 画廊 / 追番", sub: "例：go 画廊 · tz zf", fill: "go " },
    { tag: "rand / sj", title: "随机漫步一篇站内文章", sub: "回车即跳转", fill: "rand", run: true },
    { tag: "t / theme", title: "切换纸色（day / night / story）", sub: "例：t 昼 · t 夜 · t 随", fill: "t " },
    { tag: "wj", title: "私有文件库（需登录）", sub: "↑↓ 浏览 · Enter 探活 · 1/2 下载", fill: "wj", run: true },
    { tag: "dl / tc", title: "登录 (login) / 退出 (logout)", sub: "指挥官权限验证", fill: "dl", run: true },
  ];

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const stripHtml = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const fmtSize = (b) => {
    const n = Number(b) || 0;
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    if (n < 1073741824) return (n / 1048576).toFixed(2) + " MB";
    return (n / 1073741824).toFixed(2) + " GB";
  };
  const extTag = (name) => {
    const m = String(name || "").match(/\.([a-z0-9]{1,4})$/i);
    return m ? m[1].toLowerCase() : "file";
  };

  /* ---------- 鉴权状态（对接 eva-proxy JWT） ---------- */
  function readAuth() {
    try {
      const a = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      if (!a || !a.token) return null;
      if (a.exp && a.exp <= Math.floor(Date.now() / 1000) + 30) { localStorage.removeItem(AUTH_KEY); return null; }
      return a;
    } catch (e) { return null; }
  }
  function saveAuth(a) { try { localStorage.setItem(AUTH_KEY, JSON.stringify(a)); } catch (e) {} }
  function clearAuth() { try { localStorage.removeItem(AUTH_KEY); } catch (e) {} }
  function authHeaders(extra = {}) {
    const a = readAuth();
    return a && a.token ? { Authorization: `Bearer ${a.token}`, ...extra } : { ...extra };
  }

  /* ---------- 零词库拼音检索：借助浏览器内置 zh-CN ICU 排序表 + 轻量 DP 音节切分 ---------- */
  const COL = typeof Intl !== "undefined" ? new Intl.Collator("zh-CN") : null;
  const PY_ALPHA = "abcdefghjklmnopqrstwxyz";
  const PY_BOUNDS = "啊芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝";
  const INIT_CACHE = new Map();
  const initOf = (ch) => {
    if (/[a-z0-9]/i.test(ch)) return ch.toLowerCase();
    if (!COL || !/[\u4e00-\u9fff]/.test(ch)) return "";
    let v = INIT_CACHE.get(ch);
    if (v !== undefined) return v;
    v = "";
    for (let i = PY_BOUNDS.length - 1; i >= 0; i--) {
      if (COL.compare(ch, PY_BOUNDS[i]) >= 0) { v = PY_ALPHA[i]; break; }
    }
    INIT_CACHE.set(ch, v);
    return v;
  };
  const indexChars = (str) => {
    const pos = [], chars = [];
    let idx = 0;
    for (const ch of String(str || "")) {
      const v = initOf(ch);
      if (v) { pos.push(idx); chars.push(v); }
      idx += ch.length;
    }
    return { inits: chars.join(""), pos };
  };
  const ZERO_FINALS = new Set("a,o,e,ai,ei,ao,ou,er,an,en,ang,eng".split(","));
  const FINALS = new Set("a,o,e,i,u,v,ai,ei,ui,ao,ou,iu,ie,ve,ue,er,an,en,in,un,vn,ang,eng,ing,ong,ia,iao,ian,iang,iong,ua,uo,uai,uan,uang,ueng".split(","));
  const INITIALS = new Set("b,p,m,f,d,t,n,l,g,k,h,j,q,x,zh,ch,sh,r,z,c,s,y,w".split(","));
  const isSyllable = (s) => ZERO_FINALS.has(s)
    || (INITIALS.has(s.slice(0, 2)) && FINALS.has(s.slice(2)))
    || (INITIALS.has(s[0]) && FINALS.has(s.slice(1)));
  function splitPinyin(str) {
    const s = String(str || "").toLowerCase();
    if (!/^[a-z]{2,}$/.test(s)) return null;
    const n = s.length, dp = Array(n + 1).fill(null);
    dp[n] = [];
    for (let i = n - 1; i >= 0; i--) {
      for (let len = Math.min(6, n - i); len >= 1; len--) {
        const sub = s.slice(i, i + len);
        if (isSyllable(sub) && dp[i + len]) {
          const cand = [sub, ...dp[i + len]];
          if (!dp[i] || cand.length < dp[i].length) dp[i] = cand;
        }
      }
    }
    return dp[0];
  }
  const pyKeys = (q) => {
    const s = String(q || "").trim().toLowerCase();
    if (!/^[a-z]+$/.test(s)) return [];
    const keys = [s];
    const seg = splitPinyin(s);
    if (seg && seg.length) {
      const k = seg.map((x) => x[0]).join("");
      if (k !== s) keys.unshift(k);
    }
    return keys;
  };
  const matchNamePy = (name, q) => {
    const ql = String(q || "").trim().toLowerCase();
    if (!ql) return true;
    if (String(name || "").toLowerCase().includes(ql)) return true;
    const idx = indexChars(name);
    return pyKeys(ql).some((k) => idx.inits.includes(k));
  };
  const shortDate = (d) => {
    const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}.${m[3]}` : "—";
  };
  const normPost = (p, catMap) => {
    if (p.local) {
      const excerpt = [p.sub, p.excerpt].filter(Boolean).join(" ");
      const titleIdx = indexChars(p.title);
      const href = p.href.startsWith("/") ? p.href : (pre + p.href.replace(/^\.\.\//, ""));
      return { ...p, excerpt, href, catNames: p.catNames || ["特辑"], titleIdx, exInits: indexChars(excerpt).inits };
    }
    const title = typeof p.title === "string" ? p.title : stripHtml(p.title && p.title.rendered);
    const excerpt = typeof p.excerpt === "string" ? p.excerpt : stripHtml(p.excerpt && p.excerpt.rendered);
    const ids = p.catIds || p.categories || [];
    const catNames = (p.catNames && p.catNames.length) ? p.catNames : ids.map((id) => catMap[id]).filter(Boolean);
    const catsFinal = catNames.length ? catNames : ["未分类"];
    return {
      id: p.id, href: `/post?id=${p.id}`, title, excerpt, date: p.date || "",
      catNames: catsFinal, titleIdx: indexChars(title), exInits: indexChars(excerpt).inits,
    };
  };

  /* ---------- 样式：保持原版极简克制设计，零多余装饰 ---------- */
  function injectStyle() {
    if (document.getElementById("kata-hud-style")) return;
    const st = document.createElement("style");
    st.id = "kata-hud-style";
    st.textContent = `
.khud{position:fixed;inset:0;z-index:160;display:grid;place-items:start center;padding:clamp(56px,13vh,140px) 16px 24px;background:color-mix(in srgb,var(--bg) 28%,rgb(6 12 30 / .28));backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;pointer-events:none;transition:opacity .22s var(--ease-out)}
.khud.is-open{opacity:1;pointer-events:auto}
.khud__box{width:min(92vw,560px);background:color-mix(in srgb,var(--bg) 94%,transparent);backdrop-filter:blur(18px) saturate(1.1);-webkit-backdrop-filter:blur(18px) saturate(1.1);color:var(--ink);border:1px solid var(--rule);border-radius:3px;box-shadow:0 28px 80px -28px rgb(6 12 30 / .38);overflow:hidden;transform:translateY(-8px) scale(.985);transition:transform .28s var(--ease-out)}
.khud.is-open .khud__box{transform:none}
.khud__bar{display:flex;align-items:center;gap:10px;padding:13px 16px;border-bottom:1px solid var(--rule)}
.khud__prompt{flex:none;color:var(--thread);font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:14px;font-weight:600;line-height:1}
.khud__in{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--ink);font-family:var(--serif);font-size:15px;letter-spacing:.04em;line-height:1.4}
.khud__in::placeholder{color:var(--ink-faint);font-size:13.5px}
.khud__esc{flex:none;font-family:var(--latin);font-size:10.5px;letter-spacing:.14em;color:var(--ink-faint);border:1px solid var(--rule);padding:2px 6px;border-radius:2px;cursor:pointer;transition:color .2s,border-color .2s}
.khud__esc:hover{color:var(--ink);border-color:var(--ink-faint)}
.khud__list{list-style:none;margin:0;padding:6px 0;max-height:min(52vh,360px);overflow-y:auto}
.khud__item{position:relative;display:grid;grid-template-columns:4.8em 1fr auto;gap:10px;align-items:baseline;padding:10px 16px;cursor:pointer;transition:background-color .16s}
.khud__item::before{content:"";position:absolute;left:0;top:7px;bottom:7px;width:2px;background:var(--thread);opacity:0;transition:opacity .16s}
.khud__item.is-act,.khud__item:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.khud__item.is-act::before{opacity:1}
.khud__tag{font-family:var(--latin);font-style:italic;font-size:12.5px;letter-spacing:.04em;color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__title{font-size:14.5px;letter-spacing:.05em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__title mark{background:none;color:var(--thread);font-weight:600;border-bottom:1px solid color-mix(in srgb,var(--thread) 48%,transparent)}
.khud__sub{font-size:11.5px;letter-spacing:.12em;color:var(--ink-faint);white-space:nowrap;max-width:13em;overflow:hidden;text-overflow:ellipsis}
.khud__empty{padding:24px 16px;text-align:center;font-size:13px;letter-spacing:.12em;color:var(--ink-faint)}
.khud__foot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 16px;border-top:1px solid var(--rule);font-size:11px;letter-spacing:.1em;color:var(--ink-faint)}
.khud__hints{display:flex;gap:10px;flex-wrap:wrap}
.khud__hints code{font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:10.5px;color:var(--ink-soft)}
@media (max-width:560px){.khud{padding-top:14px}.khud__hints{display:none}.khud__item{grid-template-columns:4.2em 1fr auto;padding:11px 14px}}
`;
    document.head.appendChild(st);
  }

  /* ---------- 数据索引：优先零延迟读本地缓存，后台静默补全 ---------- */
  let posts = [], cats = [], catMap = {}, loadedFull = false, loadingP = null;

  function hydrateFromCache() {
    const A = window.KataAPI;
    let rawCats = A && A.peekCategories ? A.peekCategories() : null;
    let rawPosts = A && A.peekPosts ? (A.peekPosts({ perPage: 100, lite: true }) || A.peekPosts({ perPage: 12 }) || A.peekPosts({ perPage: 7 })) : null;
    if (!rawCats || !rawPosts) {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith("kata:api:")) continue;
          if (!rawCats && k.includes("/blog/categories")) rawCats = (JSON.parse(localStorage.getItem(k)) || {}).data;
          if (!rawPosts && k.includes("/blog/posts") && !k.includes("search=")) {
            const d = (JSON.parse(localStorage.getItem(k)) || {}).data;
            if (Array.isArray(d) && d.length) rawPosts = d;
          }
        }
      } catch (e) {}
    }
    if (Array.isArray(rawCats)) {
      cats = rawCats.filter((c) => c.count > 0).map((c) => ({ id: c.id, name: stripHtml(c.name), count: c.count }));
      catMap = Object.fromEntries(cats.map((c) => [c.id, c.name]));
    }
    const localList = LOCAL_ESSAYS.map((p) => normPost(p, catMap));
    const wpList = Array.isArray(rawPosts) ? rawPosts.map((p) => normPost(p, catMap)) : [];
    const seen = new Set();
    posts = [...wpList, ...localList].filter((p) => { if (seen.has(p.id)) return false; seen.add(p.id); return true; });
    posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  async function ensureIndex() {
    if (loadedFull) return;
    if (loadingP) return loadingP;
    loadingP = (async () => {
      try {
        const A = window.KataAPI;
        let wpCats, wpPosts;
        if (A && A.posts && A.categories) {
          [wpCats, wpPosts] = await Promise.all([A.categories(), A.posts({ perPage: 100, lite: true })]);
        } else {
          const [rc, rp] = await Promise.all([
            fetch(`${API_BASE}/blog/categories?per_page=50&hide_empty=true&_fields=id,name,count`).then((r) => r.json()),
            fetch(`${API_BASE}/blog/posts?per_page=100&_fields=id,slug,date,title,excerpt,categories`).then((r) => r.json()),
          ]);
          wpCats = rc; wpPosts = rp;
        }
        if (Array.isArray(wpCats)) {
          cats = wpCats.filter((c) => c.count > 0).map((c) => ({ id: c.id, name: stripHtml(c.name), count: c.count }));
          catMap = Object.fromEntries(cats.map((c) => [c.id, c.name]));
        }
        const localList = LOCAL_ESSAYS.map((p) => normPost(p, catMap));
        const wpList = Array.isArray(wpPosts) ? wpPosts.map((p) => normPost(p, catMap)) : [];
        const seen = new Set();
        posts = [...wpList, ...localList].filter((p) => { if (seen.has(p.id)) return false; seen.add(p.id); return true; });
        posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
        loadedFull = true;
      } catch (e) {}
      loadingP = null;
    })();
    return loadingP;
  }

  /* ---------- DOM 与交互 ---------- */
  let root, promptEl, input, listEl, statusEl;
  let rows = [], active = 0, isOpen = false, remoteTimer = 0, remoteSeq = 0;

  // 轻量交互态：normal | auth | vault | file（全部共用同一个输入框与列表）
  let mode = "normal";
  let authTarget = null; // 登录成功后跳转的目标（例如 "wj"）
  let authBusy = false;
  const vault = {
    prefix: "",
    dirs: [],
    files: [],
    selected: null,
    probe: null,
  };

  function setMode(next) {
    mode = next;
    if (!input || !promptEl) return;
    if (next === "auth") {
      promptEl.textContent = "key>";
      input.type = "password";
      input.value = "";
      input.placeholder = "输入 Wh1te 暗号键后回车登录（Esc 取消）";
    } else if (next === "vault") {
      promptEl.textContent = vault.prefix ? `wj/${vault.prefix.replace(/\/$/, "")}>` : "wj>";
      input.type = "text";
      input.value = "";
      input.placeholder = "输入名称或拼音筛选 · ↑↓ 选 · Enter 进目录 · ← 上级";
    } else if (next === "file") {
      promptEl.textContent = "1/2>";
      input.type = "text";
      input.value = "";
      input.placeholder = "按 1 (R2) 或 2 (上海OSS) 下载 · r 重测 · ← 返回";
    } else {
      promptEl.textContent = ">";
      input.type = "text";
      input.placeholder = "s 关键词 · wj 文件 · dl 登录 · ls · go · t 纸色 · ?";
    }
  }

  function exitSubMode() {
    setMode("normal");
    input.value = "";
    try { sessionStorage.removeItem("kata:hud:q"); } catch (e) {}
    evaluate("");
  }

  /* ---------- 极简 CLI 登录（复用同一输入栏） ---------- */
  function startAuth(afterAction) {
    authTarget = afterAction || null;
    setMode("auth");
    render([{
      tag: "auth",
      title: "Pilot ID: Wh1te · 在上方输入暗号键并回车",
      sub: "POST /auth",
      action: submitAuth,
    }], "输入密码回车验证 · Esc 返回", "");
    requestAnimationFrame(() => input.focus());
  }

  async function submitAuth() {
    if (authBusy) return;
    const key = input.value;
    if (!key) { statusEl.textContent = "请输入暗号键"; return; }
    authBusy = true;
    statusEl.textContent = "正在验证…";
    try {
      const res = await fetch(`${API_BASE}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "Wh1te", key }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.token) {
        input.value = "";
        statusEl.textContent = data.message || `认证失败 (${res.status})`;
        return;
      }
      saveAuth({ token: data.token, exp: data.exp || 0, user: data.user || { id: "Wh1te" } });
      input.value = "";
      const next = authTarget;
      authTarget = null;
      if (next && next.type === "wj") {
        loadVault(next.prefix || "");
      } else {
        setMode("normal");
        render([
          { tag: "ok", title: data.message || "已登录 Wh1te", sub: "JWT 7天", action: () => loadVault("") },
          { tag: "wj", title: "打开私有文件库", sub: "Cloudflare R2 + 上海 OSS", action: () => loadVault("") },
        ], "已登录 · 回车进入 wj 或继续输入指令", "");
      }
    } catch (e) {
      statusEl.textContent = "网络异常，无法连接认证节点";
    } finally {
      authBusy = false;
    }
  }

  /* ---------- 极简 CLI 文件库 wj（完全复用原生列表） ---------- */
  async function loadVault(prefix) {
    if (!readAuth()) { startAuth({ type: "wj", prefix: prefix || "" }); return; }
    const norm = String(prefix || "").replace(/^\/+/, "");
    vault.prefix = norm && !norm.endsWith("/") ? norm + "/" : norm;
    vault.selected = null;
    setMode("vault");
    render([], `正在读取 /${vault.prefix}…`, "");
    try {
      const res = await fetch(`${API_BASE}/vault/list?prefix=${encodeURIComponent(vault.prefix)}`, { headers: authHeaders() });
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        render([], data.message || `读取失败 (${res.status})`, "");
        return;
      }
      vault.dirs = Array.isArray(data.dirs) ? data.dirs : [];
      vault.files = Array.isArray(data.files) ? data.files : [];
      renderVaultList("");
    } catch (e) {
      render([], "无法连接到私有文件节点", "");
    }
  }

  function renderVaultList(q) {
    const list = [];
    if (vault.prefix && !q) {
      const parent = vault.prefix.replace(/[^/]+\/$/, "");
      list.push({ tag: "..", title: "返回上级目录", sub: parent ? `/${parent}` : "/", action: () => loadVault(parent) });
    }
    vault.dirs.filter((d) => matchNamePy(d.name, q)).forEach((d) => {
      list.push({ tag: "dir", title: d.name + "/", titleIdx: indexChars(d.name), sub: "目录", action: () => loadVault(d.prefix) });
    });
    vault.files.filter((f) => matchNamePy(f.name, q)).forEach((f) => {
      list.push({ tag: extTag(f.name), title: f.name, titleIdx: indexChars(f.name), sub: fmtSize(f.size), action: () => probeFile(f) });
    });
    const stat = `/${vault.prefix} · ${vault.dirs.length} 目录 ${vault.files.length} 文件 · ← 上级 · Esc 退出`;
    render(list, stat, q);
  }

  async function probeFile(file) {
    vault.selected = file;
    vault.probe = {
      r2: { ok: false, pending: true, sub: "探活中…" },
      oss: { ok: false, pending: true, sub: "探活中…" },
    };
    setMode("file");
    renderFileRows(`正在探活 ${file.name}…`);

    const t0 = performance.now();
    try {
      const res = await fetch(`${API_BASE}/vault/probe`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: file.key }),
      });
      const r2Ms = Math.round(performance.now() - t0);
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        vault.probe.r2 = { ok: false, pending: false, sub: `探活失败 (${res.status})` };
        vault.probe.oss = { ok: false, pending: false, sub: "未探活" };
        if (mode === "file") renderFileRows("探活失败 · 按 r 重试或 ← 返回");
        return;
      }

      vault.probe.r2 = data.r2 && data.r2.available
        ? { ok: true, pending: false, sub: `${r2Ms} ms · ${data.colo || "APAC"}` }
        : { ok: false, pending: false, sub: "不存在" };

      if (!data.oss || !data.oss.configured || !data.oss.probeUrl) {
        vault.probe.oss = { ok: false, pending: false, sub: "未配置私有 OSS" };
        if (mode === "file") renderFileRows(`${file.name} (${fmtSize(file.size)}) · 按 1 或 2 下载`);
        return;
      }

      vault.probe.oss = { ok: false, pending: true, sub: "直连测速中…" };
      if (mode === "file") renderFileRows(`源 1 就绪 · 正在直连上海 OSS 探活…`);

      const t1 = performance.now();
      try {
        const oRes = await fetch(data.oss.probeUrl, { method: "HEAD", mode: "cors" });
        const ossMs = Math.round(performance.now() - t1);
        vault.probe.oss = oRes.ok
          ? { ok: true, pending: false, sub: `${ossMs} ms · 上海直连` }
          : { ok: false, pending: false, sub: oRes.status === 404 ? "OSS 无此文件" : `HTTP ${oRes.status}` };
      } catch (oe) {
        vault.probe.oss = { ok: false, pending: false, sub: "直连失败" };
      }
      if (mode === "file") renderFileRows(`${file.name} (${fmtSize(file.size)}) · 按 1 或 2 下载`);
    } catch (e) {
      vault.probe.r2 = { ok: false, pending: false, sub: "网络错误" };
      vault.probe.oss = { ok: false, pending: false, sub: "未探活" };
      if (mode === "file") renderFileRows("网络异常 · 按 r 重试或 ← 返回");
    }
  }

  function renderFileRows(stat) {
    const f = vault.selected;
    if (!f) return;
    const p = vault.probe;
    render([
      { tag: "1 · R2", title: `${f.name}（Cloudflare R2 免费层）`, sub: p.r2.sub, action: () => downloadFile("r2") },
      { tag: "2 · OSS", title: `${f.name}（阿里云上海 OSS 急用）`, sub: p.oss.sub, action: () => downloadFile("oss") },
      { tag: "r", title: "重新探活", sub: "刷新双源延迟", action: () => probeFile(f) },
      { tag: "..", title: "返回目录", sub: `/${vault.prefix}`, action: () => { setMode("vault"); renderVaultList(""); } },
    ], stat, "");
  }

  async function downloadFile(source) {
    const f = vault.selected;
    if (!f) return;
    const info = vault.probe && vault.probe[source];
    if (info && !info.pending && !info.ok) {
      statusEl.textContent = source === "oss" ? "源 2 不可用（尚未配置私有上海 OSS）" : "源 1 不可用";
      return;
    }
    statusEl.textContent = `正在签发 ${source === "oss" ? "上海 OSS" : "R2"} 下载链接…`;
    try {
      const res = await fetch(`${API_BASE}/vault/ticket`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: f.key, source }),
      });
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.url) {
        statusEl.textContent = data.message || `签发失败 (${res.status})`;
        return;
      }
      statusEl.textContent = `已触发下载 · ${source === "oss" ? "上海 OSS" : "Cloudflare R2"}`;
      const a = document.createElement("a");
      a.href = data.url;
      a.download = f.name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      statusEl.textContent = "签发失败，请重试";
    }
  }

  function build() {
    if (root) return;
    injectStyle();
    root = document.createElement("div");
    root.className = "khud";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "快捷终端");
    root.innerHTML = `
      <div class="khud__box">
        <div class="khud__bar">
          <span class="khud__prompt" aria-hidden="true">&gt;</span>
          <input class="khud__in" type="text" autocomplete="off" spellcheck="false" placeholder="s 关键词 · wj 文件 · dl 登录 · ls · go · t 纸色 · ?">
          <button type="button" class="khud__esc" aria-label="关闭">ESC</button>
        </div>
        <ul class="khud__list" role="listbox"></ul>
        <div class="khud__foot">
          <span class="khud__stat"></span>
          <span class="khud__hints"><code>&#96; 开关</code><code>s 词</code><code>wj</code><code>dl</code><code>ls</code><code>go</code><code>?</code></span>
        </div>
      </div>`;
    document.body.appendChild(root);
    promptEl = root.querySelector(".khud__prompt");
    input = root.querySelector(".khud__in");
    listEl = root.querySelector(".khud__list");
    statusEl = root.querySelector(".khud__stat");

    try {
      const saved = sessionStorage.getItem("kata:hud:q");
      if (saved) input.value = saved;
    } catch (e) {}
    root.addEventListener("mousedown", (e) => { if (e.target === root) close(); });
    root.querySelector(".khud__esc").addEventListener("click", close);

    input.addEventListener("input", () => {
      if (mode === "auth") return;
      if (mode === "vault") { renderVaultList(input.value.trim()); return; }
      if (mode === "file") {
        const v = input.value.trim().toLowerCase();
        if (v === "1") { input.value = ""; downloadFile("r2"); return; }
        if (v === "2") { input.value = ""; downloadFile("oss"); return; }
        if (v === "r") { input.value = ""; probeFile(vault.selected); return; }
        if (v === ".." || v === "q") { input.value = ""; setMode("vault"); renderVaultList(""); return; }
        return;
      }
      try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
      evaluate(input.value);
    });

    input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (mode === "file") { setMode("vault"); renderVaultList(""); return; }
        if (mode === "vault" || mode === "auth") { exitSubMode(); return; }
        close();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        exitSubMode();
        return;
      }
      if (mode === "auth") {
        if (e.key === "Enter") { e.preventDefault(); submitAuth(); }
        return;
      }
      if (mode === "file") {
        if (e.key === "ArrowLeft" || (e.key === "Backspace" && !input.value)) {
          e.preventDefault(); setMode("vault"); renderVaultList(""); return;
        }
      }
      if (mode === "vault") {
        if (e.key === "ArrowLeft" || (e.key === "Backspace" && !input.value)) {
          e.preventDefault();
          if (vault.prefix) loadVault(vault.prefix.replace(/[^/]+\/$/, ""));
          else exitSubMode();
          return;
        }
        if (e.key === "ArrowRight" && !input.value) {
          e.preventDefault();
          if (rows[active]) runRow(rows[active]);
          return;
        }
      }
      if (e.key === "ArrowDown") { e.preventDefault(); if (rows.length) select((active + 1) % rows.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); if (rows.length) select((active - 1 + rows.length) % rows.length); return; }
      if (e.key === "Enter") { e.preventDefault(); if (rows[active]) runRow(rows[active]); }
    });

    listEl.addEventListener("click", (e) => {
      const li = e.target.closest(".khud__item");
      if (!li) return;
      const r = rows[+li.dataset.i];
      if (r) { runRow(r); input.focus(); }
    });
  }

  function select(i) {
    active = i;
    const items = listEl.querySelectorAll(".khud__item");
    items.forEach((el, j) => {
      el.classList.toggle("is-act", j === i);
      el.setAttribute("aria-selected", String(j === i));
    });
    if (items[i]) items[i].scrollIntoView({ block: "nearest" });
  }

  function hl(text, q, titleIdx) {
    const str = String(text || "");
    if (!q) return esc(str);
    const safe = esc(str);
    const re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    const lit = safe.replace(re, "<mark>$1</mark>");
    if (lit !== safe) return lit;
    if (titleIdx && /^[a-z]+$/i.test(q.trim())) {
      for (const k of pyKeys(q)) {
        const at = titleIdx.inits.indexOf(k);
        if (at !== -1 && k.length >= 2) {
          const from = titleIdx.pos[at], to = titleIdx.pos[at + k.length - 1] + 1;
          return esc(str.slice(0, from)) + "<mark>" + esc(str.slice(from, to)) + "</mark>" + esc(str.slice(to));
        }
      }
    }
    return safe;
  }

  function render(items, stat, q) {
    rows = items;
    active = 0;
    statusEl.textContent = stat || "";
    if (!items.length) {
      listEl.innerHTML = `<li class="khud__empty">${mode === "vault" ? "此目录暂无匹配项" : "无匹配结果 · 试试 <code>?</code> 查看指令"}</li>`;
      return;
    }
    listEl.innerHTML = items.map((r, i) => `
      <li class="khud__item${i === 0 ? " is-act" : ""}" role="option" aria-selected="${i === 0}" data-i="${i}">
        <span class="khud__tag">${esc(r.tag)}</span>
        <span class="khud__title">${r.rawTitle ? r.rawTitle : hl(r.title, q, r.titleIdx)}</span>
        <span class="khud__sub">${esc(r.sub || "")}</span>
      </li>`).join("");
  }

  function setTheme(m) {
    const map = { day: "day", "昼": "day", zhou: "day", light: "day", night: "night", "夜": "night", ye: "night", dark: "night", story: "story", "随": "story", sui: "story", "随时段": "story", "随叙事": "story", auto: "story" };
    const v = map[(m || "").toLowerCase()];
    if (!v) return false;
    try { localStorage.setItem("kata:theme", v); } catch (e) {}
    if (v === "story") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = v;
    document.querySelectorAll('.seg[data-pref="theme"] button').forEach((b) => b.setAttribute("aria-pressed", String(b.value === v)));
    return v;
  }

  function runRow(r) {
    if (r.action) { r.action(); return; }
    if (r.fill != null) {
      input.value = r.fill;
      try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
      input.focus();
      evaluate(input.value);
      if (r.run && rows[0]) runRow(rows[0]);
      return;
    }
    if (r.href) {
      close();
      if (r.ext) window.open(r.href, "_blank", "noopener,noreferrer");
      else location.href = r.href;
    }
  }

  function allCatNames() {
    const set = new Set(["特辑"]);
    cats.forEach((c) => set.add(c.name));
    posts.forEach((p) => (p.catNames || []).forEach((n) => set.add(n)));
    return [...set];
  }

  function matchCategory(token) {
    if (!token) return null;
    const t = token.toLowerCase();
    const names = allCatNames();
    const direct = names.find((n) => n.toLowerCase() === t) || names.find((n) => n.toLowerCase().startsWith(t));
    if (direct) return direct;
    const keys = pyKeys(t);
    if (!keys.length) return null;
    return names.find((n) => {
      const ni = indexChars(n).inits;
      return keys.some((k) => ni === k || (k.length >= 2 && ni.startsWith(k)));
    }) || null;
  }

  function filterPosts(catName, q) {
    const ql = (q || "").toLowerCase();
    const keys = ql ? pyKeys(ql) : [];
    return posts.filter((p) => {
      if (catName && !(p.catNames || []).some((c) => c.toLowerCase() === catName.toLowerCase())) return false;
      if (!ql) return true;
      if ((p.title || "").toLowerCase().includes(ql)
        || (p.excerpt || "").toLowerCase().includes(ql)
        || (p.href || "").toLowerCase().includes(ql)
        || (p.catNames || []).some((c) => c.toLowerCase().includes(ql))) return true;
      if (keys.length) {
        return keys.some((k) => (p.titleIdx && p.titleIdx.inits.includes(k)) || (p.exInits && p.exInits.includes(k)));
      }
      return false;
    });
  }

  function postRow(p) {
    return { tag: shortDate(p.date), title: p.title, titleIdx: p.titleIdx, sub: (p.catNames || []).join(" · "), href: p.href };
  }

  function scheduleRemoteSearch(catName, q) {
    clearTimeout(remoteTimer);
    if (!q || q.length < 2) return;
    const seq = ++remoteSeq;
    remoteTimer = setTimeout(async () => {
      try {
        const A = window.KataAPI;
        const catObj = catName ? cats.find((c) => c.name.toLowerCase() === catName.toLowerCase()) : null;
        const list = A && A.posts
          ? await A.posts({ search: q, category: catObj ? catObj.id : undefined, perPage: 20, lite: true })
          : await fetch(`${API_BASE}/blog/posts?search=${encodeURIComponent(q)}&per_page=20&_fields=id,slug,date,title,excerpt,categories${catObj ? "&categories=" + catObj.id : ""}`).then((r) => r.json());
        if (seq !== remoteSeq || !isOpen || mode !== "normal" || !Array.isArray(list) || !list.length) return;
        const extra = list.map((p) => normPost(p, catMap));
        const have = new Set(rows.map((r) => r.href));
        const merged = [...rows];
        extra.forEach((p) => { if (!have.has(p.href)) { have.add(p.href); merged.push(postRow(p)); } });
        if (merged.length !== rows.length) render(merged.slice(0, 12), `命中 ${merged.length} 篇（含正文）`, q);
      } catch (e) {}
    }, 280);
  }

  function evaluate(raw) {
    clearTimeout(remoteTimer);
    const s = (raw || "").trim();
    if (!s) {
      const recent = posts.slice(0, 5).map(postRow);
      const auth = readAuth();
      const suffix = auth ? ` · 已登录 ${auth.user && auth.user.id || "Wh1te"}` : "";
      render(recent, posts.length ? `最近 ${posts.length} 篇${suffix}` : "加载索引中…", "");
      return;
    }
    const parts = s.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    // 1. 帮助
    if (cmd === "?" || cmd === "help" || cmd === "h" || cmd === "bz" || cmd === "bangzhu") {
      render(HELP_ROWS.map((h) => ({ tag: h.tag, title: h.title, sub: h.sub, fill: h.fill, run: h.run })), "指令速查 · 回车填入或执行", "");
      return;
    }

    // 2. 登录 / 退出
    if (cmd === "login" || cmd === "dl" || cmd === "denglu" || cmd === "su") {
      const cur = readAuth();
      render([{
        tag: "auth",
        title: cur ? `重新登录（当前：${cur.user && cur.user.id || "Wh1te"}）` : "指挥官登录（Wh1te）",
        sub: "回车输入密码",
        action: () => startAuth(null),
      }], "回车输入暗号键", "");
      return;
    }
    if (cmd === "logout" || cmd === "tc" || cmd === "tuichu") {
      const cur = readAuth();
      render([{
        tag: "auth",
        title: cur ? `退出登录（${cur.user && cur.user.id || "Wh1te"}）` : "当前未登录",
        sub: "清除本地 JWT",
        action: () => { clearAuth(); exitSubMode(); },
      }], "回车退出登录", "");
      return;
    }

    // 3. 私有文件库 wj
    if (cmd === "wj" || cmd === "wenjian" || cmd === "vault" || cmd === "f") {
      const target = args.join("/");
      const authed = !!readAuth();
      render([{
        tag: authed ? "R2" : "lock",
        title: authed ? `打开私有文件库 ${target ? "/" + target : "/"}` : "私有文件库已锁定 · 回车登录后打开",
        sub: authed ? "R2 + 上海 OSS" : "需指挥官权限",
        action: () => loadVault(target),
      }], authed ? "回车浏览目录" : "回车登录解锁", "");
      return;
    }

    // 4. 主题切换
    if (cmd === "theme" || cmd === "zhuti" || cmd === "zt" || cmd === "t") {
      const arg = args[0] || "";
      const opts = [
        { tag: "theme", title: "昼 · 日间暖纸", sub: "day", action: () => { setTheme("day"); close(); } },
        { tag: "theme", title: "夜 · 深夜靛蓝", sub: "night", action: () => { setTheme("night"); close(); } },
        { tag: "theme", title: "随时段 · 自动流转", sub: "story", action: () => { setTheme("story"); close(); } },
      ];
      const al = arg.toLowerCase();
      const matched = al ? opts.filter((o) => o.sub.startsWith(al) || o.title.includes(arg)) : opts;
      render(matched.length ? matched : opts, "回车切换纸色", "");
      return;
    }

    // 5. 随机漫步
    if (cmd === "rand" || cmd === "random" || cmd === "sj" || cmd === "suiji") {
      render([{
        tag: "rand", title: "随机打开一篇站内文章", sub: `共 ${posts.length} 篇可选`,
        action: () => {
          if (!posts.length) return;
          const pick = posts[Math.floor(Math.random() * posts.length)];
          close();
          location.href = pick.href;
        },
      }], "回车立即跳转", "");
      return;
    }

    // 6. 站内/站外直达
    if (cmd === "go" || cmd === "cd" || cmd === "open" || cmd === "tz" || cmd === "tiaozhuan") {
      const q = args.join(" ").toLowerCase();
      const matched = DESTS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q) || d.keys.some((k) => k.includes(q)));
      render(matched.map((d) => ({ tag: d.ext ? "ext" : "page", title: d.name, sub: d.sub, href: d.href, ext: d.ext })), `直达 ${matched.length} 处`, q);
      return;
    }

    // 7. 列表：ls / fl 或 ls <分类>
    if (cmd === "ls" || cmd === "fl" || cmd === "fenlei" || cmd === "cat") {
      const target = args.join(" ");
      if (!target) {
        const counts = {};
        posts.forEach((p) => (p.catNames || []).forEach((c) => { counts[c] = (counts[c] || 0) + 1; }));
        const list = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({
          tag: `${n} 篇`, title: name, sub: `s ${name} `, fill: `s ${name} `,
        }));
        render(list, `共 ${list.length} 个分类 · 回车进入分类搜索`, "");
        return;
      }
      const cat = matchCategory(target);
      const list = filterPosts(cat || target, "").slice(0, 12).map(postRow);
      render(list, cat ? `分类「${cat}」· ${list.length} 篇` : `未找到分类「${target}」`, "");
      return;
    }

    // 8. 搜索：s <关键词> 或 s <分类> <关键词>，或直接输入文字
    let tokens = (cmd === "s" || cmd === "ss" || cmd === "search" || cmd === "find") ? args : parts;
    let catName = null;
    if (tokens.length >= 2) {
      const maybeCat = matchCategory(tokens[0]);
      if (maybeCat) { catName = maybeCat; tokens = tokens.slice(1); }
    } else if (tokens.length === 1 && (cmd === "s" || cmd === "ss" || cmd === "search" || cmd === "find")) {
      const exactCat = allCatNames().find((n) => n.toLowerCase() === tokens[0].toLowerCase());
      if (exactCat) { catName = exactCat; tokens = []; }
    }
    const q = tokens.join(" ");
    const hits = filterPosts(catName, q);
    const stat = catName
      ? (q ? `分类「${catName}」检索「${q}」· ${hits.length} 篇` : `分类「${catName}」· ${hits.length} 篇`)
      : (q ? `检索「${q}」· ${hits.length} 篇` : `共 ${hits.length} 篇`);
    render(hits.slice(0, 12).map(postRow), stat, q);
    if (q) scheduleRemoteSearch(catName, q);
  }

  function open(prefill) {
    build();
    hydrateFromCache();
    isOpen = true;
    root.classList.add("is-open");
    if (typeof prefill === "string") {
      setMode("normal");
      input.value = prefill;
      evaluate(prefill);
    } else if (mode === "vault") {
      renderVaultList(input.value.trim());
    } else if (mode === "file") {
      renderFileRows(`${vault.selected ? vault.selected.name : ""} · 按 1 或 2 下载`);
    } else if (mode === "auth") {
      startAuth(authTarget);
    } else {
      evaluate(input.value);
    }
    requestAnimationFrame(() => {
      input.focus();
      if (input.type === "text") input.setSelectionRange(input.value.length, input.value.length);
    });
    ensureIndex().then(() => { if (isOpen && mode === "normal") evaluate(input.value); });
  }

  function close() {
    if (!root || !isOpen) return;
    isOpen = false;
    clearTimeout(remoteTimer);
    if (mode === "auth") { input.value = ""; setMode("normal"); }
    if (mode === "normal") {
      try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
    }
    input.blur();
    root.classList.remove("is-open");
  }

  window.KataHUD = { open, close, toggle: () => (isOpen ? close() : open()) };
})();
