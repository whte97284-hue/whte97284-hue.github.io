/* ==========================================================================
   かたわれ時 — 极简浮层终端 HUD（按需懒加载，首屏 0 字节开销）
   指令：
     s <词>             全站搜索文章
     s <分类> <词>      在指定分类下搜索文章（直接输入文字默认等同 s）
     ls [分类]          列出全部分类或指定分类下的文章
     go <去处>          跳转 首页 / 文库 / 画廊 / 追番 / 站外链接
     rand               随机漫步一篇站内文章
     theme <昼|夜|随>   切换纸色（简写 t）
     ? / help           指令速查
   ========================================================================== */
(function () {
  "use strict";
  if (window.KataHUD) return;

  const inSub = /\/posts\//.test(location.pathname);
  const pre = inSub ? "../" : "";
  const API_BASE = ((window.KATA_CONFIG && window.KATA_CONFIG.api) || "https://api-worker.wh1te.top").replace(/\/$/, "");
  const LOCAL_ESSAYS = (window.KataAPI && window.KataAPI.LOCAL) || [
    { id: "local:tasogare", local: true, href: "posts/tasogare.html", title: "誰そ彼", excerpt: "以一天之中光线的流转为线索，重看《你的名字。》里的五段时刻。", date: "2026-10-04T17:30:00", catNames: ["特辑"] },
    { id: "local:two-cities", local: true, href: "posts/two-cities.html", title: "两座城的色温", excerpt: "东京与糸守，两种光线与空间密度。", date: "2026-10-04T12:15:00", catNames: ["特辑"] },
    { id: "local:kumihimo", local: true, href: "posts/kumihimo.html", title: "组纽", excerpt: "结与时间。", date: "2026-10-04T20:40:00", catNames: ["特辑"] },
  ];

  const DESTS = [
    { keys: ["home", "index", "首页", "主页", "/"], name: "首页", sub: "index.html", href: pre + "index.html" },
    { keys: ["archive", "文库", "归档", "全部"], name: "文库", sub: "archive.html", href: pre + "archive.html" },
    { keys: ["gallery", "画廊", "pixiv", "图"], name: "画廊", sub: "gallery.html", href: pre + "gallery.html" },
    { keys: ["bangumi", "追番", "番剧", "bgm"], name: "追番", sub: "bangumi.html", href: pre + "bangumi.html" },
    { keys: ["github", "gh", "代码"], name: "GitHub", sub: "@whte97284-hue", href: "https://github.com/whte97284-hue", ext: true },
    { keys: ["bilibili", "b站", "bili"], name: "Bilibili", sub: "space.bilibili.com", href: "https://space.bilibili.com/551898501", ext: true },
    { keys: ["wh1te", "旧站", "主站", "log"], name: "WH1TE_LOG", sub: "wh1te.top", href: "https://wh1te.top/", ext: true },
  ];

  const HELP_ROWS = [
    { tag: "s 词", title: "全站搜索文章", sub: "例：s 近况", fill: "s " },
    { tag: "s 分类 词", title: "按分类检索关键词", sub: "例：s 日常 近况", fill: "s 日常 " },
    { tag: "ls [分类]", title: "列出全部分类或分类文章", sub: "例：ls / ls 特辑", fill: "ls" },
    { tag: "go 去处", title: "直达首页 / 文库 / 画廊 / 追番", sub: "例：go 画廊", fill: "go " },
    { tag: "rand", title: "随机漫步一篇站内文章", sub: "回车即跳转", fill: "rand", run: true },
    { tag: "theme", title: "切换纸色（day / night / story）", sub: "简写：t 昼 · t 夜 · t 随", fill: "theme " },
  ];

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const stripHtml = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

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
  const shortDate = (d) => {
    const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}.${m[3]}` : "—";
  };
  const normPost = (p, catMap) => {
    if (p.local) {
      const excerpt = [p.sub, p.excerpt].filter(Boolean).join(" ");
      const titleIdx = indexChars(p.title);
      return { ...p, excerpt, href: pre + p.href.replace(/^\.\.\//, ""), catNames: p.catNames || ["特辑"], titleIdx, exInits: indexChars(excerpt).inits };
    }
    const title = typeof p.title === "string" ? p.title : stripHtml(p.title && p.title.rendered);
    const excerpt = typeof p.excerpt === "string" ? p.excerpt : stripHtml(p.excerpt && p.excerpt.rendered);
    const ids = p.catIds || p.categories || [];
    const catNames = (p.catNames && p.catNames.length) ? p.catNames : ids.map((id) => catMap[id]).filter(Boolean);
    const catsFinal = catNames.length ? catNames : ["未分类"];
    return {
      id: p.id, href: `${pre}post.html?id=${p.id}`, title, excerpt, date: p.date || "",
      catNames: catsFinal, titleIdx: indexChars(title), exInits: indexChars(excerpt).inits,
    };
  };

  /* ---------- 样式：首次唤出时注入一次 ---------- */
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
.khud__item{position:relative;display:grid;grid-template-columns:4.4em 1fr auto;gap:10px;align-items:baseline;padding:10px 16px;cursor:pointer;transition:background-color .16s}
.khud__item::before{content:"";position:absolute;left:0;top:7px;bottom:7px;width:2px;background:var(--thread);opacity:0;transition:opacity .16s}
.khud__item.is-act,.khud__item:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.khud__item.is-act::before{opacity:1}
.khud__tag{font-family:var(--latin);font-style:italic;font-size:12.5px;letter-spacing:.04em;color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__title{font-size:14.5px;letter-spacing:.05em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__title mark{background:none;color:var(--thread);font-weight:600;border-bottom:1px solid color-mix(in srgb,var(--thread) 48%,transparent)}
.khud__sub{font-size:11.5px;letter-spacing:.12em;color:var(--ink-faint);white-space:nowrap;max-width:11em;overflow:hidden;text-overflow:ellipsis}
.khud__empty{padding:24px 16px;text-align:center;font-size:13px;letter-spacing:.12em;color:var(--ink-faint)}
.khud__foot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 16px;border-top:1px solid var(--rule);font-size:11px;letter-spacing:.1em;color:var(--ink-faint)}
.khud__hints{display:flex;gap:10px;flex-wrap:wrap}
.khud__hints code{font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:10.5px;color:var(--ink-soft)}
@media (max-width:560px){.khud{padding-top:14px}.khud__hints{display:none}.khud__item{grid-template-columns:3.8em 1fr auto;padding:11px 14px}}
`;
    document.head.appendChild(st);
  }

  /* ---------- 数据索引：优先零延迟读本地缓存，后台静默补全 ---------- */
  let posts = [];
  let cats = [];
  let catMap = {};
  let loadedFull = false;
  let loadingP = null;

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
  let root, input, listEl, statusEl;
  let rows = [], active = 0, isOpen = false, remoteTimer = 0, remoteSeq = 0;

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
          <input class="khud__in" type="text" autocomplete="off" spellcheck="false" placeholder="s 关键词 · s 分类 关键词 · ls · go · rand · ?">
          <button type="button" class="khud__esc" aria-label="关闭">ESC</button>
        </div>
        <ul class="khud__list" role="listbox"></ul>
        <div class="khud__foot">
          <span class="khud__stat"></span>
          <span class="khud__hints"><code>&#96; 开关</code><code>s 词</code><code>s 分类 词</code><code>ls</code><code>go</code><code>rand</code><code>?</code></span>
        </div>
      </div>`;
    document.body.appendChild(root);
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
      try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
      evaluate(input.value);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.ctrlKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        input.value = "";
        try { sessionStorage.removeItem("kata:hud:q"); } catch (err) {}
        evaluate("");
        return;
      }
      if (e.key === "ArrowDown") { e.preventDefault(); if (rows.length) select((active + 1) % rows.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); if (rows.length) select((active - 1 + rows.length) % rows.length); return; }
      if (e.key === "Enter") { e.preventDefault(); if (rows[active]) runRow(rows[active]); }
    });
    listEl.addEventListener("click", (e) => {
      const li = e.target.closest(".khud__item");
      if (!li) return;
      const r = rows[+li.dataset.i];
      if (r) runRow(r);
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
      listEl.innerHTML = `<li class="khud__empty">无匹配结果 · 试试 <code>?</code> 查看指令</li>`;
      return;
    }
    listEl.innerHTML = items.map((r, i) => `
      <li class="khud__item${i === 0 ? " is-act" : ""}" role="option" aria-selected="${i === 0}" data-i="${i}">
        <span class="khud__tag">${esc(r.tag)}</span>
        <span class="khud__title">${r.rawTitle ? r.rawTitle : hl(r.title, q, r.titleIdx)}</span>
        <span class="khud__sub">${esc(r.sub || "")}</span>
      </li>`).join("");
  }

  function setTheme(mode) {
    const map = { day: "day", "昼": "day", light: "day", night: "night", "夜": "night", dark: "night", story: "story", "随": "story", "随时段": "story", "随叙事": "story", auto: "story" };
    const v = map[(mode || "").toLowerCase()];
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
        if (seq !== remoteSeq || !isOpen || !Array.isArray(list) || !list.length) return;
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
      render(recent, posts.length ? `最近 ${posts.length} 篇 · 输入 s 关键词开始检索` : "加载索引中…", "");
      return;
    }
    const parts = s.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    // 1. 帮助
    if (cmd === "?" || cmd === "help" || cmd === "h") {
      render(HELP_ROWS.map((h) => ({ tag: h.tag, title: h.title, sub: h.sub, fill: h.fill, run: h.run })), "指令速查 · 点击或回车填入", "");
      return;
    }

    // 2. 主题切换
    if (cmd === "theme" || cmd === "t") {
      const arg = args[0] || "";
      const opts = [
        { tag: "theme", title: "昼 · 日间暖纸", sub: "day", action: () => { setTheme("day"); close(); } },
        { tag: "theme", title: "夜 · 深夜靛蓝", sub: "night", action: () => { setTheme("night"); close(); } },
        { tag: "theme", title: "随时段 · 自动流转", sub: "story", action: () => { setTheme("story"); close(); } },
      ];
      const matched = arg ? opts.filter((o) => o.sub.startsWith(arg.toLowerCase()) || o.title.includes(arg)) : opts;
      render(matched.length ? matched : opts, "回车切换纸色", "");
      return;
    }

    // 3. 随机漫步
    if (cmd === "rand" || cmd === "random") {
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

    // 4. 站内/站外直达
    if (cmd === "go" || cmd === "cd" || cmd === "open") {
      const q = args.join(" ").toLowerCase();
      const matched = DESTS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q) || d.keys.some((k) => k.includes(q)));
      render(matched.map((d) => ({ tag: d.ext ? "ext ↗" : "page", title: d.name, sub: d.sub, href: d.href, ext: d.ext })), `直达 ${matched.length} 处`, q);
      return;
    }

    // 5. 列表：ls 或 ls <分类>
    if (cmd === "ls" || cmd === "cat") {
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

    // 6. 搜索：s <关键词> 或 s <分类> <关键词>，或直接输入文字
    let tokens = (cmd === "s" || cmd === "search" || cmd === "find") ? args : parts;
    let catName = null;
    if (tokens.length >= 2) {
      const maybeCat = matchCategory(tokens[0]);
      if (maybeCat) { catName = maybeCat; tokens = tokens.slice(1); }
    } else if (tokens.length === 1 && (cmd === "s" || cmd === "search" || cmd === "find")) {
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
    if (typeof prefill === "string") input.value = prefill;
    evaluate(input.value);
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(input.value.length, input.value.length); });
    ensureIndex().then(() => { if (isOpen) evaluate(input.value); });
  }

  function close() {
    if (!root || !isOpen) return;
    isOpen = false;
    clearTimeout(remoteTimer);
    try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
    input.blur();
    root.classList.remove("is-open");
  }

  window.KataHUD = { open, close, toggle: () => (isOpen ? close() : open()) };
})();
