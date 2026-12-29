/* ==========================================================================
   かたわれ時 — 毛玻璃现代终端 HUD v2.0（按需懒加载，首屏 0 字节开销）
   视觉：CachyOS / Kitty 毛玻璃半透终端 + 渐变代码大字 W + Powerline 提示符与回车徽章
   指令（兼容完整词与拼音缩写）：
     login / dl          指挥官登录（复用 eva-proxy 加固 JWT）
     logout / tc         退出登录
     wj [路径]           私有文件库（↑↓ 导航 · Enter/→ 进目录或选源 · ←/Backspace 上级）
     s <词> / s <类> <词> 全站文章搜索（支持零词库拼音与首字母检索）
     ls / fl [分类]      列出全部分类或指定分类文章
     go / tz <去处>      站内 / 站外直达
     rand / sj           随机漫步一篇站内文章
     theme / t <昼|夜|随> 切换纸色
     fetch / w           回到系统信息欢迎面板
     ? / help / bz       指令速查
   ========================================================================== */
(function () {
  "use strict";
  if (window.KataHUD) return;

  const inSub = /\/posts\//.test(location.pathname);
  const pre = inSub ? "../" : "";
  const API_BASE = ((window.KATA_CONFIG && window.KATA_CONFIG.api) || "https://api-worker.wh1te.top").replace(/\/$/, "");
  const AUTH_STORE_KEY = "kata:auth";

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
    { keys: ["bilibili", "b站", "bili", "bz"], name: "Bilibili", sub: "space.bilibili.com", href: "https://space.bilibili.com/551898501", ext: true },
  ];

  const ASCII_W = [
    ":++++:              .::.              :++++:",
    ":*++++:            :++++:            :++++*:",
    " :*++++:          :++**++:          :++++*:",
    "  :*++++:        :++*==*++:        :++++*:",
    "   .=++++:      :++*:  :*++:      :++++=.",
    "    .=++++:    :++*:    :*++:    :++++=.",
    "     .-++++:  :++*:      :*++:  :++++-.",
    "      .-++++::++*:        :*++::++++-.",
    "       .-++++++*:          :*++++++-.",
    "        .:++++*:            :*++++:.",
    "         .:+++:              :+++:.",
    "          .::.                .::.",
  ].join("\n");

  const SWATCHES = ["#2a4338", "#8f3830", "#70943e", "#db9d5d", "#426ea0", "#9e84a6", "#7fb3d5", "#f3eee3"];

  const HELP_ROWS = [
    { tag: "wj", title: "私有文件库（需登录）", sub: "↑↓ 浏览 · Enter 进目录 · 1/2 切源下载", fill: "wj", run: true },
    { tag: "login / dl", title: "指挥官登录 / 退出 (tc)", sub: "接入 eva-proxy 加固 JWT", fill: "login", run: true },
    { tag: "s 词", title: "全站检索（支持拼音）", sub: "例：s richang xiezhen", fill: "s " },
    { tag: "ls / fl", title: "列出全部分类或分类文章", sub: "例：ls · fl 特辑", fill: "ls", run: true },
    { tag: "go / tz", title: "站内与站外直达", sub: "例：go hl · tz 追番", fill: "go " },
    { tag: "rand / sj", title: "随机漫步一篇站内文章", sub: "回车立即跳转", fill: "rand", run: true },
    { tag: "t / theme", title: "切换纸色（昼 / 夜 / 随）", sub: "例：t 夜 · t day", fill: "t " },
    { tag: "w / fetch", title: "系统信息面板", sub: "显示实时状态与色卡", fill: "", run: true },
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
  const fmtTime = (d = new Date()) => [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, "0")).join(":");
  const extTag = (name) => {
    const m = String(name || "").match(/\.([a-z0-9]{1,5})$/i);
    return m ? m[1].toUpperCase() : "FILE";
  };

  /* ---------- 零词库拼音检索：浏览器内置 zh-CN ICU 排序表 + 轻量 DP 音节切分 ---------- */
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

  /* ---------- 鉴权状态（对接 eva-proxy v9.4 JWT） ---------- */
  function readAuth() {
    try {
      const raw = JSON.parse(localStorage.getItem(AUTH_STORE_KEY) || "null");
      if (!raw || !raw.token) return null;
      if (raw.exp && raw.exp <= Math.floor(Date.now() / 1000) + 30) {
        localStorage.removeItem(AUTH_STORE_KEY);
        return null;
      }
      return raw;
    } catch (e) { return null; }
  }
  function saveAuth(data) {
    try { localStorage.setItem(AUTH_STORE_KEY, JSON.stringify(data)); } catch (e) {}
  }
  function clearAuth() {
    try { localStorage.removeItem(AUTH_STORE_KEY); } catch (e) {}
  }
  function authHeaders(extra = {}) {
    const a = readAuth();
    return a && a.token ? { Authorization: `Bearer ${a.token}`, ...extra } : { ...extra };
  }

  /* ---------- 博客数据索引（零延迟缓存 + 静默补全） ---------- */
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

  /* ---------- 样式注入：CachyOS / Kitty 风格毛玻璃终端 + 流畅微动效 ---------- */
  function injectStyle() {
    if (document.getElementById("kata-hud-style")) return;
    const st = document.createElement("style");
    st.id = "kata-hud-style";
    st.textContent = `
.khud{position:fixed;inset:0;z-index:160;display:grid;place-items:start center;padding:clamp(40px,10vh,110px) 14px 24px;background:radial-gradient(circle at 50% 20%,rgba(12,20,38,.42),rgba(4,7,15,.66));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .24s cubic-bezier(.22,1,.36,1);font-family:var(--mono,ui-monospace,"Cascadia Mono","JetBrains Mono",Consolas,monospace)}
.khud.is-open{opacity:1;pointer-events:auto}
.khud__box{position:relative;width:min(94vw,690px);color:#e6edf7;background:linear-gradient(155deg,rgba(14,20,34,.76),rgba(10,15,26,.82));backdrop-filter:blur(26px) saturate(1.32);-webkit-backdrop-filter:blur(26px) saturate(1.32);border:1px solid rgba(255,255,255,.13);border-radius:11px;box-shadow:0 34px 90px -24px rgba(2,6,18,.78),inset 0 1px 0 rgba(255,255,255,.14),inset 0 0 0 1px rgba(127,179,213,.05);overflow:hidden;transform:translateY(-10px) scale(.975);transition:transform .3s cubic-bezier(.22,1,.36,1)}
.khud.is-open .khud__box{transform:none}
.khud__box::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(600px 200px at 18% 0%,rgba(127,179,213,.11),transparent 70%),radial-gradient(500px 220px at 88% 100%,rgba(217,99,90,.09),transparent 70%)}

.khud__top{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px 8px;border-bottom:1px solid rgba(255,255,255,.07);font-size:12px;color:#93a5be}
.khud__cmdEcho{display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.khud__cmdEcho b{color:#7fb3d5;font-weight:600}
.khud__topRight{display:flex;align-items:center;gap:8px;flex:none}
.khud__badge{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;letter-spacing:.04em;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09);color:#9aa8be;transition:all .25s}
.khud__badge i{width:6px;height:6px;border-radius:50%;background:#6b7a94;box-shadow:0 0 0 2px rgba(107,122,148,.22)}
.khud__badge.is-authed{color:#b7f0d2;border-color:rgba(106,214,158,.32);background:rgba(106,214,158,.1)}
.khud__badge.is-authed i{background:#6ad69e;box-shadow:0 0 8px rgba(106,214,158,.8)}
.khud__esc{font:inherit;font-size:10.5px;letter-spacing:.12em;color:#8a9ab3;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.11);padding:2px 7px;border-radius:5px;cursor:pointer;transition:color .2s,border-color .2s,background .2s}
.khud__esc:hover{color:#fff;border-color:rgba(255,255,255,.28);background:rgba(255,255,255,.1)}

.khud__body{position:relative;min-height:248px;max-height:min(58vh,420px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.16) transparent}
.khud__body.is-slide-in{animation:khudSlideIn .22s cubic-bezier(.22,1,.36,1)}
.khud__body.is-slide-back{animation:khudSlideBack .22s cubic-bezier(.22,1,.36,1)}
@keyframes khudSlideIn{from{opacity:.25;transform:translateX(12px)}to{opacity:1;transform:none}}
@keyframes khudSlideBack{from{opacity:.25;transform:translateX(-12px)}to{opacity:1;transform:none}}

/* fastfetch 欢迎面 */
.khud__fetch{display:grid;grid-template-columns:auto 1fr;gap:22px;align-items:center;padding:20px 20px 14px}
.khud__ascii{margin:0;font-family:inherit;font-size:clamp(8.5px,1.25vw,11px);line-height:1.18;letter-spacing:.02em;font-weight:600;white-space:pre;user-select:none;background:linear-gradient(135deg,#7fb3d5 0%,#c3ddf3 34%,#dab2b7 70%,#e06b60 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 12px rgba(127,179,213,.22))}
.khud__info{min-width:0;font-size:12px;line-height:1.62}
.khud__who{font-size:13px;font-weight:600;color:#7fb3d5;letter-spacing:.04em}
.khud__who span{color:#dab2b7;font-weight:400}
.khud__sep{height:1px;margin:6px 0 8px;background:linear-gradient(90deg,rgba(127,179,213,.45),rgba(255,255,255,.06))}
.khud__kv{display:grid;grid-template-columns:66px 1fr;gap:2px 10px}
.khud__k{color:#6ad69e;opacity:.92}
.khud__v{color:#dce5f2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__swatches{display:flex;margin-top:12px;border-radius:3px;overflow:hidden;width:fit-content;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.khud__swatches i{display:block;width:22px;height:14px}
.khud__chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 20px 14px;border-top:1px solid rgba(255,255,255,.06)}
.khud__chip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:6px;font:inherit;font-size:11.5px;color:#b8c7dc;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);cursor:pointer;transition:transform .16s,background .18s,border-color .18s,color .18s}
.khud__chip b{color:#7fb3d5;font-weight:600}
.khud__chip:hover{background:rgba(127,179,213,.15);border-color:rgba(127,179,213,.4);color:#fff;transform:translateY(-1px)}

/* 列表模式（搜索 / 分类 / 文件库） */
.khud__crumb{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 16px;background:rgba(255,255,255,.03);border-bottom:1px solid rgba(255,255,255,.06);font-size:12px;color:#93a5be}
.khud__crumbPath{display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-width:0}
.khud__crumbBtn{font:inherit;font-size:12px;color:#9eb5d1;background:none;border:0;padding:1px 4px;border-radius:4px;cursor:pointer;transition:background .15s,color .15s}
.khud__crumbBtn:hover{background:rgba(255,255,255,.08);color:#fff}
.khud__crumbTag{font-size:10.5px;padding:2px 7px;border-radius:4px;background:rgba(127,179,213,.14);color:#9fd0ef;border:1px solid rgba(127,179,213,.24);white-space:nowrap}

.khud__list{list-style:none;margin:0;padding:6px 0}
.khud__item{position:relative;display:grid;grid-template-columns:5.2em 1fr auto;gap:10px;align-items:center;padding:9px 16px;cursor:pointer;transition:background .16s,transform .16s;border-left:2px solid transparent}
.khud__item.is-act,.khud__item:hover{background:rgba(127,179,213,.11)}
.khud__item.is-act{border-left-color:#d9635a;background:linear-gradient(90deg,rgba(217,99,90,.16),rgba(127,179,213,.09) 48%,transparent)}
.khud__item.is-act .khud__title{transform:translateX(3px);color:#fff}
.khud__tag{font-size:11.5px;letter-spacing:.03em;color:#7f93b0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:inline-flex;align-items:center;gap:6px}
.khud__tag--dir{color:#7fb3d5;font-weight:600}
.khud__tag--file{color:#dab2b7}
.khud__title{font-family:var(--serif);font-size:14px;letter-spacing:.03em;color:#dce5f2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:transform .18s cubic-bezier(.22,1,.36,1),color .15s}
.khud__title mark{background:none;color:#f0a29a;font-weight:600;border-bottom:1px solid rgba(240,162,154,.55)}
.khud__sub{font-size:11.5px;color:#7d8fa9;white-space:nowrap;max-width:16em;overflow:hidden;text-overflow:ellipsis;display:inline-flex;align-items:center;gap:8px}
.khud__retHint{opacity:0;font-size:11px;color:#7fb3d5;transition:opacity .15s}
.khud__item.is-act .khud__retHint{opacity:.95}
.khud__empty{padding:36px 18px;text-align:center;font-size:12.5px;color:#8394ae;line-height:1.8}

/* 交互式登录表单 */
.khud__login{padding:20px 22px 18px}
.khud__loginHead{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:14px}
.khud__loginHead h3{margin:0;font-size:14px;font-weight:600;color:#7fb3d5;letter-spacing:.06em}
.khud__loginHead span{font-size:11px;color:#8394ae}
.khud__field{display:grid;grid-template-columns:84px 1fr;gap:10px;align-items:center;margin-bottom:10px;padding:8px 12px;border-radius:7px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.1);transition:border-color .2s,box-shadow .2s}
.khud__field:focus-within{border-color:rgba(127,179,213,.65);box-shadow:0 0 0 3px rgba(127,179,213,.12)}
.khud__field label{font-size:11.5px;color:#6ad69e}
.khud__field input{width:100%;background:none;border:0;outline:0;color:#fff;font:inherit;font-size:13.5px;letter-spacing:.05em}
.khud__loginFoot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px}
.khud__loginMsg{font-size:12px;color:#dab2b7;min-height:1.4em}
.khud__loginMsg.is-ok{color:#6ad69e}
.khud__loginBtn{display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:7px;border:1px solid rgba(127,179,213,.45);background:rgba(66,110,160,.42);color:#eef5ff;font:inherit;font-size:12px;cursor:pointer;transition:background .18s,transform .14s}
.khud__loginBtn:hover{background:rgba(66,110,160,.68)}
.khud__loginBtn:active{transform:scale(.96)}

/* 双源探活与下载面板 */
.khud__file{padding:16px 18px 14px}
.khud__fileHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,.08)}
.khud__fileName{font-family:var(--serif);font-size:16px;color:#fff;word-break:break-all;margin:0 0 4px}
.khud__fileMeta{font-size:11.5px;color:#8a9cb6;display:flex;flex-wrap:wrap;gap:10px}
.khud__sources{display:grid;gap:9px;margin-top:13px}
.khud__src{position:relative;display:grid;grid-template-columns:28px 1fr auto;gap:12px;align-items:center;padding:12px 14px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);cursor:pointer;overflow:hidden;transition:border-color .18s,background .18s,transform .15s}
.khud__src.is-act,.khud__src:hover:not(.is-off){border-color:rgba(127,179,213,.55);background:rgba(127,179,213,.12)}
.khud__src.is-act{box-shadow:0 0 0 1px rgba(127,179,213,.22),inset 3px 0 0 #d9635a}
.khud__src.is-off{opacity:.52;cursor:not-allowed}
.khud__srcKey{display:grid;place-items:center;width:24px;height:24px;border-radius:6px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);font-size:12px;font-weight:600;color:#7fb3d5}
.khud__src.is-act .khud__srcKey{background:#426ea0;color:#fff;border-color:#7fb3d5}
.khud__srcTitle{font-size:13px;color:#eef3fb;font-weight:600;margin-bottom:2px}
.khud__srcDesc{font-size:11px;color:#8a9cb6}
.khud__srcStat{font-size:11.5px;text-align:right;white-space:nowrap}
.khud__srcStat.is-ok{color:#6ad69e}
.khud__srcStat.is-warn{color:#e6bc78}
.khud__srcStat.is-err{color:#e07b74}
.khud__scan{position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,#7fb3d5,#d9635a,transparent);background-size:200% 100%;animation:khudScan 1.1s linear infinite}
@keyframes khudScan{from{background-position:200% 0}to{background-position:-200% 0}}
.khud__fileAct{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;font-size:11.5px;color:#8a9cb6}
.khud__fileAct button{font:inherit;font-size:11.5px;color:#9fd0ef;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);padding:4px 10px;border-radius:6px;cursor:pointer;transition:background .15s}
.khud__fileAct button:hover{background:rgba(127,179,213,.18);color:#fff}

/* 底部 Powerline 命令行 + 动效回车徽章 + 实时时钟 */
.khud__bar{position:relative;display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid rgba(255,255,255,.1);background:rgba(7,11,20,.56)}
.khud__bar::after{content:"";position:absolute;left:0;right:0;top:-1px;height:1px;background:linear-gradient(90deg,#426ea0,#7fb3d5,#d9635a);opacity:0;transform:scaleX(.2);transition:opacity .22s,transform .32s cubic-bezier(.22,1,.36,1)}
.khud__bar.is-pulse::after{opacity:.9;transform:scaleX(1)}
.khud__pill{position:relative;flex:none;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 10px 0 9px;border-radius:4px 2px 2px 4px;background:linear-gradient(135deg,#3b6699,#588ac2);color:#f3f8ff;font-size:11.5px;font-weight:600;letter-spacing:.03em;box-shadow:0 2px 10px rgba(66,110,160,.36);transition:transform .16s,filter .18s}
.khud__pill::after{content:"";position:absolute;right:-7px;top:0;width:0;height:0;border-top:12px solid transparent;border-bottom:12px solid transparent;border-left:7px solid #588ac2}
.khud__bar.is-pulse .khud__pill{filter:brightness(1.18);transform:scale(1.03)}
.khud__inWrap{flex:1;min-width:0;display:flex;align-items:center;margin-left:5px}
.khud__in{width:100%;background:none;border:0;outline:0;color:#f2f6fc;caret-color:#7fb3d5;font:inherit;font-size:13.5px;letter-spacing:.03em;line-height:1.4}
.khud__in::placeholder{color:#657690;font-size:12.5px}
.khud__enter{flex:none;display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:5px;border:1px solid rgba(127,179,213,.3);background:rgba(127,179,213,.1);color:#a9d2ee;font:inherit;font-size:11px;cursor:pointer;transition:transform .14s,background .18s,border-color .18s,box-shadow .18s}
.khud__enter svg{width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.khud__enter:hover{background:rgba(127,179,213,.22);border-color:rgba(127,179,213,.6);color:#fff}
.khud__enter.is-fire{animation:khudEnterPop .28s cubic-bezier(.22,1,.36,1)}
@keyframes khudEnterPop{0%{transform:scale(1);box-shadow:0 0 0 0 rgba(217,99,90,.6)}40%{transform:scale(.88);background:rgba(217,99,90,.38);border-color:#e07b74;color:#fff;box-shadow:0 0 16px rgba(217,99,90,.55)}100%{transform:scale(1);box-shadow:0 0 0 0 transparent}}
.khud__clock{flex:none;display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 9px;border-radius:4px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.09);color:#b7c5da;font-size:11px;letter-spacing:.05em}
.khud__clock i{font-style:normal;color:#6ad69e;font-weight:700}

.khud__foot{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 14px 8px;background:rgba(5,8,16,.62);border-top:1px solid rgba(255,255,255,.05);font-size:10.5px;color:#6f809c}
.khud__hints{display:flex;gap:10px;flex-wrap:wrap}
.khud__hints code{color:#9bb0cc}

@media (max-width:620px){
  .khud{padding:14px 10px}
  .khud__fetch{grid-template-columns:1fr;gap:12px;padding:14px 14px 10px}
  .khud__ascii{font-size:7.6px;justify-self:center}
  .khud__clock,.khud__hints{display:none}
  .khud__item{grid-template-columns:4.2em 1fr auto;padding:10px 12px}
}
`;
    document.head.appendChild(st);
  }

  /* ---------- 状态机 ---------- */
  let root, topCmdEl, authBadgeEl, bodyEl, barEl, pillEl, inputEl, enterBtn, clockEl, statEl;
  let isOpen = false, clockTimer = 0, pulseTimer = 0, remoteTimer = 0, remoteSeq = 0;
  let mode = "fetch"; // "fetch" | "list" | "login" | "vault" | "file"
  let rows = [], active = 0;
  let loginReturnToVault = false;

  // 私有文件库状态
  const vault = {
    prefix: "",
    bucket: "kata-vault",
    region: "APAC",
    ossConfigured: false,
    dirs: [],
    files: [],
    loading: false,
    error: "",
    selectedFile: null,
    probe: null,      // { loading, r2: {...}, oss: {...} }
    srcIdx: 0,        // 0 = R2, 1 = OSS
    dlMsg: "",
    lastCursorByPrefix: {},
  };

  function pulseBar() {
    if (!barEl) return;
    barEl.classList.add("is-pulse");
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => barEl && barEl.classList.remove("is-pulse"), 220);
  }

  function fireEnterAnim() {
    if (!enterBtn) return;
    enterBtn.classList.remove("is-fire");
    void enterBtn.offsetWidth;
    enterBtn.classList.add("is-fire");
  }

  function slideBody(dir = "in") {
    if (!bodyEl) return;
    bodyEl.classList.remove("is-slide-in", "is-slide-back");
    void bodyEl.offsetWidth;
    bodyEl.classList.add(dir === "back" ? "is-slide-back" : "is-slide-in");
  }

  function updateChrome() {
    const auth = readAuth();
    if (authBadgeEl) {
      authBadgeEl.classList.toggle("is-authed", !!auth);
      authBadgeEl.innerHTML = auth
        ? `<i></i>${esc(auth.user && auth.user.id || "Wh1te")}`
        : `<i></i>guest`;
    }
    if (pillEl) {
      if (mode === "vault") pillEl.textContent = vault.prefix ? `~/${vault.prefix.replace(/\/$/, "")}` : "~/wj";
      else if (mode === "file") pillEl.textContent = "1/2";
      else if (mode === "login") pillEl.textContent = "auth";
      else if (mode === "list") pillEl.textContent = "cmd";
      else pillEl.textContent = "~";
    }
    if (topCmdEl) {
      if (mode === "fetch") topCmdEl.innerHTML = `<b>&gt;</b> fastfetch`;
      else if (mode === "login") topCmdEl.innerHTML = `<b>&gt;</b> login · MAGI Auth`;
      else if (mode === "vault") topCmdEl.innerHTML = `<b>&gt;</b> wj /${esc(vault.prefix)}`;
      else if (mode === "file") topCmdEl.innerHTML = `<b>&gt;</b> probe ${esc(vault.selectedFile ? vault.selectedFile.name : "")}`;
      else topCmdEl.innerHTML = `<b>&gt;</b> ${esc(inputEl && inputEl.value.trim() || "search")}`;
    }
    if (inputEl) {
      inputEl.placeholder = mode === "vault"
        ? "输入文件名/拼音筛选当前目录 · ← 上级 · Enter 进目录/探活"
        : mode === "file"
          ? "按 1 (R2) / 2 (上海OSS) 下载 · ↑↓ 选源 · r 重测 · ← 返回"
          : "wj 文件 · login 登录 · s 搜文章(支持拼音) · ls · go · t 纸色 · ?";
    }
  }

  function build() {
    if (root) return;
    injectStyle();
    root = document.createElement("div");
    root.className = "khud";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "かたわれ時 终端");
    root.innerHTML = `
      <div class="khud__box">
        <div class="khud__top">
          <div class="khud__cmdEcho"><b>&gt;</b> fastfetch</div>
          <div class="khud__topRight">
            <span class="khud__badge"><i></i>guest</span>
            <button type="button" class="khud__esc" aria-label="关闭">ESC</button>
          </div>
        </div>
        <div class="khud__body"></div>
        <div class="khud__bar">
          <span class="khud__pill">~</span>
          <div class="khud__inWrap">
            <input class="khud__in" type="text" autocomplete="off" spellcheck="false" placeholder="wj 文件 · login 登录 · s 搜文章 · ls · go · ?">
          </div>
          <button type="button" class="khud__enter" title="执行 (Enter)" aria-label="执行">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15.5 5.5v5a2.5 2.5 0 0 1-2.5 2.5H5.5M8.5 10l-3 3 3 3"/></svg>
          </button>
          <span class="khud__clock"><i>✓</i><span>${fmtTime()}</span></span>
        </div>
        <div class="khud__foot">
          <span class="khud__stat"></span>
          <span class="khud__hints"><code>&#96; 开关</code><code>wj 文件</code><code>dl 登录</code><code>s 拼音搜</code><code>↑↓ 选</code><code>↵ 执行</code></span>
        </div>
      </div>`;
    document.body.appendChild(root);

    topCmdEl = root.querySelector(".khud__cmdEcho");
    authBadgeEl = root.querySelector(".khud__badge");
    bodyEl = root.querySelector(".khud__body");
    barEl = root.querySelector(".khud__bar");
    pillEl = root.querySelector(".khud__pill");
    inputEl = root.querySelector(".khud__in");
    enterBtn = root.querySelector(".khud__enter");
    clockEl = root.querySelector(".khud__clock span");
    statEl = root.querySelector(".khud__stat");

    root.addEventListener("mousedown", (e) => { if (e.target === root) close(); });
    root.querySelector(".khud__esc").addEventListener("click", close);
    enterBtn.addEventListener("click", () => { fireEnterAnim(); handleEnter(); });

    inputEl.addEventListener("input", () => {
      pulseBar();
      const val = inputEl.value;
      if (mode === "vault") {
        renderVaultView();
        return;
      }
      if (mode === "file") {
        const v = val.trim();
        if (v === "1") { inputEl.value = ""; fireEnterAnim(); vault.srcIdx = 0; renderFileView(); triggerSourceDownload(0); return; }
        if (v === "2") { inputEl.value = ""; fireEnterAnim(); vault.srcIdx = 1; renderFileView(); triggerSourceDownload(1); return; }
        if (v === "r" || v === "R") { inputEl.value = ""; fireEnterAnim(); probeCurrentFile(); return; }
        if (v === ".." || v === "q") { inputEl.value = ""; backToVault(); return; }
        return;
      }
      if (mode === "login") {
        if (val.trim()) {
          mode = "list";
          try { sessionStorage.setItem("kata:hud:q", val); } catch (e) {}
          evaluate(val);
        }
        return;
      }
      try { sessionStorage.setItem("kata:hud:q", val); } catch (e) {}
      evaluate(val);
    });

    inputEl.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;

      if (e.key === "Escape") {
        e.preventDefault();
        if (mode === "file") { backToVault(); return; }
        if (mode === "vault" || mode === "login") { showFetchView("back"); return; }
        close();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        inputEl.value = "";
        try { sessionStorage.removeItem("kata:hud:q"); } catch (err) {}
        showFetchView("back");
        return;
      }

      // 文件双源选择视图快捷键
      if (mode === "file") {
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Tab") {
          e.preventDefault();
          vault.srcIdx = vault.srcIdx === 0 ? 1 : 0;
          renderFileView();
          return;
        }
        if (e.key === "ArrowLeft" || (e.key === "Backspace" && !inputEl.value)) {
          e.preventDefault();
          backToVault();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          fireEnterAnim();
          handleEnter();
          return;
        }
        return;
      }

      // 文件管理器视图快捷键
      if (mode === "vault") {
        if (e.key === "ArrowDown") { e.preventDefault(); if (rows.length) select((active + 1) % rows.length); return; }
        if (e.key === "ArrowUp") { e.preventDefault(); if (rows.length) select((active - 1 + rows.length) % rows.length); return; }
        if (e.key === "ArrowLeft" || (e.key === "Backspace" && !inputEl.value)) {
          e.preventDefault();
          if (vault.prefix) {
            const up = vault.prefix.replace(/[^/]+\/$/, "");
            loadVaultDir(up, "back");
          } else {
            showFetchView("back");
          }
          return;
        }
        if (e.key === "ArrowRight" && !inputEl.value) {
          e.preventDefault();
          fireEnterAnim();
          handleEnter();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          fireEnterAnim();
          handleEnter();
          return;
        }
        return;
      }

      // 普通命令 / 搜索列表快捷键
      if (e.key === "ArrowDown") { e.preventDefault(); if (rows.length) select((active + 1) % rows.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); if (rows.length) select((active - 1 + rows.length) % rows.length); return; }
      if (e.key === "Enter") {
        e.preventDefault();
        fireEnterAnim();
        handleEnter();
      }
    });

    bodyEl.addEventListener("click", (e) => {
      const chip = e.target.closest(".khud__chip");
      if (chip) {
        const fill = chip.dataset.fill || "";
        const run = chip.dataset.run === "1";
        fireEnterAnim();
        if (fill === "wj") { enterVault(""); return; }
        if (fill === "login") { openLoginView(false); return; }
        inputEl.value = fill;
        try { sessionStorage.setItem("kata:hud:q", fill); } catch (err) {}
        evaluate(fill);
        if (run && rows[0]) runRow(rows[0]);
        inputEl.focus();
        return;
      }
      const crumb = e.target.closest(".khud__crumbBtn");
      if (crumb) {
        loadVaultDir(crumb.dataset.prefix || "", "back");
        inputEl.focus();
        return;
      }
      const srcEl = e.target.closest(".khud__src");
      if (srcEl && mode === "file") {
        const idx = +srcEl.dataset.src;
        vault.srcIdx = idx;
        renderFileView();
        if (!srcEl.classList.contains("is-off")) {
          fireEnterAnim();
          triggerSourceDownload(idx);
        }
        return;
      }
      const actBtn = e.target.closest("[data-vault-act]");
      if (actBtn) {
        const act = actBtn.dataset.vaultAct;
        if (act === "back") backToVault();
        else if (act === "reprobe") probeCurrentFile();
        else if (act === "refresh") loadVaultDir(vault.prefix, "in");
        inputEl.focus();
        return;
      }
      const li = e.target.closest(".khud__item");
      if (li) {
        const r = rows[+li.dataset.i];
        if (r) {
          fireEnterAnim();
          runRow(r);
          if (mode !== "login") inputEl.focus();
        }
      }
    });
  }

  /* ---------- 1. Fastfetch 默认欢迎面板（全量真实实时数据） ---------- */
  function showFetchView(slideDir) {
    mode = "fetch";
    rows = [];
    active = 0;
    inputEl.value = "";
    const auth = readAuth();
    const htmlEl = document.documentElement;
    const phMap = { asa: "朝 · Morning", hiru: "昼 · Day", tasogare: "黄昏 · Dusk", yoru: "夜 · Night" };
    const phase = phMap[htmlEl.dataset.phase] || htmlEl.dataset.phase || "hiru";
    const theme = htmlEl.dataset.theme || "story";
    const edgeSrc = (window.KataAPI && window.KataAPI.status && window.KataAPI.status.source) || "online";
    const dpr = (window.devicePixelRatio || 1).toFixed(1).replace(/\.0$/, "");
    const vaultStat = auth ? "R2 APAC (unlocked · 输入 wj)" : "locked (输入 login / dl 解锁)";

    bodyEl.innerHTML = `
      <div class="khud__fetch">
        <pre class="khud__ascii" aria-hidden="true">${esc(ASCII_W)}</pre>
        <div class="khud__info">
          <div class="khud__who">${esc(auth ? (auth.user && auth.user.id || "Wh1te") : "guest")}<span>@${esc(location.hostname || "katawaredoki")}</span></div>
          <div class="khud__sep"></div>
          <div class="khud__kv">
            <span class="khud__k">Role</span><span class="khud__v">${auth ? "commander · FULL (JWT)" : "visitor · public"}</span>
            <span class="khud__k">Vault</span><span class="khud__v">${esc(vaultStat)}</span>
            <span class="khud__k">Index</span><span class="khud__v">${posts.length} articles · ${cats.length + 1} categories</span>
            <span class="khud__k">Theme</span><span class="khud__v">${esc(phase)} / ${esc(theme)}</span>
            <span class="khud__k">Screen</span><span class="khud__v">${innerWidth}×${innerHeight} @${dpr}x</span>
            <span class="khud__k">Edge</span><span class="khud__v">${esc(edgeSrc)}</span>
          </div>
          <div class="khud__swatches" aria-hidden="true">${SWATCHES.map((c) => `<i style="background:${c}"></i>`).join("")}</div>
        </div>
      </div>
      <div class="khud__chips">
        <button type="button" class="khud__chip" data-fill="wj"><b>wj</b> 私有文件</button>
        <button type="button" class="khud__chip" data-fill="login"><b>dl</b> ${auth ? "切换账号" : "登录"}</button>
        <button type="button" class="khud__chip" data-fill="s "><b>s</b> 拼音搜文章</button>
        <button type="button" class="khud__chip" data-fill="ls" data-run="1"><b>ls</b> 分类</button>
        <button type="button" class="khud__chip" data-fill="go "><b>go</b> 直达</button>
        <button type="button" class="khud__chip" data-fill="t "><b>t</b> 纸色</button>
        <button type="button" class="khud__chip" data-fill="?"><b>?</b> 帮助</button>
      </div>`;
    if (slideDir) slideBody(slideDir);
    statEl.textContent = auth ? "已登录 · 输入 wj 进入私有文件库，或直接输入关键词检索" : "直接输入关键词检索，或输入 dl / login 解锁私有文件库";
    updateChrome();
  }

  /* ---------- 2. 交互式登录视图（接 eva-proxy POST /auth） ---------- */
  function openLoginView(returnVault) {
    mode = "login";
    loginReturnToVault = !!returnVault;
    rows = [];
    inputEl.value = "";
    const curAuth = readAuth();

    bodyEl.innerHTML = `
      <form class="khud__login" autocomplete="off">
        <div class="khud__loginHead">
          <h3>MAGI COMMANDER AUTH</h3>
          <span>${curAuth ? "当前已登录：" + esc(curAuth.user && curAuth.user.id || "Wh1te") : "JWT 7天有效 · 防爆破锁定"}</span>
        </div>
        <div class="khud__field">
          <label for="khud-uid">Pilot ID</label>
          <input id="khud-uid" name="id" type="text" value="Wh1te" autocomplete="username" spellcheck="false" required>
        </div>
        <div class="khud__field">
          <label for="khud-key">Passkey</label>
          <input id="khud-key" name="key" type="password" autocomplete="current-password" placeholder="输入暗号键，回车提交" required>
        </div>
        <div class="khud__loginFoot">
          <span class="khud__loginMsg">${returnVault ? "私有文件库 wj 需要指挥官权限" : "认证直连 api-worker.wh1te.top/auth"}</span>
          <button type="submit" class="khud__loginBtn">验证并登录 ↵</button>
        </div>
      </form>`;
    slideBody("in");
    statEl.textContent = "回车提交登录 · Esc 返回欢迎面板";
    updateChrome();

    const form = bodyEl.querySelector(".khud__login");
    const uidIn = form.querySelector("#khud-uid");
    const keyIn = form.querySelector("#khud-key");
    const msgEl = form.querySelector(".khud__loginMsg");
    const btn = form.querySelector(".khud__loginBtn");

    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); showFetchView("back"); inputEl.focus(); }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = uidIn.value.trim();
      const key = keyIn.value;
      if (!id || !key) { msgEl.textContent = "请输入 Pilot ID 与暗号键"; return; }
      fireEnterAnim();
      btn.disabled = true;
      msgEl.classList.remove("is-ok");
      msgEl.textContent = "正在验证身份…";
      try {
        const res = await fetch(`${API_BASE}/auth`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, key }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success || !data.token) {
          msgEl.textContent = data.message || `认证失败 (HTTP ${res.status})`;
          keyIn.select();
          return;
        }
        saveAuth({ token: data.token, exp: data.exp || 0, user: data.user || { id } });
        msgEl.classList.add("is-ok");
        msgEl.textContent = data.message || "认证通过";
        updateChrome();
        setTimeout(() => {
          if (loginReturnToVault) {
            enterVault("");
          } else {
            showFetchView("in");
          }
          inputEl.focus();
        }, 420);
      } catch (err) {
        msgEl.textContent = "网络异常，无法连接认证边缘节点";
      } finally {
        btn.disabled = false;
      }
    });

    requestAnimationFrame(() => keyIn.focus());
  }

  /* ---------- 3. 现代 CLI 私有文件库（wj） ---------- */
  function enterVault(initialPrefix) {
    if (!readAuth()) {
      openLoginView(true);
      return;
    }
    mode = "vault";
    inputEl.value = "";
    loadVaultDir(initialPrefix || vault.prefix || "", "in");
  }

  async function loadVaultDir(prefix, slideDir) {
    const norm = String(prefix || "").replace(/^\/+/, "");
    vault.prefix = norm && !norm.endsWith("/") ? norm + "/" : norm;
    vault.loading = true;
    vault.error = "";
    mode = "vault";
    inputEl.value = "";
    updateChrome();
    renderVaultView(slideDir);

    try {
      const res = await fetch(`${API_BASE}/vault/list?prefix=${encodeURIComponent(vault.prefix)}`, {
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        clearAuth();
        openLoginView(true);
        return;
      }
      if (!res.ok || !data.ok) {
        vault.error = data.message || `加载失败 (HTTP ${res.status})`;
        vault.dirs = [];
        vault.files = [];
      } else {
        vault.bucket = data.bucket || "kata-vault";
        vault.region = data.region || "APAC";
        vault.ossConfigured = !!data.ossConfigured;
        vault.dirs = Array.isArray(data.dirs) ? data.dirs : [];
        vault.files = Array.isArray(data.files) ? data.files : [];
      }
    } catch (e) {
      vault.error = "无法连接到私有文件边缘节点";
    } finally {
      vault.loading = false;
      if (mode === "vault") renderVaultView();
    }
  }

  function renderVaultView(slideDir) {
    const q = (inputEl && inputEl.value || "").trim();
    const parts = vault.prefix.split("/").filter(Boolean);
    let acc = "";
    const crumbs = [`<button type="button" class="khud__crumbBtn" data-prefix="">~/vault</button>`];
    parts.forEach((seg) => {
      acc += seg + "/";
      crumbs.push(`<span>/</span><button type="button" class="khud__crumbBtn" data-prefix="${esc(acc)}">${esc(seg)}</button>`);
    });

    const headerHtml = `
      <div class="khud__crumb">
        <div class="khud__crumbPath">${crumbs.join("")}</div>
        <div style="display:flex;align-items:center;gap:6px">
          <span class="khud__crumbTag">${esc(vault.bucket)} · ${esc(vault.region)}</span>
          <button type="button" class="khud__crumbBtn" data-vault-act="refresh" title="刷新">↻</button>
        </div>
      </div>`;

    if (vault.loading) {
      rows = [];
      bodyEl.innerHTML = `${headerHtml}<div class="khud__empty">正在读取 R2 目录 /${esc(vault.prefix)} …</div>`;
      if (slideDir) slideBody(slideDir);
      statEl.textContent = "正在拉取目录…";
      return;
    }
    if (vault.error) {
      rows = [];
      bodyEl.innerHTML = `${headerHtml}<div class="khud__empty">${esc(vault.error)}</div>`;
      statEl.textContent = vault.error;
      return;
    }

    const list = [];
    if (vault.prefix && !q) {
      const parent = vault.prefix.replace(/[^/]+\/$/, "");
      list.push({
        kind: "up",
        tag: "UP",
        title: "..",
        sub: "返回上级目录",
        action: () => loadVaultDir(parent, "back"),
      });
    }
    vault.dirs.filter((d) => matchNamePy(d.name, q)).forEach((d) => {
      list.push({
        kind: "dir",
        tag: "DIR",
        title: d.name + "/",
        sub: "文件夹",
        action: () => {
          vault.lastCursorByPrefix[vault.prefix] = active;
          loadVaultDir(d.prefix, "in");
        },
      });
    });
    vault.files.filter((f) => matchNamePy(f.name, q)).forEach((f) => {
      list.push({
        kind: "file",
        tag: extTag(f.name),
        title: f.name,
        sub: `${fmtSize(f.size)} · ${shortDate(f.uploaded)}`,
        action: () => {
          vault.lastCursorByPrefix[vault.prefix] = active;
          openFileSourceView(f);
        },
      });
    });

    rows = list;
    const savedCur = vault.lastCursorByPrefix[vault.prefix] || 0;
    active = rows.length ? Math.min(savedCur, rows.length - 1) : 0;

    if (!rows.length) {
      bodyEl.innerHTML = `${headerHtml}<div class="khud__empty">${q ? `当前目录没有匹配「${esc(q)}」的项` : "此目录为空，可在 Cloudflare R2 控制台上传文件"}</div>`;
    } else {
      bodyEl.innerHTML = `${headerHtml}<ul class="khud__list" role="listbox">${rows.map((r, i) => `
        <li class="khud__item${i === active ? " is-act" : ""}" role="option" aria-selected="${i === active}" data-i="${i}">
          <span class="khud__tag ${r.kind === "dir" || r.kind === "up" ? "khud__tag--dir" : "khud__tag--file"}">${esc(r.tag)}</span>
          <span class="khud__title">${hl(r.title, q, indexChars(r.title))}</span>
          <span class="khud__sub">${esc(r.sub)}<span class="khud__retHint">↵</span></span>
        </li>`).join("")}</ul>`;
    }
    if (slideDir) slideBody(slideDir);
    statEl.textContent = `${vault.dirs.length} 个目录 · ${vault.files.length} 个文件 · ↑↓ 移动 · Enter 打开 · ← 上级`;
    updateChrome();
  }

  /* ---------- 4. 选中文件后的「双源真实探活 + 1/2 键直下」视图 ---------- */
  function openFileSourceView(file) {
    mode = "file";
    vault.selectedFile = file;
    vault.srcIdx = 0;
    vault.dlMsg = "";
    inputEl.value = "";
    updateChrome();
    probeCurrentFile("in");
  }

  function backToVault() {
    mode = "vault";
    vault.selectedFile = null;
    vault.dlMsg = "";
    inputEl.value = "";
    renderVaultView("back");
  }

  async function probeCurrentFile(slideDir) {
    const file = vault.selectedFile;
    if (!file) return;
    vault.probe = {
      loading: true,
      r2: { state: "probing", text: "探活中…" },
      oss: { state: "probing", text: "探活中…" },
    };
    vault.dlMsg = "";
    renderFileView(slideDir);

    const tStart = performance.now();
    try {
      const res = await fetch(`${API_BASE}/vault/probe`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: file.key }),
      });
      const totalMs = Math.round(performance.now() - tStart);
      if (res.status === 401) { clearAuth(); openLoginView(true); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        vault.probe = {
          loading: false,
          r2: { state: "err", available: false, text: `探活失败 (${res.status})` },
          oss: { state: "err", available: false, text: "未探活" },
        };
        if (mode === "file") renderFileView();
        return;
      }

      // 源 1：Cloudflare R2 真实结果
      const r2State = data.r2 && data.r2.available
        ? { state: "ok", available: true, ms: totalMs, edgeMs: data.r2.edgeMs, text: `● ${totalMs} ms · ${data.colo || "EDGE"}` }
        : { state: "err", available: false, text: "✗ R2 中不存在" };

      // 源 2：上海 OSS 真实浏览器直连 HEAD 探活（如未配置凭证则如实报告）
      let ossState;
      if (!data.oss || !data.oss.configured || !data.oss.probeUrl) {
        ossState = { state: "warn", available: false, text: "○ 未配置私有 OSS" };
        vault.probe = { loading: false, r2: r2State, oss: ossState };
        vault.srcIdx = r2State.available ? 0 : 1;
        if (mode === "file") renderFileView();
        return;
      }

      vault.probe = { loading: false, r2: r2State, oss: { state: "probing", text: "直连上海 OSS 测速中…" } };
      if (mode === "file") renderFileView();

      const tOss = performance.now();
      try {
        const oRes = await fetch(data.oss.probeUrl, { method: "HEAD", mode: "cors" });
        const ossMs = Math.round(performance.now() - tOss);
        ossState = oRes.ok
          ? { state: "ok", available: true, ms: ossMs, text: `● ${ossMs} ms · 上海直连` }
          : { state: "warn", available: false, text: oRes.status === 404 ? "○ 上海 OSS 未同步此文件" : `✗ HTTP ${oRes.status}` };
      } catch (oe) {
        ossState = { state: "err", available: false, text: "✗ OSS 直连探测失败" };
      }

      vault.probe = { loading: false, r2: r2State, oss: ossState };
      if (!r2State.available && ossState.available) vault.srcIdx = 1;
      if (mode === "file") renderFileView();
    } catch (err) {
      vault.probe = {
        loading: false,
        r2: { state: "err", available: false, text: "✗ 网络不可达" },
        oss: { state: "err", available: false, text: "✗ 未探活" },
      };
      if (mode === "file") renderFileView();
    }
  }

  function renderFileView(slideDir) {
    const file = vault.selectedFile;
    if (!file) return;
    const p = vault.probe || { loading: false, r2: { state: "warn", text: "—" }, oss: { state: "warn", text: "—" } };
    const r2Cls = p.r2.state === "ok" ? "is-ok" : p.r2.state === "err" ? "is-err" : "is-warn";
    const ossCls = p.oss.state === "ok" ? "is-ok" : p.oss.state === "err" ? "is-err" : "is-warn";
    const r2Off = p.r2.state !== "probing" && !p.r2.available;
    const ossOff = p.oss.state !== "probing" && !p.oss.available;

    bodyEl.innerHTML = `
      <div class="khud__file">
        <div class="khud__fileHead">
          <div>
            <p class="khud__fileName">${esc(file.name)}</p>
            <div class="khud__fileMeta">
              <span>路径：/${esc(file.key)}</span>
              <span>大小：${fmtSize(file.size)}</span>
              <span>更新：${shortDate(file.uploaded)}</span>
            </div>
          </div>
          <span class="khud__crumbTag">${esc(extTag(file.name))}</span>
        </div>

        <div class="khud__sources">
          <div class="khud__src${vault.srcIdx === 0 ? " is-act" : ""}${r2Off ? " is-off" : ""}" data-src="0">
            <span class="khud__srcKey">1</span>
            <div>
              <div class="khud__srcTitle">源 1 · Cloudflare R2（不急 · 零流量费）</div>
              <div class="khud__srcDesc">APAC 亚太区 · 60 秒签名直下 · 支持 Range 断点续传</div>
            </div>
            <div class="khud__srcStat ${r2Cls}">${esc(p.r2.text)}</div>
            ${p.r2.state === "probing" ? '<i class="khud__scan"></i>' : ""}
          </div>

          <div class="khud__src${vault.srcIdx === 1 ? " is-act" : ""}${ossOff ? " is-off" : ""}" data-src="1">
            <span class="khud__srcKey">2</span>
            <div>
              <div class="khud__srcTitle">源 2 · 阿里云上海 OSS（急用 · 国内直连）</div>
              <div class="khud__srcDesc">华东 2 上海 · 60 秒临时签名 · 国内满速直连</div>
            </div>
            <div class="khud__srcStat ${ossCls}">${esc(p.oss.text)}</div>
            ${p.oss.state === "probing" ? '<i class="khud__scan"></i>' : ""}
          </div>
        </div>

        <div class="khud__fileAct">
          <span>${esc(vault.dlMsg || "直接按键盘 1 / 2 或 ↑↓ + Enter 开始下载")}</span>
          <div style="display:flex;gap:8px">
            <button type="button" data-vault-act="reprobe">r 重新探活</button>
            <button type="button" data-vault-act="back">← 返回目录</button>
          </div>
        </div>
      </div>`;
    if (slideDir) slideBody(slideDir);
    statEl.textContent = "按 1 选 R2 · 按 2 选上海 OSS · ↑↓ + Enter 下载 · ← 返回";
    updateChrome();
  }

  async function triggerSourceDownload(idx) {
    const file = vault.selectedFile;
    if (!file) return;
    const source = idx === 1 ? "oss" : "r2";
    const info = vault.probe && vault.probe[source];
    if (info && info.state !== "probing" && !info.available) {
      vault.dlMsg = source === "oss" ? "源 2 不可用（尚未在 Worker 配置上海私有 OSS 凭证）" : "源 1 不可用";
      renderFileView();
      return;
    }
    vault.dlMsg = `正在向边缘签发 60 秒${source === "oss" ? "上海 OSS" : "R2"}下载票据…`;
    renderFileView();
    try {
      const res = await fetch(`${API_BASE}/vault/ticket`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: file.key, source }),
      });
      if (res.status === 401) { clearAuth(); openLoginView(true); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.url) {
        vault.dlMsg = data.message || `签发失败 (HTTP ${res.status})`;
        renderFileView();
        return;
      }
      vault.dlMsg = `✓ 已触发浏览器原生下载（${source === "oss" ? "上海 OSS" : "Cloudflare R2"} · 60s 票据）`;
      renderFileView();
      const a = document.createElement("a");
      a.href = data.url;
      a.download = file.name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      vault.dlMsg = "签发下载票据失败，请检查网络连接";
      renderFileView();
    }
  }

  /* ---------- 5. 搜索 / 指令解析 ---------- */
  function select(i) {
    active = i;
    const items = bodyEl.querySelectorAll(".khud__item");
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
          const sPos = titleIdx.pos[at], ePos = titleIdx.pos[at + k.length - 1] + 1;
          return esc(str.slice(0, sPos)) + "<mark>" + esc(str.slice(sPos, ePos)) + "</mark>" + esc(str.slice(ePos));
        }
      }
    }
    return safe;
  }

  function renderList(list, stat, q) {
    mode = "list";
    rows = list;
    active = 0;
    statEl.textContent = stat || "";
    updateChrome();
    if (!list.length) {
      bodyEl.innerHTML = `<div class="khud__empty">无匹配结果 · 输入 ? 查看指令速查</div>`;
      return;
    }
    bodyEl.innerHTML = `<ul class="khud__list" role="listbox">${list.map((r, i) => `
      <li class="khud__item${i === 0 ? " is-act" : ""}" role="option" aria-selected="${i === 0}" data-i="${i}">
        <span class="khud__tag">${esc(r.tag)}</span>
        <span class="khud__title">${hl(r.title, q, r.titleIdx)}</span>
        <span class="khud__sub">${esc(r.sub)}<span class="khud__retHint">↵</span></span>
      </li>`).join("")}</ul>`;
  }

  function handleEnter() {
    if (mode === "file") { triggerSourceDownload(vault.srcIdx); return; }
    if (mode === "vault") { if (rows[active]) runRow(rows[active]); return; }
    if (mode === "fetch") {
      const v = inputEl.value.trim();
      if (!v) return;
      evaluate(v);
      if (rows[active]) runRow(rows[active]);
      return;
    }
    if (rows[active]) runRow(rows[active]);
  }

  function runRow(r) {
    if (!r) return;
    if (typeof r.action === "function") { r.action(); return; }
    if (r.fill !== undefined) {
      if (r.fill === "wj") { enterVault(""); return; }
      if (r.fill === "login") { openLoginView(false); return; }
      if (r.fill === "") { showFetchView("back"); return; }
      inputEl.value = r.fill;
      try { sessionStorage.setItem("kata:hud:q", r.fill); } catch (e) {}
      evaluate(r.fill);
      if (r.run && rows[0] && rows[0].action) rows[0].action();
      inputEl.focus();
      return;
    }
    if (r.href) {
      close();
      if (r.ext) window.open(r.href, "_blank", "noopener,noreferrer");
      else location.href = r.href;
    }
  }

  function allCatNames() {
    const set = new Set(cats.map((c) => c.name));
    posts.forEach((p) => (p.catNames || []).forEach((n) => set.add(n)));
    return [...set];
  }

  function matchCategory(token) {
    if (!token) return null;
    const t = token.toLowerCase();
    const names = allCatNames();
    const exact = names.find((n) => n.toLowerCase() === t);
    if (exact) return exact;
    const sub = names.find((n) => n.toLowerCase().includes(t));
    if (sub) return sub;
    const pks = pyKeys(t);
    if (pks.length) {
      const indexed = names.map((n) => ({ n, inits: indexChars(n).inits }));
      for (const k of pks) {
        const hit = indexed.find((x) => x.inits === k);
        if (hit) return hit.n;
      }
      for (const k of pks) {
        const hit = indexed.find((x) => x.inits.startsWith(k) || (k.length >= 2 && x.inits.includes(k)));
        if (hit) return hit.n;
      }
    }
    return null;
  }

  function filterPosts(catName, q) {
    let list = posts;
    if (catName) {
      const cl = catName.toLowerCase();
      list = list.filter((p) => (p.catNames || []).some((c) => c.toLowerCase().includes(cl)));
    }
    const ql = (q || "").trim().toLowerCase();
    if (!ql) return list;
    const pks = pyKeys(ql);
    const scored = [];
    for (const p of list) {
      const tl = p.title.toLowerCase(), el = p.excerpt.toLowerCase();
      let score = 0;
      if (tl.includes(ql)) score = 4;
      else if (el.includes(ql)) score = 2;
      else if (pks.length) {
        for (const k of pks) {
          if (p.titleIdx && p.titleIdx.inits.includes(k)) { score = Math.max(score, 3); break; }
          if (p.exInits && p.exInits.includes(k)) { score = Math.max(score, 1); break; }
        }
      }
      if (score) scored.push({ p, score });
    }
    scored.sort((a, b) => b.score - a.score || String(b.p.date).localeCompare(String(a.p.date)));
    return scored.map((x) => x.p);
  }

  function postRow(p) {
    return {
      tag: shortDate(p.date),
      title: p.title,
      titleIdx: p.titleIdx,
      sub: (p.catNames && p.catNames[0]) || "随笔",
      href: p.href,
    };
  }

  function setTheme(val) {
    const html = document.documentElement;
    if (val === "story") delete html.dataset.theme;
    else html.dataset.theme = val;
    try { localStorage.setItem("kata:theme", val); } catch (e) {}
    document.querySelectorAll('[data-pref="theme"] button').forEach((b) => b.classList.toggle("is-on", b.value === val));
  }

  function scheduleRemoteSearch(catName, q) {
    clearTimeout(remoteTimer);
    if (!q || q.length < 2) return;
    const mySeq = ++remoteSeq;
    remoteTimer = setTimeout(async () => {
      try {
        const A = window.KataAPI;
        const raw = A && A.posts
          ? await A.posts({ search: q, perPage: 20, lite: true })
          : await fetch(`${API_BASE}/blog/posts?search=${encodeURIComponent(q)}&per_page=20&_fields=id,slug,date,title,excerpt,categories`).then((r) => r.json());
        if (mySeq !== remoteSeq || !isOpen || mode !== "list") return;
        const remotePosts = (Array.isArray(raw) ? raw : []).map((p) => normPost(p, catMap));
        const localHits = filterPosts(catName, q);
        const seen = new Set(localHits.map((p) => p.id));
        const merged = [...localHits];
        remotePosts.forEach((p) => {
          if (seen.has(p.id)) return;
          if (catName && !(p.catNames || []).some((c) => c.toLowerCase().includes(catName.toLowerCase()))) return;
          seen.add(p.id);
          merged.push(p);
        });
        if (merged.length > localHits.length) {
          const stat = catName ? `分类「${catName}」全文检索「${q}」· ${merged.length} 篇` : `全文检索「${q}」· ${merged.length} 篇`;
          renderList(merged.slice(0, 12).map(postRow), stat, q);
        }
      } catch (e) {}
    }, 360);
  }

  function evaluate(raw) {
    clearTimeout(remoteTimer);
    const str = String(raw || "").trim();
    if (!str) { showFetchView(); return; }

    const parts = str.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    // 0. 欢迎系统信息面板
    if (cmd === "w" || cmd === "fetch" || cmd === "fastfetch" || cmd === "info") {
      showFetchView("in");
      return;
    }

    // 1. 帮助（? / help / bz）
    if (cmd === "?" || cmd === "help" || cmd === "h" || cmd === "bz" || cmd === "bangzhu") {
      renderList(HELP_ROWS, "指令速查（兼容拼音缩写）· 回车填入或执行", "");
      return;
    }

    // 2. 登录 / 退出（login / dl · logout / tc）
    if (cmd === "login" || cmd === "dl" || cmd === "denglu" || cmd === "su") {
      renderList([{
        tag: "auth", title: "打开指挥官登录界面", sub: "POST /auth · JWT",
        action: () => openLoginView(false),
      }], "回车开始登录", "");
      return;
    }
    if (cmd === "logout" || cmd === "tc" || cmd === "tuichu") {
      const auth = readAuth();
      renderList([{
        tag: "auth", title: auth ? `退出登录（当前：${auth.user && auth.user.id || "Wh1te"}）` : "当前尚未登录", sub: "清除本地 JWT",
        action: () => { clearAuth(); showFetchView("back"); },
      }], "回车清除登录态", "");
      return;
    }

    // 3. 私有文件库（wj / wenjian / vault / f）
    if (cmd === "wj" || cmd === "wenjian" || cmd === "vault" || cmd === "f") {
      const target = args.join("/");
      const authed = !!readAuth();
      renderList([{
        tag: authed ? "R2" : "LOCK",
        title: authed ? `打开私有文件库 ${target ? "/" + target : "~/vault"}` : "私有文件库已锁定 · 回车登录解锁",
        sub: authed ? "Cloudflare R2 + 上海 OSS 双源" : "需要指挥官权限",
        action: () => enterVault(target),
      }], authed ? "回车进入交互式文件管理器" : "需先通过 login / dl 验证", "");
      return;
    }

    // 4. 纸色主题（theme / zhuti / t）
    if (cmd === "theme" || cmd === "zhuti" || cmd === "zt" || cmd === "t") {
      const arg = args[0] || "";
      const opts = [
        { tag: "theme", title: "昼 · 日间暖纸", sub: "day / zhou", action: () => { setTheme("day"); close(); } },
        { tag: "theme", title: "夜 · 深夜靛蓝", sub: "night / ye", action: () => { setTheme("night"); close(); } },
        { tag: "theme", title: "随时段 · 自动流转", sub: "story / sui", action: () => { setTheme("story"); close(); } },
      ];
      const al = arg.toLowerCase();
      const matched = al ? opts.filter((o) => o.sub.includes(al) || o.title.includes(arg)) : opts;
      renderList(matched.length ? matched : opts, "回车切换纸色", "");
      return;
    }

    // 5. 随机漫步（rand / sj / suiji）
    if (cmd === "rand" || cmd === "random" || cmd === "sj" || cmd === "suiji") {
      renderList([{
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

    // 6. 站内/站外直达（go / cd / open / tz / tiaozhuan）
    if (cmd === "go" || cmd === "cd" || cmd === "open" || cmd === "tz" || cmd === "tiaozhuan") {
      const q = args.join(" ").toLowerCase();
      const matched = DESTS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q) || d.keys.some((k) => k.includes(q)));
      renderList(matched.map((d) => ({ tag: d.ext ? "ext" : "page", title: d.name, sub: d.sub, href: d.href, ext: d.ext })), `直达 ${matched.length} 处`, q);
      return;
    }

    // 7. 分类列表（ls / fl / fenlei / cat）
    if (cmd === "ls" || cmd === "fl" || cmd === "fenlei" || cmd === "cat") {
      const target = args.join(" ");
      if (!target) {
        const counts = {};
        posts.forEach((p) => (p.catNames || []).forEach((c) => { counts[c] = (counts[c] || 0) + 1; }));
        const list = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({
          tag: `${n} 篇`, title: name, sub: `s ${name} `, fill: `s ${name} `,
        }));
        renderList(list, `共 ${list.length} 个分类 · 回车进入分类检索`, "");
        return;
      }
      const cat = matchCategory(target);
      const list = filterPosts(cat || target, "").slice(0, 12).map(postRow);
      renderList(list, cat ? `分类「${cat}」· ${list.length} 篇` : `未找到分类「${target}」`, "");
      return;
    }

    // 8. 搜索：s <关键词> 或 s <分类> <关键词>，或直接输入任意词/拼音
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
    renderList(hits.slice(0, 12).map(postRow), stat, q);
    if (q) scheduleRemoteSearch(catName, q);
  }

  function startClock() {
    clearInterval(clockTimer);
    if (clockEl) clockEl.textContent = fmtTime();
    clockTimer = setInterval(() => { if (clockEl) clockEl.textContent = fmtTime(); }, 1000);
  }

  function open(prefill) {
    build();
    hydrateFromCache();
    isOpen = true;
    root.classList.add("is-open");
    startClock();
    if (typeof prefill === "string") {
      inputEl.value = prefill;
      evaluate(prefill);
    } else {
      let saved = "";
      try { saved = sessionStorage.getItem("kata:hud:q") || ""; } catch (e) {}
      if (saved && mode !== "vault" && mode !== "file") {
        inputEl.value = saved;
        evaluate(saved);
      } else if (mode === "vault") {
        renderVaultView();
      } else if (mode === "file") {
        renderFileView();
      } else {
        showFetchView();
      }
    }
    requestAnimationFrame(() => {
      if (mode !== "login") {
        inputEl.focus();
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      }
    });
    ensureIndex().then(() => {
      if (!isOpen) return;
      if (mode === "fetch") showFetchView();
      else if (mode === "list") evaluate(inputEl.value);
    });
  }

  function close() {
    if (!root || !isOpen) return;
    isOpen = false;
    clearInterval(clockTimer);
    clearTimeout(remoteTimer);
    if (mode === "list" || mode === "fetch") {
      try { sessionStorage.setItem("kata:hud:q", inputEl.value); } catch (e) {}
    }
    inputEl.blur();
    root.classList.remove("is-open");
  }

  window.KataHUD = { open, close, toggle: () => (isOpen ? close() : open()) };
})();
