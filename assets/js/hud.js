/* ==========================================================================
   かたわれ時 — 极简终端 HUD（按需懒加载，首屏 0 字节开销）
   ========================================================================== */
(function () {
  "use strict";
  if (window.KataHUD) return;

  const inSub = /\/posts\//.test(location.pathname);
  const pre = inSub ? "../" : "";
  const API_BASE = ((window.KATA_CONFIG && window.KATA_CONFIG.api) || "https://api-worker.wh1te.top").replace(/\/$/, "");
  const AUTH_KEY = "kata:auth";

  const LOCAL_ESSAYS = (window.KataAPI && window.KataAPI.LOCAL) || [
    { id: "local:tasogare", local: true, href: "/posts/tasogare", title: "誰そ彼", excerpt: "光、时间与名字", date: "2026-10-04T17:30:00", catNames: ["特辑"] },
    { id: "local:two-cities", local: true, href: "/posts/two-cities", title: "两座城的色温", excerpt: "东京与糸守", date: "2026-10-04T12:15:00", catNames: ["特辑"] },
    { id: "local:kumihimo", local: true, href: "/posts/kumihimo", title: "组纽", excerpt: "结与时间", date: "2026-10-04T20:40:00", catNames: ["特辑"] },
  ];

  const DESTS = [
    { keys: ["home", "index", "sy", "首页", "/"], name: "首页", sub: "/", href: "/" },
    { keys: ["archive", "wk", "文库"], name: "文库", sub: "/archive", href: "/archive" },
    { keys: ["gallery", "hl", "画廊", "pixiv"], name: "画廊", sub: "/gallery", href: "/gallery" },
    { keys: ["bangumi", "zf", "追番", "bgm"], name: "追番", sub: "/bangumi", href: "/bangumi" },
    { keys: ["github", "gh"], name: "GitHub", sub: "github.com", href: "https://github.com/whte97284-hue", ext: true },
    { keys: ["bilibili", "bili", "b站"], name: "Bilibili", sub: "bilibili.com", href: "https://space.bilibili.com/551898501", ext: true },
  ];

  const HELP_ROWS = [
    { tag: "ai", title: "服务器 Agent", sub: "DeepSeek · 实时", fill: "ai " },
    { tag: "s", title: "搜索文章", sub: "s [分类] 词", fill: "s " },
    { tag: "wj", title: "文件库", sub: "R2 / OSS", fill: "wj", run: true },
    { tag: "zt", title: "服务状态", sub: "服务器 / 双源", fill: "zt", run: true },
    { tag: "sx", title: "刷新缓存", sub: "edge refresh", fill: "sx", run: true },
    { tag: "dl", title: "登录", sub: "tc 退出", fill: "dl", run: true },
    { tag: "ls", title: "分类", sub: "fl", fill: "ls" },
    { tag: "go", title: "直达", sub: "tz", fill: "go " },
    { tag: "t", title: "纸色", sub: "昼 / 夜 / 随", fill: "t " },
    { tag: "sj", title: "随机", sub: "rand", fill: "sj", run: true },
    { tag: "cl", title: "清日志", sub: "Ctrl+L", fill: "cl", run: true },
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
  const nowTs = () => {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
  };
  const LOG_KEY = "kata:hud:log";

  /* ---------- 鉴权 ---------- */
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

  /* ---------- 零词库拼音检索 ---------- */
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

  /* ---------- 样式：极简克制 + 贴左真实终端日志 ---------- */
  function injectStyle() {
    if (document.getElementById("kata-hud-style")) return;
    const st = document.createElement("style");
    st.id = "kata-hud-style";
    st.textContent = `
html.khud-lock{overscroll-behavior:none}
.khud{position:fixed;top:0;left:0;right:0;height:100dvh;z-index:160;display:grid;place-items:start center;padding:clamp(56px,13vh,140px) 16px 24px;background:color-mix(in srgb,var(--bg) 28%,rgb(6 12 30 / .28));backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;pointer-events:none;touch-action:none;overscroll-behavior:none;-webkit-tap-highlight-color:transparent;transition:opacity .18s cubic-bezier(.16,1,.3,1)}
.khud.is-open{opacity:1;pointer-events:auto}
.khud__box{width:min(92vw,540px);max-height:calc(100% - 8px);display:flex;flex-direction:column;background:color-mix(in srgb,var(--bg) 94%,transparent);backdrop-filter:blur(18px) saturate(1.1);-webkit-backdrop-filter:blur(18px) saturate(1.1);color:var(--ink);border:1px solid var(--rule);border-radius:3px;box-shadow:0 28px 80px -28px rgb(6 12 30 / .38),inset 0 1px 0 color-mix(in srgb,var(--ink) 4%,transparent);overflow:hidden;transform:translateY(-6px) scale(.99);will-change:transform,opacity;transition:transform .24s cubic-bezier(.16,1,.3,1),width .3s cubic-bezier(.16,1,.3,1)}
.khud__box.is-ai{width:min(94vw,660px)}
.khud__box.is-ai .khud__log{display:none}
.khud.is-open .khud__box{transform:none}
.khud__box.is-shake{animation:khudShake .24s cubic-bezier(.36,.07,.19,.97)}
.khud__bar{position:relative;flex:none;display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--rule);touch-action:none}
.khud__bar::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,var(--thread),transparent);opacity:0;transform:translateX(-100%);pointer-events:none;transition:opacity .24s ease}
.khud__bar.is-loading::after{opacity:.72;animation:khudLoad 1.05s cubic-bezier(.4,0,.2,1) infinite}
.khud__prompt{flex:none;color:var(--thread);font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:13.5px;font-weight:600;line-height:1;transition:opacity .14s ease}
.khud__prompt.is-swap{opacity:.35}
.khud__in{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--ink);caret-color:var(--thread);font-family:var(--serif);font-size:14.5px;letter-spacing:.03em;line-height:1.4;-webkit-appearance:none;appearance:none;border-radius:0}
.khud__clr{flex:none;width:22px;height:22px;margin:-4px -4px -4px 0;padding:0;border:0;background:none;color:var(--ink-faint);font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:14px;line-height:1;cursor:pointer;display:grid;place-items:center;border-radius:2px;opacity:0;pointer-events:none;transform:scale(.86);transition:opacity .14s ease,transform .14s ease,color .14s ease}
.khud__clr.is-show{opacity:.65;pointer-events:auto;transform:none}
.khud__clr:hover{opacity:1;color:var(--ink)}
.khud__clr:active{transform:scale(.9)}
.khud__listWrap{position:relative;flex:0 1 auto;min-height:0;overflow:hidden;transition:height .22s cubic-bezier(.16,1,.3,1)}
.khud__listWrap.is-empty{display:none}
.khud__cursor{position:absolute;left:0;top:0;width:2px;height:20px;background:var(--thread);pointer-events:none;opacity:0;transform:translate3d(0,0,0);transition:transform .15s cubic-bezier(.16,1,.3,1),height .15s cubic-bezier(.16,1,.3,1),opacity .14s ease;z-index:2}
.khud__list{position:relative;list-style:none;margin:0;padding:4px 0;max-height:min(48vh,320px);overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;text-align:left;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ink) 18%,transparent) transparent;transition:opacity .16s ease}
.khud__list.has-top{-webkit-mask-image:linear-gradient(to bottom,transparent,#000 14px,#000);mask-image:linear-gradient(to bottom,transparent,#000 14px,#000)}
.khud__list.has-bot{-webkit-mask-image:linear-gradient(to bottom,#000,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(to bottom,#000,#000 calc(100% - 14px),transparent)}
.khud__list.has-top.has-bot{-webkit-mask-image:linear-gradient(to bottom,transparent,#000 14px,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(to bottom,transparent,#000 14px,#000 calc(100% - 14px),transparent)}
.khud__list.is-busy{opacity:.42;pointer-events:none}
.khud__list.is-fade{animation:khudFade .15s ease-out}
.khud__list::-webkit-scrollbar,.khud__log::-webkit-scrollbar{width:3px;height:3px}
.khud__list::-webkit-scrollbar-track,.khud__log::-webkit-scrollbar-track{background:transparent}
.khud__list::-webkit-scrollbar-thumb,.khud__log::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--ink) 20%,transparent);border-radius:2px}
.khud__list::-webkit-scrollbar-thumb:hover,.khud__log::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--ink) 36%,transparent)}
.khud__list::-webkit-scrollbar-button,.khud__log::-webkit-scrollbar-button{display:none;width:0;height:0}
@keyframes khudFade{from{opacity:.25}to{opacity:1}}
@keyframes khudLogIn{from{opacity:0;transform:translate3d(0,2px,0)}to{opacity:1;transform:none}}
@keyframes khudLoad{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@keyframes khudPulse{0%,100%{opacity:.28}50%{opacity:.78}}
@keyframes khudShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}60%{transform:translateX(3px)}85%{transform:translateX(-1.5px)}}
.khud__item{position:relative;display:grid;grid-template-columns:3.1em minmax(0,1fr) auto;gap:12px;align-items:center;padding:9px 16px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background-color .14s ease,opacity .1s ease;text-align:left}
.khud__item.is-sep{margin-top:4px;padding-top:11px;border-top:1px solid var(--rule)}
.khud__item.is-act-row .khud__title{color:var(--ink-soft);font-size:13px}
.khud__item.is-act{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.khud__item:active{background:color-mix(in srgb,var(--ink) 9%,transparent)}
.khud__tag{font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:11.5px;color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:color .14s ease}
.khud__item.is-act .khud__tag{color:var(--ink-soft)}
.khud__title{min-width:0;font-size:14px;letter-spacing:.03em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__title mark{background:none;color:var(--thread);font-weight:600;border-bottom:1px solid color-mix(in srgb,var(--thread) 48%,transparent)}
.khud__sub{font-family:var(--mono,ui-monospace,Consolas,monospace);font-variant-numeric:tabular-nums;font-size:11px;color:var(--ink-faint);text-align:right;white-space:nowrap;max-width:17em;overflow:hidden;text-overflow:ellipsis;transition:opacity .16s ease,color .16s ease}
.khud__sub.is-tick{opacity:.35}
.khud__sub.is-wait{animation:khudPulse 1.1s ease-in-out infinite}
.khud__sub.is-err{color:var(--thread)}
.khud__log{flex:none;margin:0;padding:7px 16px;list-style:none;border-top:1px solid var(--rule);font-family:var(--mono,ui-monospace,Consolas,monospace);font-variant-numeric:tabular-nums;font-size:11px;line-height:1.7;color:var(--ink-faint);text-align:left;max-height:112px;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ink) 18%,transparent) transparent}
.khud__ai{position:relative;flex:none;height:0;overflow-x:hidden;overflow-y:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;padding:0;text-align:left;font-family:var(--serif);font-size:13.5px;line-height:1.76;color:var(--ink);word-break:break-word;will-change:height;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ink) 18%,transparent) transparent}
.khud__ai[hidden]{display:none}
.khud__ai.has-top{-webkit-mask-image:linear-gradient(to bottom,transparent,#000 14px,#000);mask-image:linear-gradient(to bottom,transparent,#000 14px,#000)}
.khud__ai.has-bot{-webkit-mask-image:linear-gradient(to bottom,#000,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(to bottom,#000,#000 calc(100% - 14px),transparent)}
.khud__ai.has-top.has-bot{-webkit-mask-image:linear-gradient(to bottom,transparent,#000 14px,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(to bottom,transparent,#000 14px,#000 calc(100% - 14px),transparent)}
.khud__ai::-webkit-scrollbar{width:3px;height:3px}
.khud__ai::-webkit-scrollbar-track{background:transparent}
.khud__ai::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--ink) 20%,transparent);border-radius:2px}
.khud__aiInner{padding:11px 16px 14px;opacity:1;transform:none;transition:opacity .26s cubic-bezier(.16,1,.3,1),transform .28s cubic-bezier(.16,1,.3,1)}
.khud__ai.is-empty .khud__aiInner{opacity:0;transform:translate3d(0,3px,0)}
.khud__aiInner.is-swap{opacity:.18;transform:translate3d(0,2px,0);transition:none}
.khud__aiHist{margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed var(--rule)}
.khud__aiHist:empty{display:none}
.khud__aiTurn{border-left:1.5px solid var(--rule);padding-left:10px;margin:0 0 6px;transition:border-color .24s ease,margin-bottom .32s cubic-bezier(.16,1,.3,1)}
.khud__aiTurn:last-child{margin-bottom:0}
.khud__aiTurn.is-open{border-left-color:color-mix(in srgb,var(--thread) 48%,var(--rule));margin-bottom:10px}
.khud__aiTurn.is-open:last-child{margin-bottom:0}
.khud__aiTurnBtn{width:100%;border:0;background:none;display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;padding:2px 0;font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:11.5px;line-height:1.45;color:var(--ink-faint);text-align:left;user-select:none;-webkit-user-select:none;transition:color .16s ease}
.khud__aiTurnBtn:hover,.khud__aiTurn.is-open > .khud__aiTurnBtn{color:var(--ink-soft)}
.khud__aiTurnQ{min-width:0;display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__aiTurnQ::before{content:"▸";flex:none;opacity:.58;display:inline-block;transition:transform .26s cubic-bezier(.16,1,.3,1),opacity .2s ease}
.khud__aiTurn.is-open .khud__aiTurnQ::before{transform:rotate(90deg);opacity:.85}
.khud__aiTurnMeta{flex:none;font-size:10.5px;opacity:.75;white-space:nowrap}
.khud__aiTurnClip{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .34s cubic-bezier(.16,1,.3,1),opacity .24s cubic-bezier(.16,1,.3,1)}
.khud__aiTurn.is-open > .khud__aiTurnClip{grid-template-rows:1fr;opacity:1}
.khud__aiTurnBody{min-height:0;overflow:hidden;padding:0;transform:translate3d(0,-6px,0);transition:padding .34s cubic-bezier(.16,1,.3,1),transform .34s cubic-bezier(.16,1,.3,1)}
.khud__aiTurn.is-open > .khud__aiTurnClip > .khud__aiTurnBody{padding:6px 0 4px;transform:none}
.khud__aiPrompt{margin:0 0 8px;font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:12px;line-height:1.55;color:var(--ink-soft);display:flex;gap:6px;align-items:baseline;animation:khudBlockIn .2s cubic-bezier(.16,1,.3,1)}
.khud__aiPrompt::before{content:">";color:var(--thread);opacity:.78;flex:none}
.khud__aiPrompt[hidden]{display:none}
.khud__aiTools{margin:0 0 8px;padding:2px 0 2px 10px;border-left:1.5px solid var(--rule);display:flex;flex-direction:column;gap:4px;font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:11px;line-height:1.48}
.khud__aiTools:empty{display:none}
.khud__aiToolsFold{margin-bottom:2px}
.khud__aiToolsFold > summary{list-style:none;cursor:pointer;color:var(--ink-faint);font-size:10.5px;user-select:none;-webkit-user-select:none;transition:color .15s ease}
.khud__aiToolsFold > summary::-webkit-details-marker{display:none}
.khud__aiToolsFold > summary:hover{color:var(--ink-soft)}
.khud__aiToolsFold > summary::before{content:"▸";display:inline-block;margin-right:5px;opacity:.58;transition:transform .2s cubic-bezier(.16,1,.3,1)}
.khud__aiToolsFold[open] > summary::before{transform:rotate(90deg)}
.khud__aiToolsFoldBody{display:flex;flex-direction:column;gap:4px;margin-top:4px;padding-bottom:3px;border-bottom:1px dashed var(--rule)}
.khud__aiToolsFold[open] > .khud__aiToolsFoldBody{animation:khudDetailIn .2s cubic-bezier(.16,1,.3,1)}
.khud__aiTool{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;gap:7px;align-items:baseline;transition:opacity .18s ease}
.khud__aiTool.is-in{animation:khudToolIn .22s cubic-bezier(.16,1,.3,1)}
.khud__aiTool.is-active .khud__aiTName{color:var(--ink)}
.khud__aiBadge{font-size:10px;letter-spacing:.03em;padding:0 4px;border-radius:2px;border:1px solid var(--rule);color:var(--ink-faint);line-height:1.45;text-transform:lowercase;transition:border-color .2s ease,color .2s ease}
.khud__aiBadge.is-skill{border-color:color-mix(in srgb,var(--thread) 42%,transparent);color:var(--thread)}
.khud__aiBadge.is-mcp{border-color:color-mix(in srgb,var(--ink-soft) 32%,transparent);color:var(--ink-soft)}
.khud__aiTName{color:var(--ink-soft);font-weight:500;white-space:nowrap;transition:color .16s ease}
.khud__aiTArg{color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__aiTStat{font-variant-numeric:tabular-nums;font-size:10.5px;color:var(--ink-faint);white-space:nowrap;transition:color .18s ease}
.khud__aiTStat.is-run{color:var(--ink-soft)}
.khud__aiTStat.is-ok{color:#5a8f69}
.khud__aiTStat.is-err{color:var(--thread)}
.khud__aiThink{margin:0 0 9px;padding-left:10px;border-left:1.5px solid var(--rule);font-size:12px;color:var(--ink-faint);transition:border-color .2s ease}
.khud__aiThink[hidden]{display:none}
.khud__aiThink.is-live{border-left-color:color-mix(in srgb,var(--thread) 40%,var(--rule))}
.khud__aiThink > summary{list-style:none;cursor:pointer;font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:11px;user-select:none;-webkit-user-select:none;padding:1px 0;transition:color .16s ease}
.khud__aiThink > summary::-webkit-details-marker{display:none}
.khud__aiThink > summary:hover{color:var(--ink-soft)}
.khud__aiThink > summary::before{content:"▸";display:inline-block;margin-right:5px;opacity:.58;transition:transform .2s cubic-bezier(.16,1,.3,1)}
.khud__aiThink[open] > summary::before{transform:rotate(90deg);opacity:.85}
.khud__aiThink.is-live > summary{color:var(--ink-soft)}
.khud__aiThinkBody{margin-top:5px;max-height:168px;overflow-y:auto;white-space:pre-wrap;font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:11.5px;line-height:1.6;color:var(--ink-faint);scrollbar-width:thin}
.khud__aiThink[open] > .khud__aiThinkBody{animation:khudDetailIn .22s cubic-bezier(.16,1,.3,1)}
.khud__md{color:var(--ink);letter-spacing:.015em}
.khud__md:empty{display:none}
.khud__md > .is-in,.khud__md li.is-in{animation:khudBlockIn .18s cubic-bezier(.16,1,.3,1)}
@keyframes khudBlockIn{from{opacity:.52;transform:translate3d(0,2px,0)}to{opacity:1;transform:none}}
@keyframes khudDetailIn{from{opacity:0;transform:translate3d(0,-3px,0)}to{opacity:1;transform:none}}
@keyframes khudToolIn{from{opacity:0;transform:translate3d(-3px,0,0)}to{opacity:1;transform:none}}
.khud__md > :first-child{margin-top:0}
.khud__md > :last-child{margin-bottom:0}
.khud__md p{margin:0 0 .62em}
.khud__md h1,.khud__md h2,.khud__md h3,.khud__md h4{margin:.95em 0 .42em;font-family:var(--serif);font-weight:600;line-height:1.4;color:var(--ink)}
.khud__md h1{font-size:15px;padding-bottom:4px;border-bottom:1px solid var(--rule)}
.khud__md h2{font-size:14.2px;padding-bottom:3px;border-bottom:1px solid color-mix(in srgb,var(--rule) 70%,transparent)}
.khud__md h3{font-size:13.5px}
.khud__md h4{font-size:13px;color:var(--ink-soft)}
.khud__md ul,.khud__md ol{margin:.35em 0 .68em;padding-left:1.35em}
.khud__md li{margin:.18em 0}
.khud__md li::marker{color:var(--ink-faint)}
.khud__md blockquote{margin:.5em 0;padding:2px 0 2px 10px;border-left:2px solid color-mix(in srgb,var(--thread) 44%,var(--rule));color:var(--ink-soft)}
.khud__md hr{border:0;border-top:1px solid var(--rule);margin:.85em 0}
.khud__md strong{font-weight:600;color:var(--ink)}
.khud__md em{font-style:italic}
.khud__md del{opacity:.65}
.khud__md a{color:var(--ink);text-decoration:none;border-bottom:1px solid color-mix(in srgb,var(--thread) 52%,transparent);transition:color .14s ease,border-color .14s ease}
.khud__md a:hover{color:var(--thread);border-bottom-color:var(--thread)}
.khud__md code{font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:12px;padding:1px 4px;border-radius:2px;background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink)}
.khud__codeWrap{margin:.6em 0;border:1px solid var(--rule);border-radius:2px;background:color-mix(in srgb,var(--ink) 3%,transparent);overflow:hidden}
.khud__codeBar{display:flex;justify-content:space-between;align-items:center;padding:4px 10px;border-bottom:1px solid var(--rule);font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:10.5px;color:var(--ink-faint)}
.khud__copy{padding:0;border:0;background:none;color:var(--ink-faint);font:inherit;cursor:pointer;transition:color .14s ease}
.khud__copy:hover{color:var(--ink)}
.khud__copy.is-ok{color:#5a8f69}
.khud__codeWrap pre{margin:0;padding:9px 11px;overflow-x:auto;font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:12px;line-height:1.58;tab-size:2;scrollbar-width:thin}
.khud__codeWrap pre code{padding:0;background:none;border-radius:0;font-size:inherit}
.khud__tblWrap{margin:.6em 0;overflow-x:auto;border:1px solid var(--rule);border-radius:2px}
.khud__tbl{width:100%;border-collapse:collapse;font-size:12px;line-height:1.55}
.khud__tbl th,.khud__tbl td{padding:5px 9px;border-bottom:1px solid var(--rule);text-align:left;vertical-align:top}
.khud__tbl tr:last-child td{border-bottom:0}
.khud__tbl th{font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:11px;font-weight:500;color:var(--ink-soft);background:color-mix(in srgb,var(--ink) 3%,transparent);white-space:nowrap}
.khud__aiCur{display:inline-block;width:1.5px;height:.95em;vertical-align:-.12em;margin-left:2px;background:var(--thread);opacity:.78;animation:khudBlink 1s ease-in-out infinite}
.khud__aiCur.is-typing{animation:none;opacity:.82}
@keyframes khudBlink{0%,100%{opacity:.82}50%{opacity:.14}}
.khud__aiErr{font-family:var(--mono,ui-monospace,Consolas,monospace);font-size:12px;color:var(--thread);line-height:1.6}
.khud__item.is-err-row .khud__tag,.khud__item.is-err-row .khud__title{color:var(--thread)}
.khud__log:empty{display:none}
.khud__log li{display:grid;grid-template-columns:5.2em auto minmax(0,1fr);gap:8px;align-items:baseline}
.khud__log li.is-new{animation:khudLogIn .16s cubic-bezier(.16,1,.3,1)}
.khud__logTime{opacity:.62}
.khud__logCmd{font-weight:500;color:var(--ink-soft);white-space:nowrap}
.khud__logOut{color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__logOut.is-err{color:var(--thread)}
.khud__logCnt{margin-left:5px;opacity:.6;font-size:10px}
.khud__foot{flex:none;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:6px 15px;border-top:1px solid var(--rule);font-family:var(--mono,ui-monospace,"SFMono-Regular",Menlo,Consolas),var(--serif);font-variant-numeric:tabular-nums;font-size:10.5px;font-weight:400;line-height:1.2;letter-spacing:.015em;color:var(--ink-faint);text-align:left;touch-action:none}
.khud__statL{min-width:0;display:inline-flex;align-items:center;height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.khud__statL[hidden]{display:none}
.khud__aiFootL{min-width:0;display:inline-flex;align-items:center;gap:8px;height:18px;white-space:nowrap;overflow:hidden}
.khud__aiFootL[hidden]{display:none}
.khud__fModel{color:var(--ink-soft);display:inline-flex;align-items:center;gap:4px;height:18px;transition:color .14s ease,opacity .18s ease}
.khud__fModel.is-swap{opacity:.42}
.khud__chev{flex:none;width:8.5px;height:8.5px;opacity:.55;transition:transform .22s cubic-bezier(.16,1,.3,1),opacity .18s ease}
.khud__fModel.is-open .khud__chev{transform:rotate(180deg);opacity:.9}
.khud__fDiv{flex:none;width:1px;height:9px;background:var(--rule);opacity:.85;align-self:center}
.khud__fDiv[hidden]{display:none}
.khud__pop{position:fixed;z-index:165;width:min(220px,calc(100vw - 24px));background:color-mix(in srgb,var(--bg) 97%,transparent);backdrop-filter:blur(18px) saturate(1.1);-webkit-backdrop-filter:blur(18px) saturate(1.1);border:1px solid var(--rule);border-radius:4px;box-shadow:0 16px 42px -16px rgb(6 12 30 / .36);padding:5px 0;font-family:var(--mono,ui-monospace,"SFMono-Regular",Menlo,Consolas),var(--serif);font-variant-numeric:tabular-nums;font-size:11px;letter-spacing:.01em;color:var(--ink);text-align:left;visibility:hidden;opacity:0;pointer-events:none;transform:translate3d(0,8px,0) scale(.96);transform-origin:bottom left;will-change:transform,opacity;transition:opacity .19s cubic-bezier(.16,1,.3,1),transform .24s cubic-bezier(.16,1,.3,1),visibility 0s linear .24s}
.khud__pop.is-down{transform:translate3d(0,-8px,0) scale(.96);transform-origin:top left}
.khud__pop.is-open{visibility:visible;opacity:1;pointer-events:auto;transform:translate3d(0,0,0) scale(1);transition:opacity .2s cubic-bezier(.16,1,.3,1),transform .25s cubic-bezier(.16,1,.3,1),visibility 0s linear 0s}
.khud__popGrp{padding:5px 12px 3px;font-size:9.5px;letter-spacing:.03em;color:var(--ink-faint);display:flex;justify-content:space-between;align-items:center}
.khud__popGrp + .khud__popGrp,.khud__popSep{border-top:1px solid var(--rule);margin-top:4px;padding-top:6px}
.khud__popMeta{font-size:9.5px;color:var(--ink-faint);opacity:.82}
.khud__popLock{font-size:9.5px;color:var(--thread);opacity:.78}
.khud__popItem{width:100%;display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:8px;align-items:center;padding:5.5px 12px;border:0;background:none;color:var(--ink);font:inherit;text-align:left;cursor:pointer;transition:background-color .13s ease,color .13s ease,transform .12s ease}
.khud__popItem:hover:not(.is-locked){background:color-mix(in srgb,var(--ink) 5%,transparent)}
.khud__popItem:active:not(.is-locked){transform:scale(.99)}
.khud__popItem.is-locked{opacity:.4;cursor:not-allowed}
.khud__popDot{width:4px;height:4px;border-radius:50%;background:transparent;justify-self:center;transition:background-color .16s ease}
.khud__popItem.is-cur .khud__popDot{background:var(--thread)}
.khud__popItem.is-cur .khud__popLbl{color:var(--ink);font-weight:500}
.khud__popLbl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ink-soft)}
.khud__popSub{font-size:9.5px;color:var(--ink-faint);white-space:nowrap}
.khud__aiStat{min-width:0;display:inline-flex;align-items:center;gap:6px;height:18px;color:var(--ink-faint);white-space:nowrap;overflow:hidden}
.khud__aiStat[hidden]{display:none}
.khud__ring{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;cursor:default;transition:opacity .22s ease}
.khud__ring[hidden]{display:none}
.khud__ring.is-pending{opacity:.42}
.khud__ring svg{width:12px;height:12px;display:block;overflow:visible}
.khud__ringBg{fill:none;stroke:color-mix(in srgb,var(--ink) 13%,transparent);stroke-width:2.5}
.khud__ringFg{fill:none;stroke:#d49a18;stroke-width:2.5;stroke-linecap:round;transform:rotate(-90deg);transform-origin:9px 9px;stroke-dasharray:38.96;stroke-dashoffset:38.96;transition:stroke-dashoffset .55s cubic-bezier(.16,1,.3,1),stroke .25s ease,stroke-opacity .22s ease}
html[data-theme="night"] .khud__ringFg,html[data-phase="yoru"]:not([data-theme="day"]) .khud__ringFg{stroke:#f0c43e}
.khud__ringFg.is-low{stroke:var(--thread)!important}
.khud__tokTxt{display:inline-flex;align-items:baseline;gap:3px;font:inherit;color:var(--ink-faint)}
.khud__bal{display:inline-flex;align-items:baseline;gap:1px;font:inherit;color:var(--ink-faint);opacity:.82}
.khud__bal[hidden]{display:none}
.khud__balCur{font-size:9px;opacity:.7}
.khud__aiFoot{flex:none;display:inline-flex;align-items:center;gap:6px;height:18px;white-space:nowrap}
.khud__aiFoot[hidden]{display:none}
.khud__fBtn{display:inline-flex;align-items:center;height:18px;padding:0;border:0;background:none;color:var(--ink-faint);font:inherit;cursor:pointer;white-space:nowrap;transition:color .14s ease,opacity .14s ease}
.khud__fBtn:hover{color:var(--ink)}
.khud__fBtn.is-accent{color:var(--thread)}
.khud__fBtn[hidden]{display:none}
.khud__fSep{display:inline-flex;align-items:center;height:18px;opacity:.38;user-select:none}
.khud__fSep[hidden]{display:none}
.khud__statR{flex:none;display:inline-flex;align-items:center;gap:6px;height:18px;white-space:nowrap}
.khud__statR[hidden]{display:none}
.khud__statR::before{content:"";width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.45;transition:background-color .2s ease,opacity .2s ease}
.khud__statR[data-on="1"]::before{background:#5a8f69;opacity:.9}
@media (max-width:640px),(hover:none) and (pointer:coarse){
  .khud{padding:max(10px,env(safe-area-inset-top)) 10px 10px}
  .khud__box,.khud__box.is-ai{width:100%}
  .khud__bar{padding:11px 14px}
  .khud__in{font-size:16px}
  .khud__clr{width:28px;height:28px;font-size:16px}
  .khud__item{grid-template-columns:2.9em minmax(0,1fr) auto;gap:10px;padding:12px 14px;min-height:44px;align-items:center}
  .khud__aiInner{padding:9px 14px 12px}
  .khud__log{max-height:80px;padding:6px 14px}
  .khud__foot{padding:7px 14px;gap:8px}
  .khud__aiFoot{gap:7px}
  .khud__tokUnit,.khud__bal,.khud__balSep{display:none}
}
@media (prefers-reduced-motion:reduce){
  .khud,.khud__box,.khud__cursor,.khud__listWrap,.khud__prompt,.khud__clr,.khud__item,.khud__sub,.khud__aiCur,.khud__aiInner,.khud__aiTurn,.khud__aiTurnClip,.khud__aiTurnBody,.khud__aiTurnQ::before,.khud__aiThink,.khud__aiTool,.khud__pop,.khud__ringFg,.khud__fModel,.khud__chev,.khud__md > .is-in{transition:none!important;animation:none!important}
  .khud__bar.is-loading::after,.khud__log li.is-new,.khud__aiTurn[open] > .khud__aiTurnBody,.khud__aiThink[open] > .khud__aiThinkBody,.khud__aiToolsFold[open] > .khud__aiToolsFoldBody{animation:none!important}
}
`;
    document.head.appendChild(st);
  }

  /* ---------- 数据索引 ---------- */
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

  /* ---------- DOM 与终端状态 ---------- */
  let root, boxEl, barEl, promptEl, input, clearBtn, listWrap, cursorEl, listEl, aiEl, logEl, statLeft, statRight;
  let aiFootL, aiModelBtn, aiModelLbl, aiStatWrap, aiRingWrap, aiRingFg, aiTokTxt, aiTokNum, aiBalSep, aiBalEl, aiBalNum, aiPopEl;
  let aiFootEl, aiJumpBtn, aiCtxBtn, aiCtxSep, aiSessBtn, aiNewBtn;
  let rows = [], active = 0, isOpen = false, remoteTimer = 0, remoteSeq = 0;
  let mode = "normal"; // normal | auth | vault | file | ops | confirm | ai
  let authTarget = null, authBusy = false, lastInputAt = 0, lastKeyNavAt = 0, confirmDel = null;
  const aiState = {
    running: false, model: "deepseek-flash", effort: "low", engine: "claude", agyModel: "gemini-4-neon-medium",
    engineLocked: false, lockedEngine: null,
    sessionId: null, sessionTitle: "", sessionArchived: false, warm: false, dnsIp: "",
    skills: [], sessionsCount: 0, archivedCount: 0, controller: null,
    prompt: "", text: "", thinking: "", tools: [], err: "",
    history: [], lastMs: 0, ttftMs: 0, cacheRead: 0,
    usage: { ctxTokens: 0, ctxLimit: 1000000, turnIn: 0, turnOut: 0, cacheRead: 0, totalIn: 0, totalOut: 0, totalCache: 0 },
    quota: { agy: null, deepseek: null, updatedAt: 0 },
    startedAt: 0, thinkStartAt: 0, thinkEndAt: 0,
    showHelp: false, ctxExpanded: false, userToggledThink: false,
    sessionsList: null, sessionsLoading: false,
  };
  let logs = (() => {
    try { const j = JSON.parse(sessionStorage.getItem(LOG_KEY) || "[]"); return Array.isArray(j) ? j.slice(-12) : []; } catch (e) { return []; }
  })();
  const vault = { prefix: "", dirs: [], files: [], selected: null, probe: null, treeFiles: [], treeDirs: [], treeLoaded: false, treeLoading: null };

  function saveLogs() { try { sessionStorage.setItem(LOG_KEY, JSON.stringify(logs)); } catch (e) {} }
  function logItemEl(l, isNew) {
    const li = document.createElement("li");
    if (isNew) li.className = "is-new";
    const cnt = l.n > 1 ? `<span class="khud__logCnt">×${l.n}</span>` : "";
    li.innerHTML = `<span class="khud__logTime">${esc(l.t)}</span><span class="khud__logCmd">${l.cmd ? "$ " + esc(l.cmd) : "$"}</span><span class="khud__logOut${l.isErr ? " is-err" : ""}">${esc(l.out)}${cnt}</span>`;
    return li;
  }
  function pushLog(cmd, out, isErr = false) {
    const t = nowTs();
    const last = logs[logs.length - 1];
    if (last && last.cmd === cmd && last.out === out && last.isErr === isErr) {
      last.t = t;
      last.n = (last.n || 1) + 1;
      saveLogs();
      if (logEl && logEl.lastElementChild) {
        const tm = logEl.lastElementChild.querySelector(".khud__logTime");
        const oo = logEl.lastElementChild.querySelector(".khud__logOut");
        if (tm) tm.textContent = t;
        if (oo) oo.innerHTML = `${esc(out)}<span class="khud__logCnt">×${last.n}</span>`;
        logEl.scrollTop = logEl.scrollHeight;
      }
      return;
    }
    const entry = { t, cmd, out, isErr, n: 1 };
    logs.push(entry);
    if (logs.length > 12) logs.shift();
    saveLogs();
    if (!logEl) return;
    while (logEl.children.length >= 12) logEl.firstElementChild.remove();
    logEl.appendChild(logItemEl(entry, true));
    logEl.scrollTop = logEl.scrollHeight;
    if (isOpen) requestAnimationFrame(syncViewport);
  }
  function clearLogs() {
    logs = [];
    saveLogs();
    if (logEl) logEl.innerHTML = "";
    if (isOpen) requestAnimationFrame(syncViewport);
  }
  function hydrateLogDom() {
    if (!logEl || logEl.children.length === logs.length) return;
    logEl.innerHTML = "";
    logs.forEach((l) => logEl.appendChild(logItemEl(l, false)));
    logEl.scrollTop = logEl.scrollHeight;
  }

  function setLoading(on) { if (barEl) barEl.classList.toggle("is-loading", !!on); }
  function shakeBox() {
    if (!boxEl) return;
    boxEl.classList.remove("is-shake");
    void boxEl.offsetWidth;
    boxEl.classList.add("is-shake");
  }
  function syncClearBtn() {
    if (clearBtn && input) clearBtn.classList.toggle("is-show", input.value.length > 0);
  }
  function syncListMask() {
    if (!listEl) return;
    const over = listEl.scrollHeight > listEl.clientHeight + 2;
    listEl.classList.toggle("has-top", over && listEl.scrollTop > 4);
    listEl.classList.toggle("has-bot", over && listEl.scrollTop + listEl.clientHeight < listEl.scrollHeight - 4);
  }

  function currentLockedEngine() {
    if (aiState.engineLocked && aiState.lockedEngine) return aiState.lockedEngine;
    if (aiState.sessionId && aiState.history && aiState.history.length > 0) return aiState.engine;
    return null;
  }
  function fmtTok(n) {
    const v = Math.max(0, Math.round(Number(n) || 0));
    if (v >= 1000000) {
      const m = v / 1000000;
      const s = m.toFixed(m >= 10 || Math.abs(m - Math.round(m)) < 0.05 ? 0 : 1);
      return `${s.replace(/\.0$/, "")}M`;
    }
    if (v >= 1000) {
      const k = v / 1000;
      const s = k.toFixed(Math.abs(k - Math.round(k)) < 0.05 ? 0 : 1);
      return `${s.replace(/\.0$/, "")}K`;
    }
    return String(v);
  }
  function fmtResetTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const p2 = (x) => String(x).padStart(2, "0");
    const now = new Date();
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    return sameDay ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  }
  const RING_CIRC = 38.96;
  function renderAiFooterTelemetry() {
    if (!aiFootL) return;
    const label = shortModelName(aiState.model, aiState.engine, aiState.effort);
    if (aiModelLbl) aiModelLbl.textContent = label;
    else if (aiModelBtn) aiModelBtn.textContent = label;
    const u = aiState.usage || {};
    const ctx = Number(u.ctxTokens) || 0;
    const lim = Number(u.ctxLimit) || 1000000;
    const tot = (Number(u.totalIn) || 0) + (Number(u.totalOut) || 0);
    const turns = Array.isArray(aiState.history) ? aiState.history.length : 0;
    const isAgy = aiState.engine === "agy";
    const agyQ = aiState.quota && aiState.quota.agy;
    const dsQ = aiState.quota && aiState.quota.deepseek;
    if (aiStatWrap) {
      aiStatWrap.hidden = false;
      if (aiRingWrap && aiRingFg) {
        if (isAgy) {
          aiRingWrap.hidden = false;
          const wk = agyQ && agyQ.weekly;
          const fh = agyQ && agyQ.fiveHour;
          if (wk) {
            const rem = Math.max(0, Math.min(1, Number(wk.remaining) || 0));
            aiRingWrap.classList.remove("is-pending");
            aiRingFg.style.strokeDashoffset = (RING_CIRC * (1 - rem)).toFixed(2);
            aiRingFg.style.strokeOpacity = rem > 0.004 ? "1" : "0";
            aiRingFg.classList.toggle("is-low", rem < 0.2);
            const wkReset = fmtResetTime(wk.resetTime);
            const fhReset = fh ? fmtResetTime(fh.resetTime) : "";
            aiRingWrap.title = [
              `周额度剩余 ${wk.pct}%${wkReset ? `（重置 ${wkReset}）` : ""}`,
              fh ? `5h 剩余 ${fh.pct}%${fhReset ? `（重置 ${fhReset}）` : ""}` : "",
            ].filter(Boolean).join(" · ");
          } else {
            aiRingWrap.classList.add("is-pending");
            aiRingFg.style.strokeDashoffset = String(RING_CIRC);
            aiRingFg.style.strokeOpacity = "0";
            aiRingFg.classList.remove("is-low");
            aiRingWrap.title = "正在同步 Antigravity 周额度…";
          }
        } else {
          aiRingWrap.hidden = true;
        }
      }
      if (aiTokNum) aiTokNum.textContent = `${fmtTok(ctx)} / ${fmtTok(lim)}`;
      if (aiBalEl) {
        const showBal = !isAgy && !!(dsQ && dsQ.total);
        if (aiBalSep) aiBalSep.hidden = !showBal;
        aiBalEl.hidden = !showBal;
        if (showBal) {
          if (aiBalNum) aiBalNum.textContent = String(dsQ.total);
          aiBalEl.title = `DeepSeek 实时余额 ¥${dsQ.total} ${dsQ.currency || "CNY"}`;
        }
      }
      const pct = Math.min(100, (ctx / lim) * 100);
      const cacheRate = u.turnIn > 0 && u.cacheRead > 0 ? Math.min(100, Math.round((u.cacheRead / u.turnIn) * 100)) : 0;
      const tip = [
        `上下文 ${ctx.toLocaleString()} / ${lim.toLocaleString()} (${pct.toFixed(2)}%)`,
        cacheRate ? `缓存命中 ${fmtTok(u.cacheRead)} (${cacheRate}%)` : "",
        tot > 0 ? `本会话累计 ↑${fmtTok(u.totalIn)} ↓${fmtTok(u.totalOut)}` : (turns > 0 ? `已对话 ${turns} 轮` : "新对话"),
        aiState.lastMs ? `上轮 ${fmtMs(aiState.lastMs)}` : "",
      ].filter(Boolean).join(" · ");
      if (aiTokTxt) aiTokTxt.title = tip;
    }
  }

  function updateStatus(leftText) {
    const auth = readAuth();
    const who = auth ? (auth.user && auth.user.id || "Wh1te") : "guest";
    const isAi = mode === "ai";
    const showAiTelemetry = isAi && !leftText;
    if (aiFootL) {
      aiFootL.hidden = !showAiTelemetry;
      if (showAiTelemetry) renderAiFooterTelemetry();
    }
    if (statLeft) {
      statLeft.hidden = showAiTelemetry;
      if (!showAiTelemetry) {
        statLeft.textContent = leftText || (mode === "vault" ? `/${vault.prefix}` : mode === "ops" ? "ops · r" : mode === "confirm" ? "输入「删除」确认" : mode === "auth" ? "auth" : who);
      }
    }
    if (statRight) {
      statRight.hidden = isAi;
      statRight.textContent = auth ? `${who} · online` : "guest";
      statRight.dataset.on = auth ? "1" : "0";
    }
    if (aiFootEl) aiFootEl.hidden = !isAi;
  }

  function setPromptText(txt) {
    if (!promptEl || promptEl.textContent === txt) return;
    promptEl.classList.add("is-swap");
    promptEl.textContent = txt;
    requestAnimationFrame(() => promptEl.classList.remove("is-swap"));
  }

  function setMode(next) {
    mode = next;
    if (!input || !promptEl) return;
    input.placeholder = "";
    if (next === "auth") {
      setPromptText("pass>");
      input.type = "password";
      input.value = "";
    } else if (next === "vault") {
      setPromptText(vault.prefix ? `wj/${vault.prefix.replace(/\/$/, "")}>` : "wj>");
      input.type = "text";
      input.value = "";
    } else if (next === "file") {
      setPromptText("1/2>");
      input.type = "text";
      input.value = "";
    } else if (next === "ops") {
      setPromptText("zt>");
      input.type = "text";
      input.value = "";
    } else if (next === "confirm") {
      setPromptText("rm?>");
      input.type = "text";
      input.value = "";
    } else if (next === "ai") {
      setPromptText(aiState.running ? "ai…>" : "ai>");
      input.type = "text";
      input.value = "";
    } else {
      setPromptText(">");
      input.type = "text";
    }
    if (boxEl) boxEl.classList.toggle("is-ai", next === "ai");
    if (aiEl) {
      aiEl.hidden = next !== "ai";
      if (next !== "ai") { closeModelPop(); resetAiHeight(); }
    }
    syncClearBtn();
    updateStatus();
    if (isOpen) requestAnimationFrame(syncViewport);
  }

  function exitSubMode() {
    setMode("normal");
    input.value = "";
    try { sessionStorage.removeItem("kata:hud:q"); } catch (e) {}
    evaluate("");
  }

  /* ---------- 登录（已登录禁止重复登录） ---------- */
  function startAuth(after) {
    const existing = readAuth();
    if (existing) {
      pushLog("dl", `already logged in (${existing.user && existing.user.id || "Wh1te"})`);
      if (after && after.type === "wj") { loadVault(after.prefix || ""); return; }
      if (after && after.type === "zt") { runOps(false); return; }
      if (after && after.type === "sx") { runRefresh(); return; }
      if (after && after.type === "ai") { enterAiMode(after.prompt || ""); return; }
      exitSubMode();
      return;
    }
    authTarget = after || null;
    setMode("auth");
    render([], "Wh1te", "", { animate: true });
    requestAnimationFrame(() => safeFocus());
  }

  async function submitAuth() {
    if (authBusy) return;
    const key = input.value;
    if (!key) return;
    authBusy = true;
    setLoading(true);
    updateStatus("auth…");
    try {
      const res = await fetch(`${API_BASE}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "Wh1te", key }),
      });
      const data = await res.json().catch(() => ({}));
      input.value = "";
      syncClearBtn();
      if (!res.ok || !data.success || !data.token) {
        shakeBox();
        pushLog("dl", `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
        return;
      }
      saveAuth({ token: data.token, exp: data.exp || 0, user: data.user || { id: "Wh1te" } });
      pushLog("dl", "ok · Wh1te");
      const next = authTarget;
      authTarget = null;
      if (next && next.type === "wj") {
        loadVault(next.prefix || "");
      } else if (next && next.type === "zt") {
        runOps(false);
      } else if (next && next.type === "sx") {
        runRefresh();
      } else if (next && next.type === "ai") {
        enterAiMode(next.prompt || "");
      } else {
        setMode("normal");
        evaluate("");
      }
    } catch (e) {
      pushLog("dl", "network error", true);
      updateStatus("offline");
    } finally {
      authBusy = false;
      setLoading(false);
    }
  }

  /* ---------- 文件库 wj ---------- */
  async function loadVault(prefix, { keepInput = false } = {}) {
    if (!readAuth()) { startAuth({ type: "wj", prefix: prefix || "" }); return; }
    const norm = String(prefix || "").replace(/^\/+/, "");
    const sameDir = mode === "vault" && vault.prefix === (norm && !norm.endsWith("/") ? norm + "/" : norm);
    vault.prefix = norm && !norm.endsWith("/") ? norm + "/" : norm;
    vault.selected = null;
    if (!(keepInput && sameDir)) {
      setMode("vault");
    }
    setLoading(true);
    if (listEl && !keepInput) listEl.classList.add("is-busy");
    updateStatus(`/${vault.prefix} …`);
    try {
      const res = await fetch(`${API_BASE}/vault/list?prefix=${encodeURIComponent(vault.prefix)}`, { headers: authHeaders() });
      setLoading(false);
      if (listEl) listEl.classList.remove("is-busy");
      if (res.status === 401) { clearAuth(); pushLog("wj", "401 expired", true); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        pushLog(`wj /${vault.prefix}`, `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
        return;
      }
      vault.dirs = Array.isArray(data.dirs) ? data.dirs : [];
      vault.files = Array.isArray(data.files) ? data.files : [];
      pushLog(`wj /${vault.prefix}`, `${vault.dirs.length}d ${vault.files.length}f`);
      const curQ = keepInput && input ? input.value.trim() : "";
      renderVaultList(curQ, !curQ);
      if (!keepInput && !isCoarse()) safeFocus();
      // 后台静默预热全库目录树索引（仅 1 次轻量请求，支持全目录跨文件夹零延迟搜索）
      ensureVaultTree(false);
    } catch (e) {
      setLoading(false);
      if (listEl) listEl.classList.remove("is-busy");
      pushLog("wj", "network error", true);
      updateStatus("offline");
    }
  }

  function ensureVaultTree(force = false) {
    if (!readAuth()) return Promise.resolve();
    if (vault.treeLoaded && !force) return Promise.resolve();
    if (vault.treeLoading && !force) return vault.treeLoading;
    vault.treeLoading = (async () => {
      try {
        const res = await fetch(`${API_BASE}/vault/tree?prefix=`, { headers: authHeaders() });
        if (!res.ok) return;
        const d = await res.json().catch(() => ({}));
        if (!d.ok) return;
        vault.treeFiles = (Array.isArray(d.files) ? d.files : []).map((f) => {
          const slash = f.key.lastIndexOf("/");
          const dir = slash >= 0 ? f.key.slice(0, slash + 1) : "";
          const name = slash >= 0 ? f.key.slice(slash + 1) : f.key;
          return { key: f.key, dir, name, size: f.size, nameIdx: indexChars(name), pathIdx: indexChars(f.key) };
        });
        vault.treeDirs = (Array.isArray(d.dirs) ? d.dirs : []).map((p) => {
          const clean = p.replace(/\/$/, "");
          const name = clean.split("/").pop() || clean;
          return { prefix: p, name, nameIdx: indexChars(name), pathIdx: indexChars(clean) };
        });
        vault.treeLoaded = true;
        // 如果用户此刻正在搜索，索引就绪后立刻无闪烁补全跨目录命中
        if (isOpen && mode === "vault" && input && input.value.trim()) {
          renderVaultList(input.value.trim(), false);
        }
      } catch {}
      vault.treeLoading = null;
    })();
    return vault.treeLoading;
  }

  function matchVaultEntry(name, fullPath, nameIdx, pathIdx, q) {
    const ql = String(q || "").trim().toLowerCase();
    if (!ql) return true;
    if (name.toLowerCase().includes(ql) || fullPath.toLowerCase().includes(ql)) return true;
    const keys = pyKeys(ql);
    if (!keys.length) return false;
    return keys.some((k) => (nameIdx && nameIdx.inits.includes(k)) || (pathIdx && pathIdx.inits.includes(k)));
  }

  function renderVaultList(q, animate = false) {
    const rawQ = String(q || "").trim();
    const parts = rawQ ? rawQ.split(/\s+/) : [];
    const subCmd = parts[0] ? parts[0].toLowerCase() : "";
    const subArg = parts.slice(1).join(" ").trim();

    // 在 wj> 模式下实时匹配 up / md / zip / rm 子命令（支持前缀输入不闪烁消失）
    const cmdRows = [];
    if (subCmd && ("upload".startsWith(subCmd) || subCmd === "up")) {
      cmdRows.push({
        tag: "up",
        title: `上传到 /${vault.prefix}`,
        sub: "多选 · 双源",
        action: () => { input.value = ""; syncClearBtn(); renderVaultList(""); triggerUpload(); },
      });
    }
    if (subCmd && ("mkdir".startsWith(subCmd) || "md".startsWith(subCmd))) {
      const target = subArg ? (vault.prefix + subArg.replace(/^\/+/, "")) : "";
      cmdRows.push({
        tag: "md",
        title: target ? `新建 /${target.replace(/\/?$/, "/")}` : "新建文件夹（输入 md 名称）",
        sub: target ? "R2 + OSS · ↵" : "回车补全",
        action: () => {
          if (target) { input.value = ""; syncClearBtn(); makeVaultDir(target); }
          else { input.value = "md "; syncClearBtn(); safeFocus(); renderVaultList("md "); }
        },
      });
    }
    if (subCmd && ("zip".startsWith(subCmd) || "dlall".startsWith(subCmd))) {
      const src = subArg === "r2" ? "r2" : "oss";
      cmdRows.push({
        tag: "zip",
        title: `打包 /${vault.prefix || "vault"} (.zip)`,
        sub: src === "r2" ? "R2" : "OSS",
        action: () => { input.value = ""; syncClearBtn(); renderVaultList(""); downloadFolderZip(vault.prefix, src); },
      });
    }
    if ((subCmd === "rm" || subCmd === "del") && subArg) {
      const rawTarget = subArg.startsWith("/") ? subArg.slice(1) : (vault.prefix + subArg);
      const cleanName = subArg.replace(/^\/+|\/+$/g, "");
      const matchedDir = vault.dirs.find((d) => d.name === cleanName || d.prefix === rawTarget || d.prefix === rawTarget + "/")
        || vault.treeDirs.find((d) => d.prefix === rawTarget || d.prefix === rawTarget + "/" || d.name === cleanName);
      if (matchedDir || subArg.endsWith("/")) {
        const dirP = matchedDir ? matchedDir.prefix : (rawTarget.replace(/\/?$/, "/"));
        cmdRows.push({
          tag: "rm",
          title: `清空并删除 /${dirP}`,
          sub: "需输入「删除」确认",
          action: () => { input.value = ""; syncClearBtn(); startConfirmDeleteDir(dirP); },
        });
      } else {
        cmdRows.push({
          tag: "rm",
          title: `删除 /${rawTarget}`,
          sub: "R2 + OSS · ↵",
          action: () => { input.value = ""; syncClearBtn(); deleteVaultKey(rawTarget, false); },
        });
      }
    }
    if (cmdRows.length && (subArg || subCmd === "up" || subCmd === "upload" || subCmd === "md" || subCmd === "mkdir" || subCmd === "zip" || subCmd === "dlall")) {
      render(cmdRows, `/${vault.prefix}`, "");
      return;
    }

    const list = [];
    if (vault.prefix && !rawQ) {
      const parent = vault.prefix.replace(/[^/]+\/$/, "");
      list.push({ tag: "..", title: parent ? `/${parent}` : "/", sub: "返回", action: () => loadVault(parent) });
    }
    const localDirSet = new Set();
    const localFileSet = new Set();
    vault.dirs.filter((d) => matchNamePy(d.name, rawQ)).forEach((d) => {
      localDirSet.add(d.prefix);
      list.push({ tag: "dir", title: d.name + "/", titleIdx: indexChars(d.name), sub: "›", action: () => loadVault(d.prefix) });
    });
    vault.files.filter((f) => matchNamePy(f.name, rawQ)).forEach((f) => {
      localFileSet.add(f.key);
      list.push({ tag: extTag(f.name), title: f.name, titleIdx: indexChars(f.name), sub: fmtSize(f.size), action: () => probeFile(f) });
    });

    // 跨文件夹全局实时搜索（内存预索引，零网络延迟）
    if (rawQ && vault.treeLoaded) {
      const globalHits = [];
      for (const d of vault.treeDirs) {
        if (localDirSet.has(d.prefix)) continue;
        if (matchVaultEntry(d.name, d.prefix, d.nameIdx, d.pathIdx, rawQ)) {
          globalHits.push({ tag: "dir", title: d.prefix, titleIdx: d.pathIdx, sub: "›", action: () => loadVault(d.prefix) });
        }
      }
      for (const f of vault.treeFiles) {
        if (localFileSet.has(f.key)) continue;
        if (matchVaultEntry(f.name, f.key, f.nameIdx, f.pathIdx, rawQ)) {
          const dirLabel = f.dir ? `/${f.dir.replace(/\/$/, "")}` : "/";
          globalHits.push({
            tag: extTag(f.name),
            title: f.name,
            titleIdx: f.nameIdx,
            sub: `${dirLabel} · ${fmtSize(f.size)}`,
            action: () => { vault.prefix = f.dir; probeFile({ key: f.key, name: f.name, size: f.size }); },
          });
        }
        if (globalHits.length >= 24) break;
      }
      if (globalHits.length) {
        globalHits.forEach((r, idx) => list.push({ ...r, sep: idx === 0 && list.length > 0 }));
      }
    }

    if (cmdRows.length) {
      cmdRows.forEach((r, idx) => list.push({ ...r, sep: idx === 0 && list.length > 0, actRow: true }));
    }
    if (!rawQ) {
      list.push({ tag: "up", title: "上传文件", sub: "多选 · 双源", sep: list.length > 0, actRow: true, action: () => triggerUpload() });
      list.push({ tag: "md", title: "新建文件夹", sub: "md 名称", actRow: true, action: () => { input.value = "md "; syncClearBtn(); safeFocus(); renderVaultList("md "); } });
      if (vault.files.length || vault.dirs.length) {
        list.push({ tag: "zip", title: "打包下载", sub: ".zip", actRow: true, action: () => downloadFolderZip(vault.prefix, "oss") });
      }
      if (vault.prefix) {
        list.push({ tag: "rm", title: "清空删除目录", sub: "含全部文件", actRow: true, action: () => startConfirmDeleteDir(vault.prefix) });
      }
    }
    const statText = rawQ
      ? `${list.length} hits · 全库`
      : `/${vault.prefix} · ${vault.dirs.length}d ${vault.files.length}f`;
    render(list, statText, rawQ, { animate });
  }

  /* ---------- 零依赖 Store 模式 ZIP 打包器（UTF-8 文件名不乱码） ---------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8) {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function buildZipBlob(entries) {
    const enc = new TextEncoder();
    const locals = [], centrals = [];
    let offset = 0;
    for (const ent of entries) {
      const nameB = enc.encode(ent.name);
      const data = ent.data instanceof Uint8Array ? ent.data : new Uint8Array(ent.data);
      const crc = crc32(data);
      const lh = new Uint8Array(30 + nameB.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true);      // store (no compression)
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameB.length, true);
      lh.set(nameB, 30);
      locals.push(lh, data);

      const ch = new Uint8Array(46 + nameB.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameB.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameB, 46);
      centrals.push(ch);

      offset += lh.length + data.length;
    }
    const cdSize = centrals.reduce((s, b) => s + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, eocd], { type: "application/zip" });
  }

  /* ---------- 私有库写操作：上传 / 建目录 / 删除 / 整夹打包 ---------- */
  let uploadInput = null;
  function triggerUpload(targetPrefix) {
    if (!readAuth()) { startAuth({ type: "wj", prefix: targetPrefix != null ? targetPrefix : vault.prefix }); return; }
    if (targetPrefix != null) {
      const norm = String(targetPrefix).replace(/^\/+/, "");
      vault.prefix = norm && !norm.endsWith("/") ? norm + "/" : norm;
    }
    if (!uploadInput) {
      uploadInput = document.createElement("input");
      uploadInput.type = "file";
      uploadInput.multiple = true;
      uploadInput.style.display = "none";
      document.body.appendChild(uploadInput);
      uploadInput.addEventListener("change", () => {
        const files = Array.from(uploadInput.files || []);
        uploadInput.value = "";
        if (files.length) uploadFiles(files);
      });
    }
    uploadInput.click();
  }

  async function uploadFiles(files) {
    setLoading(true);
    let okCount = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const key = `${vault.prefix}${f.name}`;
      const mime = f.type || "application/octet-stream";
      updateStatus(`up ${i + 1}/${files.length} · ${f.name}`);
      try {
        if (f.size <= 25 * 1024 * 1024) {
          const res = await fetch(`${API_BASE}/vault/upload?key=${encodeURIComponent(key)}`, {
            method: "PUT",
            headers: authHeaders({ "Content-Type": mime }),
            body: f,
          });
          if (res.status === 401) { setLoading(false); clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
          const d = await res.json().catch(() => ({}));
          if (res.ok && d.ok) {
            okCount++;
            pushLog(`up ${f.name}`, `${fmtSize(f.size)} · ${d.oss ? "r2+oss" : "r2"}`);
          } else {
            pushLog(`up ${f.name}`, `err ${res.status}`, true);
          }
        } else {
          // >25MB 大文件走上海 OSS 预签名直传（不受 Cloudflare 体积限制）
          const pRes = await fetch(`${API_BASE}/vault/presign-put`, {
            method: "POST",
            headers: authHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ key, contentType: mime }),
          });
          const pd = await pRes.json().catch(() => ({}));
          if (!pRes.ok || !pd.ok || !pd.url) {
            pushLog(`up ${f.name}`, `presign ${pRes.status}`, true);
            continue;
          }
          const putRes = await fetch(pd.url, { method: "PUT", headers: { "Content-Type": mime }, body: f });
          if (putRes.ok) {
            okCount++;
            pushLog(`up ${f.name}`, `${fmtSize(f.size)} · oss direct`);
          } else {
            pushLog(`up ${f.name}`, `oss ${putRes.status}`, true);
          }
        }
      } catch (e) {
        pushLog(`up ${f.name}`, "offline", true);
      }
    }
    setLoading(false);
    if (okCount > 0) {
      vault.treeLoaded = false;
      loadVault(vault.prefix, { keepInput: true });
    } else updateStatus(`/${vault.prefix}`);
  }

  async function makeVaultDir(dirPrefix) {
    if (!readAuth()) { startAuth({ type: "wj", prefix: vault.prefix }); return; }
    const clean = String(dirPrefix || "").replace(/^\/+/, "").replace(/\/?$/, "/");
    if (!clean || clean === "/") return;
    setLoading(true);
    updateStatus(`mkdir /${clean}`);
    try {
      const res = await fetch(`${API_BASE}/vault/mkdir`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ prefix: clean }),
      });
      setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        vault.treeLoaded = false;
        pushLog(`md /${clean}`, d.oss ? "r2+oss" : "r2");
        loadVault(vault.prefix, { keepInput: true });
      } else {
        pushLog(`md /${clean}`, `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
      }
    } catch {
      setLoading(false);
      pushLog(`md /${clean}`, "offline", true);
      updateStatus("offline");
    }
  }

  async function startConfirmDeleteDir(dirPrefix) {
    if (!readAuth()) { startAuth({ type: "wj", prefix: vault.prefix }); return; }
    const clean = String(dirPrefix || "").replace(/^\/+/, "").replace(/\/?$/, "/");
    if (!clean || clean === "/") return;
    let count = vault.treeLoaded ? vault.treeFiles.filter((f) => f.key.startsWith(clean)).length : null;
    confirmDel = { key: clean, count, isDir: true };
    setMode("confirm");
    render([
      { tag: "rm", title: `清空并删除 /${clean}`, sub: count == null ? "统计中…" : `含 ${count} 个文件 · R2+OSS`, action: () => submitConfirmDelete() },
      { tag: "!!", title: "输入「删除」后回车确认", sub: "Esc 取消", actRow: true, action: () => { confirmDel = null; setMode("vault"); renderVaultList("", true); } },
    ], "输入「删除」回车确认", "", { animate: true });
    requestAnimationFrame(() => safeFocus());
    if (count == null) {
      await ensureVaultTree(false);
      if (mode === "confirm" && confirmDel && confirmDel.key === clean) {
        const c = vault.treeFiles.filter((f) => f.key.startsWith(clean)).length;
        confirmDel.count = c;
        updateRowSub(0, `含 ${c} 个文件 · R2+OSS`);
      }
    }
  }

  function submitConfirmDelete() {
    if (!confirmDel) return;
    const v = (input ? input.value : "").trim().toLowerCase();
    if (v !== "删除" && v !== "delete") {
      shakeBox();
      updateStatus("请输入「删除」后回车确认");
      return;
    }
    const target = confirmDel.key;
    confirmDel = null;
    input.value = "";
    syncClearBtn();
    deleteVaultKey(target, true);
  }

  async function deleteVaultKey(key, recursive = false) {
    if (!readAuth()) { startAuth({ type: "wj", prefix: vault.prefix }); return; }
    const clean = String(key || "").replace(/^\/+/, "");
    if (!clean) return;
    setLoading(true);
    updateStatus(`rm ${clean}…`);
    try {
      const res = await fetch(`${API_BASE}/vault/delete`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: clean, recursive: !!recursive }),
      });
      setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        vault.treeLoaded = false;
        const label = clean.endsWith("/") ? `rm -r /${clean}` : `rm ${clean.split("/").pop() || clean}`;
        const detail = clean.endsWith("/") ? `${d.deleted || 0}f · ${d.oss ? "r2+oss" : "r2"}` : (d.oss ? "r2+oss" : "r2");
        pushLog(label, detail);
        const nextPrefix = (clean.endsWith("/") && vault.prefix.startsWith(clean))
          ? clean.replace(/[^/]+\/$/, "")
          : vault.prefix;
        loadVault(nextPrefix, { keepInput: !clean.endsWith("/") });
      } else {
        pushLog(`rm ${clean}`, d.error || `err ${res.status}`, true);
        updateStatus(d.error || `err ${res.status}`);
      }
    } catch {
      setLoading(false);
      pushLog(`rm ${clean}`, "offline", true);
      updateStatus("offline");
    }
  }

  async function downloadFolderZip(prefix, preferSource = "oss") {
    if (!readAuth()) { startAuth({ type: "wj", prefix: prefix || "" }); return; }
    const norm = String(prefix || "").replace(/^\/+/, "");
    setLoading(true);
    updateStatus(`scan /${norm}…`);
    try {
      const tRes = await fetch(`${API_BASE}/vault/tree?prefix=${encodeURIComponent(norm)}`, { headers: authHeaders() });
      if (tRes.status === 401) { setLoading(false); clearAuth(); startAuth({ type: "wj", prefix: norm }); return; }
      const tree = await tRes.json().catch(() => ({}));
      if (!tRes.ok || !tree.ok || !Array.isArray(tree.files) || !tree.files.length) {
        setLoading(false);
        pushLog(`zip /${norm}`, "empty", true);
        updateStatus("empty folder");
        return;
      }
      if (tree.totalSize > 150 * 1024 * 1024) {
        setLoading(false);
        pushLog(`zip /${norm}`, `too large (${fmtSize(tree.totalSize)})`, true);
        updateStatus("limit 150MB");
        return;
      }
      const entries = [];
      let totalBytes = 0;
      const src = (preferSource === "oss" && tree.ossConfigured) ? "oss" : "r2";
      for (let i = 0; i < tree.files.length; i++) {
        const f = tree.files[i];
        updateStatus(`zip ${i + 1}/${tree.files.length} · ${f.rel}`);
        let buf = null;
        for (const trySrc of (src === "oss" ? ["oss", "r2"] : ["r2"])) {
          try {
            const tkRes = await fetch(`${API_BASE}/vault/ticket`, {
              method: "POST",
              headers: authHeaders({ "Content-Type": "application/json" }),
              body: JSON.stringify({ key: f.key, source: trySrc, ttl: 120 }),
            });
            const tk = await tkRes.json().catch(() => ({}));
            if (!tkRes.ok || !tk.url) continue;
            const fRes = await fetch(tk.url, { mode: "cors" });
            if (fRes.ok) { buf = new Uint8Array(await fRes.arrayBuffer()); break; }
          } catch {}
        }
        if (buf) {
          entries.push({ name: f.rel || f.key, data: buf });
          totalBytes += buf.length;
        }
      }
      setLoading(false);
      if (!entries.length) {
        pushLog(`zip /${norm}`, "failed", true);
        updateStatus("zip failed");
        return;
      }
      const zipBlob = buildZipBlob(entries);
      const folderName = (norm.replace(/\/$/, "").split("/").pop() || "kata-vault") + ".zip";
      const objUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = folderName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 60000);
      pushLog(`zip /${norm}`, `${entries.length}f ${fmtSize(totalBytes)} (${src})`);
      updateStatus(`saved ${folderName}`);
    } catch {
      setLoading(false);
      pushLog(`zip /${norm}`, "offline", true);
      updateStatus("offline");
    }
  }

  function updateRowSub(idx, text, stat, isErr = false) {
    if (!listEl) return;
    const li = listEl.children[idx];
    const sub = li && li.querySelector(".khud__sub");
    if (sub) {
      const wait = text === "…";
      sub.classList.toggle("is-wait", wait);
      sub.classList.toggle("is-err", !!isErr);
      if (sub.textContent !== text) {
        sub.classList.add("is-tick");
        sub.textContent = text;
        requestAnimationFrame(() => sub.classList.remove("is-tick"));
      }
    }
    if (stat !== undefined) updateStatus(stat);
  }
  function updateFileSub(idx, text, stat, isErr = false) {
    if (mode !== "file") return;
    updateRowSub(idx, text, stat, isErr);
  }

  /* ---------- 服务状态探活 zt（家里服务器 + R2 + 上海 OSS + 边缘缓存） ---------- */
  let opsSeq = 0;
  const fmtAge = (s) => (s == null ? "—" : s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);
  const fmtSvc = (x) => (!x ? "—" : x.up ? `up ${x.ms}ms` : (x.err || `down ${x.status || ""}`).trim());

  const fmtUp = (h) => (h == null ? "—" : h >= 24 ? `${Math.floor(h / 24)}d` : `${Math.round(h)}h`);

  async function runOps(isReprobe = false) {
    if (!readAuth()) { startAuth({ type: "zt" }); return; }
    const seq = ++opsSeq;
    const initRows = [
      { tag: "srv", title: "WordPress (api)", sub: "…", action: () => runOps(true) },
      { tag: "srv", title: "AList (files)", sub: "…", action: () => runOps(true) },
      { tag: "srv", title: "Pixiv Proxy", sub: "…", action: () => runOps(true) },
      { tag: "r2", title: "R2 (kata-vault)", sub: "…", action: () => runOps(true) },
      { tag: "oss", title: "OSS (kata-vault-sh)", sub: "…", action: () => runOps(true) },
      { tag: "cf", title: "Edge & Cache", sub: "…", action: () => runOps(true) },
      { tag: "cpu", title: "服务器 CPU", sub: "…", sep: true, action: () => runOps(true) },
      { tag: "mem", title: "内存 · 磁盘", sub: "…", action: () => runOps(true) },
      { tag: "doc", title: "Docker 容器", sub: "…", action: () => runOps(true) },
    ];
    if (isReprobe && mode === "ops" && listEl && listEl.children.length === 9) {
      for (let i = 0; i < 9; i++) updateRowSub(i, "…");
      updateStatus("probing…");
    } else {
      setMode("ops");
      render(initRows, "probing…", "", { animate: true });
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/edge/ops`, { headers: authHeaders() });
      if (seq !== opsSeq || mode !== "ops") { setLoading(false); return; }
      if (res.status === 401) { setLoading(false); clearAuth(); startAuth({ type: "zt" }); return; }
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        setLoading(false);
        pushLog("zt", `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
        return;
      }
      const h = d.home || {};
      updateRowSub(0, fmtSvc(h.wp), undefined, !(h.wp && h.wp.up));
      updateRowSub(1, fmtSvc(h.alist), undefined, !(h.alist && h.alist.up));
      updateRowSub(2, fmtSvc(h.pixiv), undefined, !(h.pixiv && h.pixiv.up));
      updateRowSub(3, fmtSvc(d.r2), undefined, !(d.r2 && d.r2.up));
      const c = d.cache || {};
      updateRowSub(5, `${d.colo || "CF"} · L2 ${fmtAge(c.l2AgeS)} · cron ${fmtAge(c.cronAgeS)}`, `${d.colo || "CF"} · r reprobe`);

      const sv = d.server || {};
      if (sv.ok) {
        const cpuStr = `${sv.cpu != null ? Math.round(sv.cpu) + "%" : "—"}${sv.tempC != null ? " · " + sv.tempC + "°C" : ""} · up ${fmtUp(sv.uptimeH)}`;
        const diskStr = [sv.diskC != null ? `C:${Math.round(sv.diskC)}%` : "", sv.diskD != null ? `D:${Math.round(sv.diskD)}%` : ""].filter(Boolean).join(" ");
        const memStr = `${sv.ramUsedGb != null ? Number(sv.ramUsedGb).toFixed(1) : "—"}/${sv.ramTotalGb != null ? Number(sv.ramTotalGb).toFixed(1) : "—"}G${diskStr ? " · " + diskStr : ""}`;
        const docWarn = sv.stale || (sv.dockerTotal > 0 && sv.dockerUp < sv.dockerTotal);
        const docStr = `${sv.dockerUp != null ? sv.dockerUp : "—"}/${sv.dockerTotal != null ? sv.dockerTotal : "—"} up · ${sv.stale ? "stale " : ""}${fmtAge(sv.ageS)}前`;
        updateRowSub(6, cpuStr, undefined, sv.stale || sv.cpu >= 90);
        updateRowSub(7, memStr, undefined, sv.stale || sv.ramPct >= 98);
        updateRowSub(8, docStr, undefined, docWarn);
      } else {
        updateRowSub(6, "no data", undefined, true);
        updateRowSub(7, "—");
        updateRowSub(8, "—");
      }

      const upCount = [h.wp, h.alist, h.pixiv].filter((x) => x && x.up).length;
      if (d.oss && d.oss.configured && d.oss.probeUrl) {
        const tOss = performance.now();
        try {
          const oRes = await fetch(d.oss.probeUrl, { method: "HEAD", mode: "cors" });
          if (seq !== opsSeq || mode !== "ops") { setLoading(false); return; }
          const oms = Math.round(performance.now() - tOss);
          updateRowSub(4, oRes.ok ? `up ${oms}ms · SH` : `err ${oRes.status}`, undefined, !oRes.ok);
          pushLog("zt", `home ${upCount}/3 · cpu ${sv.ok ? Math.round(sv.cpu) + "%" : "—"} · oss ${oRes.ok ? oms + "ms" : oRes.status}`);
        } catch {
          if (seq !== opsSeq || mode !== "ops") { setLoading(false); return; }
          updateRowSub(4, "err", undefined, true);
          pushLog("zt", `home ${upCount}/3 · oss err`, true);
        }
      } else {
        updateRowSub(4, "—");
        pushLog("zt", `home ${upCount}/3 · cpu ${sv.ok ? Math.round(sv.cpu) + "%" : "—"}`);
      }
      setLoading(false);
    } catch {
      setLoading(false);
      if (seq !== opsSeq || mode !== "ops") return;
      for (let i = 0; i < 9; i++) updateRowSub(i, "offline", undefined, true);
      pushLog("zt", "offline", true);
      updateStatus("offline");
    }
  }

  /* ---------- 一键刷新博客边缘缓存 sx ---------- */
  async function runRefresh() {
    if (!readAuth()) { startAuth({ type: "sx" }); return; }
    setLoading(true);
    updateStatus("refreshing…");
    try {
      const res = await fetch(`${API_BASE}/edge/refresh`, { method: "POST", headers: authHeaders() });
      setLoading(false);
      if (res.status === 401 || res.status === 403) { clearAuth(); startAuth({ type: "sx" }); return; }
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        pushLog("sx", "ok · warming L1/L2");
        exitSubMode();
      } else {
        pushLog("sx", `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
      }
    } catch {
      setLoading(false);
      pushLog("sx", "offline", true);
      updateStatus("offline");
    }
  }

  /* ---------- 服务器实时 Agent 模式 ai（严格零缓存 + Markdown + 可折叠上下文 + 工具/技能追踪 + 指令校验与多会话） ---------- */
  const AI_MODELS = [
    { key: "low", aliases: ["fast", "flash"], engine: "claude", effort: "low", model: "deepseek-flash", title: "Flash · low", label: "low", sub: "极速" },
    { key: "med", aliases: ["medium"], engine: "claude", effort: "medium", model: "deepseek-flash", title: "Flash · medium", label: "medium", sub: "均衡" },
    { key: "high", aliases: ["deep"], engine: "claude", effort: "high", model: "deepseek-flash", title: "Flash · high", label: "high", sub: "深度" },
    { key: "max", aliases: [], engine: "claude", effort: "max", model: "deepseek-flash", title: "Flash · max", label: "max", sub: "极限" },
    { key: "agy", aliases: ["neon", "gemini", "neon-med"], engine: "agy", effort: null, agyModel: "gemini-4-neon-medium", model: "gemini-4-neon-medium", title: "Neon (Med)", label: "Neon (Med)", sub: "均衡" },
    { key: "helium", aliases: ["he", "agy-h", "helium-high"], engine: "agy", effort: null, agyModel: "gemini-helium-high", model: "gemini-helium-high", title: "Helium (High)", label: "Helium (High)", sub: "深度" },
  ];
  const AI_COMMANDS = [
    { cmd: "/help", aliases: ["help", "?", "/h"], tag: "/help", title: "指令表与示例", sub: "也可直接输入 help", exec: () => showAiHelp() },
    { cmd: "/s", aliases: ["/sessions", "/ls", "/session"], tag: "/s", title: "切换 / 查看对话", sub: "选历史会话 · 支持过滤", fillAi: "/s " },
    { cmd: "/new", aliases: ["/reset", "/clear"], tag: "/new", title: "新建空白对话", sub: "开启全新上下文", exec: () => runAiNew() },
    { cmd: "/arc", aliases: ["/archive", "/gd"], tag: "/arc", title: "归档 / 恢复对话", sub: "收起或查看已归档会话", fillAi: "/arc" },
    { cmd: "/del", aliases: ["/delete", "/rm"], tag: "/del", title: "删除对话", sub: "可选当前或任意历史会话", fillAi: "/del" },
    { cmd: "/ren", aliases: ["/rename", "/title"], tag: "/ren", title: "重命名当前对话", sub: "/ren 新标题", fillAi: "/ren " },
    { cmd: "/m", aliases: ["/model"], tag: "/m", title: "切换档位 / 引擎", sub: "low · med · high · max · neon · helium", fillAi: "/m " },
    { cmd: "/ctx", aliases: ["/fold"], tag: "/ctx", title: "展开 / 折叠上下文", sub: "切换历史轮次状态", exec: () => toggleAiCtx() },
    { cmd: "/stop", aliases: ["/abort"], tag: "/stop", title: "中止当前生成", sub: "立即断开服务器流", exec: () => runAiAbort() },
    { cmd: "/sync", aliases: ["/refresh"], tag: "/sync", title: "强制实时同步", sub: "零缓存拉取最新状态", exec: () => { aiState.showHelp = false; syncAiState(); } },
    { cmd: "/exit", aliases: ["/q", "exit"], tag: "/exit", title: "退出 AI 模式", sub: "Esc 返回主终端", exec: () => { detachAiStream(); exitSubMode(); } },
  ];
  const AI_HELP_MD = [
    "| 指令 | 说明 | 示例 |",
    "| --- | --- | --- |",
    "| `help` / `/help` | 显示本指令表 | `help` |",
    "| `/s [词]` | 切换历史对话（支持拼音筛选） | `/s` · `/s 空调` |",
    "| `/arc [词]` | 归档当前对话 / 恢复或清空归档 | `/arc` |",
    "| `/del [词]` | 删除当前或任意指定对话（二次确认） | `/del` |",
    "| `/ren <名>` | 重命名当前对话标题 | `/ren 巡检记录` |",
    "| `/new` | 新建空白对话 | `/new` |",
    "| `/m [档位]` | Flash 档位 `low`/`med`/`high`/`max` 或 `neon` / `helium` | `/m med` · `/m helium` |",
    "| `/ctx` | 展开 / 折叠历史上下文 | `/ctx` |",
    "| `/stop` | 中止当前生成 | `/stop` |",
    "| `/sync` | 同步服务器状态 | `/sync` |",
    "| `/exit` | 退出 AI 模式 | `Esc` |",
    "",
    "未知 `/` 指令会拦截不发送。示例：",
    "- `读取 gree-ac 技能并说明用法`",
    "- `汇总服务器磁盘与内存为 Markdown 表格`",
  ].join("\n");

  const fmtMs = (ms) => {
    const n = Number(ms) || 0;
    if (n <= 0) return "";
    return n < 1000 ? `${Math.round(n)}ms` : `${(n / 1000).toFixed(1)}s`;
  };
  const fmtRelTime = (ts) => {
    if (!ts) return "";
    const diff = Math.max(0, Date.now() - Number(ts));
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h前`;
    const d = new Date(Number(ts));
    return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  };
  const shortModelName = (m, eng, eff) => {
    if (eng === "agy" || /^gemini-/.test(String(m || ""))) {
      const s = String(m || "");
      if (s.includes("helium")) return "Helium (High)";
      if (s.includes("neon-medium")) return "Neon (Med)";
      if (s.includes("neon-high")) return "Neon (High)";
      if (s.includes("neon-low")) return "Neon (Low)";
      if (s.includes("hydrogen")) return "Hydro";
      return "Neon (Med)";
    }
    const e = eff === "medium" ? "med" : (eff || "low");
    return `Flash · ${e}`;
  };

  /* ---------- 零依赖安全 Markdown 渲染器（支持流式未闭合代码块、表格、复制按钮） ---------- */
  function safeHref(url) {
    const u = String(url || "").trim();
    if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
    if (/^\/(?!\/)[^\s"'<>]*$/.test(u)) return u;
    return "";
  }
  function renderInline(raw) {
    const codes = [];
    let s = String(raw || "").replace(/`([^`\n]+)`/g, (_, c) => {
      const idx = codes.length;
      codes.push(`<code>${esc(c)}</code>`);
      return `\x00C${idx}\x00`;
    });
    s = esc(s);
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
      const href = safeHref(url.replace(/&amp;/g, "&"));
      if (!href) return m;
      const ext = /^https?:\/\//i.test(href);
      return `<a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}</a>`;
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    return s.replace(/\x00C(\d+)\x00/g, (_, i) => codes[+i] || "");
  }
  function parseTableRow(line) {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split("|").map((c) => c.trim());
  }
  function isTableSep(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.includes("-");
  }
  function renderMd(src, { streaming = false, typing = false } = {}) {
    const text = String(src || "").replace(/\r\n?/g, "\n");
    const curHtml = `<span class="khud__aiCur${typing ? " is-typing" : ""}" aria-hidden="true"></span>`;
    if (!text.trim()) return streaming ? `<p>${curHtml}</p>` : "";
    const lines = text.split("\n");
    const out = [];
    let i = 0;
    const isBlockStart = (ln, nextLn) => {
      if (!ln.trim()) return true;
      if (/^```/.test(ln)) return true;
      if (/^#{1,4}\s+/.test(ln)) return true;
      if (/^(?:[-*_]\s*){3,}$/.test(ln.trim())) return true;
      if (/^\s*>\s?/.test(ln)) return true;
      if (/^\s*[-*+]\s+/.test(ln) || /^\s*\d+\.\s+/.test(ln)) return true;
      if (ln.includes("|") && nextLn != null && isTableSep(nextLn)) return true;
      return false;
    };
    while (i < lines.length) {
      const ln = lines[i];
      if (!ln.trim()) { i++; continue; }
      const fence = ln.match(/^```([\w.+#-]*)\s*$/);
      if (fence) {
        const lang = fence[1] || "";
        const codeLines = [];
        i++;
        let closed = false;
        while (i < lines.length) {
          if (/^```\s*$/.test(lines[i])) { closed = true; i++; break; }
          codeLines.push(lines[i]);
          i++;
        }
        const label = (lang || "code") + (!closed && streaming ? " · …" : "");
        out.push(`<div class="khud__codeWrap"><div class="khud__codeBar"><span>${esc(label)}</span><button type="button" class="khud__copy">copy</button></div><pre><code>${esc(codeLines.join("\n"))}</code></pre></div>`);
        continue;
      }
      const h = ln.match(/^(#{1,4})\s+(.+?)\s*#*$/);
      if (h) {
        const lvl = h[1].length;
        out.push(`<h${lvl}>${renderInline(h[2])}</h${lvl}>`);
        i++;
        continue;
      }
      if (/^(?:[-*_]\s*){3,}$/.test(ln.trim())) {
        out.push("<hr>");
        i++;
        continue;
      }
      if (/^\s*>\s?/.test(ln)) {
        const bq = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          bq.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        out.push(`<blockquote>${bq.map((x) => renderInline(x)).join("<br>")}</blockquote>`);
        continue;
      }
      if (ln.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const heads = parseTableRow(ln);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          bodyRows.push(parseTableRow(lines[i]));
          i++;
        }
        const ths = heads.map((c) => `<th>${renderInline(c)}</th>`).join("");
        const trs = bodyRows.map((r) => `<tr>${heads.map((_, idx) => `<td>${renderInline(r[idx] || "")}</td>`).join("")}</tr>`).join("");
        out.push(`<div class="khud__tblWrap"><table class="khud__tbl"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`);
        continue;
      }
      if (/^\s*[-*+]\s+/.test(ln)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`);
          i++;
        }
        out.push(`<ul>${items.join("")}</ul>`);
        continue;
      }
      if (/^\s*\d+\.\s+/.test(ln)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
          i++;
        }
        out.push(`<ol>${items.join("")}</ol>`);
        continue;
      }
      const para = [];
      while (i < lines.length && !isBlockStart(lines[i], lines[i + 1])) {
        para.push(lines[i]);
        i++;
      }
      if (para.length) out.push(`<p>${para.map((x) => renderInline(x)).join("<br>")}</p>`);
      else i++;
    }
    let html = out.join("");
    if (streaming) {
      if (/(<\/(?:p|li|h[1-4]|blockquote)>)$/.test(html)) html = html.replace(/(<\/(?:p|li|h[1-4]|blockquote)>)$/, `${curHtml}$1`);
      else html += curHtml;
    }
    return html;
  }

  const SKILL_LABELS = {
    "gree-ac": "格力空调控制",
    "magi-daily-ops": "服务器每日巡检",
    "magi-tools": "MAGI 工具集",
    "gdrive-cli": "Google 网盘",
    "lan-devices": "局域网设备互联",
    "travel-tools": "出行与机票工具",
    "server-handbook": "服务器运维手册",
    "sillytavern-ops": "酒馆运维",
    "remote-server-ops": "远程服务器运维",
  };
  function normTool(t) {
    if (typeof t === "string") return { id: t, name: t, kind: t === "Skill" ? "skill" : "tool", input: "", status: "ok", ms: 0, summary: "" };
    return {
      id: t.id || t.name || "",
      name: t.name || "tool",
      kind: t.kind || (t.name === "Skill" ? "skill" : "tool"),
      input: t.input || "",
      status: t.status || "ok",
      ms: t.ms || 0,
      summary: t.summary || "",
    };
  }
  function baseNameOf(p) {
    const s = String(p || "").trim();
    if (!s) return "";
    const parts = s.split(/[/\\]/).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : s;
  }
  function describeTool(raw) {
    const t = normTool(raw);
    const isSkill = t.kind === "skill" || t.name === "Skill";
    const isMcp = !isSkill && /^mcp__/i.test(t.name);
    const badgeCls = isSkill ? "is-skill" : isMcp ? "is-mcp" : "";
    const badgeTxt = isSkill ? "skill" : isMcp ? "mcp" : "tool";
    let label = t.name, detail = t.input || "";
    if (isSkill) {
      const sk = (t.name === "Skill" ? t.input : t.name) || "Skill";
      label = sk;
      detail = SKILL_LABELS[sk] || (t.summary || "加载技能说明");
    } else if (isMcp) {
      const clean = t.name.replace(/^mcp__/, "");
      if (/^12306__/i.test(clean)) {
        label = "12306";
        const act = clean.replace(/^12306__/, "").replace(/_/g, " ");
        detail = detail || act;
      } else {
        label = clean.replace(/__/g, ":");
      }
    } else if (t.name === "Bash" || t.name === "run_command") {
      label = "执行命令";
    } else if (t.name === "Read" || t.name === "read_file") {
      label = "读取文件";
      if (detail) detail = baseNameOf(detail);
    } else if (t.name === "Write" || t.name === "write_file") {
      label = "写入文件";
      if (detail) detail = baseNameOf(detail);
    } else if (t.name === "Edit" || t.name === "edit_file") {
      label = "修改文件";
      if (detail) detail = baseNameOf(detail);
    } else if (t.name === "Grep") {
      label = "检索内容";
    } else if (t.name === "Glob") {
      label = "查找文件";
    } else if (t.name === "WebSearch" || t.name === "search_web") {
      label = "联网检索";
    } else if (t.name === "WebFetch") {
      label = "抓取网页";
    }
    if (t.status !== "run" && t.summary && !detail) detail = t.summary;
    const brief = isSkill
      ? `调用技能 · ${label}${SKILL_LABELS[label] ? " (" + SKILL_LABELS[label] + ")" : ""}`
      : `${label}${detail ? " · " + detail.slice(0, 28) : ""}`;
    return { t, badgeCls, badgeTxt, label, detail, brief };
  }
  function activeToolBrief(list) {
    if (!Array.isArray(list) || !list.length) return "";
    const running = [...list].reverse().find((x) => x.status === "run");
    if (running) return `正在${describeTool(running).brief}`;
    const last = list[list.length - 1];
    const info = describeTool(last);
    return list.length > 1 ? `已调用 ${list.length} 项 · ${info.label}` : `已完成 · ${info.brief}`;
  }
  function toolRowHtml(raw, isNew = false) {
    const { t, badgeCls, badgeTxt, label, detail } = describeTool(raw);
    const stCls = t.status === "run" ? "is-run" : t.status === "err" ? "is-err" : "is-ok";
    const stTxt = t.status === "run" ? "执行中" : (t.status === "err" ? "失败" : "✓") + (t.ms ? ` ${fmtMs(t.ms)}` : "");
    const titleAttr = t.summary ? ` title="${esc(t.summary)}"` : "";
    return `<div class="khud__aiTool${isNew ? " is-in" : ""}${t.status === "run" ? " is-active" : ""}" data-tid="${esc(t.id)}"${titleAttr}><span class="khud__aiBadge ${badgeCls}">${badgeTxt}</span><span class="khud__aiTName">${esc(label)}</span><span class="khud__aiTArg">${esc(detail)}</span><span class="khud__aiTStat ${stCls}">${esc(stTxt)}</span></div>`;
  }
  function renderToolsHtml(list) {
    if (!Array.isArray(list) || !list.length) return "";
    if (list.length <= 3) return list.map((x) => toolRowHtml(x, false)).join("");
    const activeIdx = list.findIndex((x) => x.status === "run");
    const keepFrom = activeIdx >= 0 ? Math.min(activeIdx, list.length - 2) : list.length - 2;
    const folded = list.slice(0, Math.max(1, keepFrom));
    const live = list.slice(folded.length);
    const names = [...new Set(folded.map((x) => describeTool(x).label))].slice(0, 3).join(" · ");
    return `<details class="khud__aiToolsFold"><summary>已完成 ${folded.length} 项调用（${esc(names)}${folded.length > 3 ? " 等" : ""}）</summary><div class="khud__aiToolsFoldBody">${folded.map((x) => toolRowHtml(x, false)).join("")}</div></details>${live.map((x) => toolRowHtml(x, false)).join("")}`;
  }

  /* ---------- 零闪烁块级 DOM Diff、流式匀速缓释、二阶临界阻尼弹簧高度 ---------- */
  let aiDom = null, aiRaf = 0, aiThinkTimer = 0, aiScrollLock = true, aiHistSig = "";
  let aiDispText = "", aiStreamRaf = 0, aiStreamDone = false;
  let aiArmedKey = "";
  let aiCapH = 440, aiCurH = 0, aiVelH = 0, aiTargetH = 0, aiHeightRaf = 0, aiHeightPrevT = 0, aiRO = null;
  const aiDirty = { head: false, hist: false, prompt: false, tools: false, think: false, body: false, scroll: false };
  const prefersReducedMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  function stopAiTimers() {
    if (aiRaf) { cancelAnimationFrame(aiRaf); aiRaf = 0; }
    if (aiStreamRaf) { cancelAnimationFrame(aiStreamRaf); aiStreamRaf = 0; }
    if (aiThinkTimer) { clearInterval(aiThinkTimer); aiThinkTimer = 0; }
  }
  function stopAiHeight() {
    if (aiHeightRaf) { cancelAnimationFrame(aiHeightRaf); aiHeightRaf = 0; }
    aiHeightPrevT = 0;
    aiVelH = 0;
  }
  function resetAiHeight() {
    stopAiHeight();
    aiCurH = 0;
    aiVelH = 0;
    aiTargetH = 0;
    if (aiEl) {
      aiEl.style.height = "0px";
      aiEl.style.overflowY = "hidden";
      aiEl.classList.add("is-empty");
      aiEl.classList.remove("has-top", "has-bot");
    }
  }
  function pulseAiSwap() {
    if (!aiDom || !aiDom.inner || prefersReducedMotion()) return;
    aiDom.inner.classList.add("is-swap");
    void aiDom.inner.offsetWidth;
    requestAnimationFrame(() => { if (aiDom && aiDom.inner) aiDom.inner.classList.remove("is-swap"); });
  }
  function hasAiContent() {
    return !!(aiState.showHelp || aiState.running || aiState.err || aiState.prompt || aiState.text || aiDispText || aiState.thinking || aiState.tools.length || aiState.history.length);
  }
  function syncAiMask() {
    if (!aiEl) return;
    const over = aiEl.scrollHeight > aiEl.clientHeight + 2;
    aiEl.classList.toggle("has-top", over && aiEl.scrollTop > 4);
    aiEl.classList.toggle("has-bot", over && aiEl.scrollTop + aiEl.clientHeight < aiEl.scrollHeight - 4);
    if (aiJumpBtn) aiJumpBtn.hidden = aiScrollLock || !over;
  }
  function measureAiNatural() {
    if (!aiEl || !aiDom || mode !== "ai") return 0;
    const has = hasAiContent();
    aiEl.classList.toggle("is-empty", !has);
    if (!has) return 0;
    return aiDom.inner ? Math.ceil(aiDom.inner.scrollHeight) : 0;
  }
  function applyAiHeight(h, nat, dtMs) {
    if (!aiEl) return;
    aiEl.style.height = h <= 0.4 ? "0px" : `${h.toFixed(1)}px`;
    const needScroll = nat > aiCapH + 1;
    aiEl.style.overflowY = needScroll ? "auto" : "hidden";
    const autoFollow = aiScrollLock && (aiState.running || !!aiStreamRaf);
    if (needScroll && autoFollow) {
      const maxTop = Math.max(0, aiEl.scrollHeight - aiEl.clientHeight);
      const rem = maxTop - aiEl.scrollTop;
      if (Math.abs(rem) < 1.2 || prefersReducedMotion()) aiEl.scrollTop = maxTop;
      else aiEl.scrollTop += rem * (1 - Math.exp(-(dtMs || 16) / 52));
    }
    syncAiMask();
  }
  // 精确解析解二阶临界阻尼弹簧（零回弹、零初速顿挫、帧率无关）
  function aiHeightStep(ts) {
    aiHeightRaf = 0;
    if (!aiEl || !isOpen || mode !== "ai") { aiHeightPrevT = 0; aiVelH = 0; return; }
    const nat = measureAiNatural();
    aiTargetH = Math.min(nat, aiCapH);
    const dtMs = aiHeightPrevT ? Math.min(36, Math.max(4, ts - aiHeightPrevT)) : 16;
    aiHeightPrevT = ts;
    const dt = dtMs / 1000;
    const x0 = aiCurH - aiTargetH;
    const needScroll = nat > aiCapH + 1;
    const autoFollow = aiScrollLock && (aiState.running || !!aiStreamRaf);
    const scrollRem = (needScroll && autoFollow) ? Math.abs(Math.max(0, aiEl.scrollHeight - aiEl.clientHeight) - aiEl.scrollTop) : 0;

    if ((Math.abs(x0) < 0.45 && Math.abs(aiVelH) < 4) || prefersReducedMotion()) {
      aiCurH = aiTargetH;
      aiVelH = 0;
      applyAiHeight(aiCurH, nat, dtMs);
      if (scrollRem > 1.2 && !prefersReducedMotion()) {
        aiHeightRaf = requestAnimationFrame(aiHeightStep);
      } else {
        aiHeightPrevT = 0;
      }
      return;
    }
    const omega = 15.5;
    const exp = Math.exp(-omega * dt);
    const x1 = (x0 + (aiVelH + omega * x0) * dt) * exp;
    const v1 = (aiVelH - omega * (aiVelH + omega * x0) * dt) * exp;
    aiCurH = Math.max(0, aiTargetH + x1);
    aiVelH = v1;
    applyAiHeight(aiCurH, nat, dtMs);
    aiHeightRaf = requestAnimationFrame(aiHeightStep);
  }
  function syncAiHeight(instant = false) {
    if (!aiEl || mode !== "ai") return;
    const nat = measureAiNatural();
    aiTargetH = Math.min(nat, aiCapH);
    if (instant || prefersReducedMotion()) {
      stopAiHeight();
      aiCurH = aiTargetH;
      applyAiHeight(aiCurH, nat, 16);
      return;
    }
    const needScroll = nat > aiCapH + 1;
    const autoFollow = aiScrollLock && (aiState.running || !!aiStreamRaf);
    const scrollRem = (needScroll && autoFollow) ? Math.abs(Math.max(0, aiEl.scrollHeight - aiEl.clientHeight) - aiEl.scrollTop) : 0;
    if (Math.abs(aiTargetH - aiCurH) < 0.45 && Math.abs(aiVelH) < 4 && scrollRem < 1.2) {
      applyAiHeight(aiTargetH, nat, 16);
      return;
    }
    if (!aiHeightRaf) {
      aiHeightPrevT = 0;
      aiHeightRaf = requestAnimationFrame(aiHeightStep);
    }
  }

  // 零闪烁块级 DOM Diff：忽略动画态类名、原地更新代码块与列表项、仅新块轻柔淡入一次
  function baseCls(el) {
    return String(el && el.className || "").replace(/\bis-in\b/g, "").trim();
  }
  function markInOnce(el) {
    if (!el || prefersReducedMotion()) return;
    el.classList.add("is-in");
    el.addEventListener("animationend", () => el.classList.remove("is-in"), { once: true });
  }
  function patchCodeWrap(cur, next) {
    const cLbl = cur.querySelector(".khud__codeBar > span");
    const nLbl = next.querySelector(".khud__codeBar > span");
    if (cLbl && nLbl && cLbl.textContent !== nLbl.textContent) cLbl.textContent = nLbl.textContent;
    const cCode = cur.querySelector("pre code");
    const nCode = next.querySelector("pre code");
    if (cCode && nCode) {
      if (cCode.textContent !== nCode.textContent) cCode.textContent = nCode.textContent;
      return true;
    }
    return false;
  }
  function patchListBlock(cur, next, animateNew) {
    const cItems = Array.from(cur.children);
    const nItems = Array.from(next.children);
    const keep = Math.min(cItems.length, nItems.length);
    for (let i = 0; i < keep; i++) {
      if (cItems[i].innerHTML !== nItems[i].innerHTML) cItems[i].innerHTML = nItems[i].innerHTML;
    }
    for (let i = keep; i < nItems.length; i++) {
      const li = nItems[i];
      if (animateNew) markInOnce(li);
      cur.appendChild(li);
    }
    for (let i = cItems.length - 1; i >= nItems.length; i--) cur.removeChild(cItems[i]);
  }
  function diffMdDom(container, html, animateNew = false) {
    if (!container) return;
    if (!html) { container.innerHTML = ""; return; }
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const nextNodes = Array.from(tpl.content.children);
    const curNodes = Array.from(container.children);
    if (!nextNodes.length) { container.innerHTML = html; return; }
    const keep = Math.min(curNodes.length, nextNodes.length);
    for (let i = 0; i < keep; i++) {
      const c = curNodes[i], n = nextNodes[i];
      const cCls = baseCls(c), nCls = baseCls(n);
      if (c.tagName !== n.tagName || cCls !== nCls) {
        container.replaceChild(n, c);
      } else if (cCls === "khud__codeWrap" && patchCodeWrap(c, n)) {
        // 代码块原地增量更新，保留横向滚动与复制按钮状态
      } else if (c.tagName === "UL" || c.tagName === "OL") {
        patchListBlock(c, n, animateNew);
      } else if (c.innerHTML !== n.innerHTML) {
        c.innerHTML = n.innerHTML;
      }
    }
    for (let i = keep; i < nextNodes.length; i++) {
      const n = nextNodes[i];
      if (animateNew) markInOnce(n);
      container.appendChild(n);
    }
    for (let i = curNodes.length - 1; i >= nextNodes.length; i--) {
      container.removeChild(curNodes[i]);
    }
  }

  // 工具列表无闪烁增量更新：保留已有行并柔滑进入新增工具行
  function diffToolsDom(container, list) {
    if (!container) return;
    if (!Array.isArray(list) || !list.length) { container.innerHTML = ""; return; }
    if (list.length > 3) {
      const prevOpen = !!(container.querySelector(".khud__aiToolsFold") && container.querySelector(".khud__aiToolsFold").open);
      container.innerHTML = renderToolsHtml(list);
      const fold = container.querySelector(".khud__aiToolsFold");
      if (fold && prevOpen) fold.open = true;
      return;
    }
    if (container.querySelector(".khud__aiToolsFold")) container.innerHTML = "";
    const existing = new Map();
    for (const el of Array.from(container.children)) {
      if (el.dataset && el.dataset.tid) existing.set(el.dataset.tid, el);
    }
    const wantIds = new Set();
    list.forEach((raw) => {
      const t = normTool(raw);
      wantIds.add(t.id);
      const cur = existing.get(t.id);
      const tpl = document.createElement("template");
      tpl.innerHTML = toolRowHtml(t, !cur);
      const fresh = tpl.content.firstElementChild;
      if (!cur) {
        container.appendChild(fresh);
      } else {
        cur.classList.toggle("is-active", t.status === "run");
        if (t.summary) cur.title = t.summary;
        const cBadge = cur.querySelector(".khud__aiBadge");
        const fBadge = fresh.querySelector(".khud__aiBadge");
        if (cBadge && fBadge && (cBadge.className !== fBadge.className || cBadge.textContent !== fBadge.textContent)) {
          cBadge.className = fBadge.className; cBadge.textContent = fBadge.textContent;
        }
        const cName = cur.querySelector(".khud__aiTName"), fName = fresh.querySelector(".khud__aiTName");
        if (cName && fName && cName.textContent !== fName.textContent) cName.textContent = fName.textContent;
        const cArg = cur.querySelector(".khud__aiTArg"), fArg = fresh.querySelector(".khud__aiTArg");
        if (cArg && fArg && cArg.textContent !== fArg.textContent) cArg.textContent = fArg.textContent;
        const cSt = cur.querySelector(".khud__aiTStat"), fSt = fresh.querySelector(".khud__aiTStat");
        if (cSt && fSt && (cSt.className !== fSt.className || cSt.textContent !== fSt.textContent)) {
          cSt.className = fSt.className; cSt.textContent = fSt.textContent;
        }
      }
    });
    for (const [id, el] of existing) {
      if (!wantIds.has(id)) el.remove();
    }
  }

  // 自适应流式文本缓释：把跨境突发包化成丝滑连续文字流，不硬吐
  function kickAiStreamPacer() {
    if (aiStreamRaf) return;
    const step = () => {
      aiStreamRaf = 0;
      if (!isOpen || mode !== "ai") return;
      const target = aiState.text || "";
      if (prefersReducedMotion()) {
        aiDispText = target;
      } else if (aiDispText.length < target.length) {
        const rem = target.length - aiDispText.length;
        const take = rem <= 16 ? Math.min(rem, 3) : Math.min(rem, Math.max(4, Math.ceil(rem * 0.26)));
        aiDispText = target.slice(0, aiDispText.length + take);
      } else if (aiDispText.length > target.length) {
        aiDispText = target;
      }
      const d = ensureAiDom();
      if (d && !aiState.showHelp && !aiState.err) {
        const stillTyping = aiDispText.length < target.length;
        const stillLive = aiState.running || stillTyping;
        diffMdDom(d.body, renderMd(aiDispText, { streaming: stillLive, typing: stillTyping }), true);
        syncAiHeight(false);
      }
      if (aiDispText.length < target.length) {
        aiStreamRaf = requestAnimationFrame(step);
      } else if (aiStreamDone) {
        aiStreamDone = false;
        if (d && !aiState.showHelp && !aiState.err) {
          diffMdDom(d.body, renderMd(aiState.text, { streaming: false }), false);
          syncAiHeight(false);
        }
      }
    };
    aiStreamRaf = requestAnimationFrame(step);
  }

  function ensureAiDom() {
    if (aiDom || !aiEl) return aiDom;
    aiEl.classList.add("is-empty");
    aiEl.style.height = "0px";
    aiEl.innerHTML = `
      <div class="khud__aiInner">
        <div class="khud__aiHist"></div>
        <div class="khud__aiCurr">
          <div class="khud__aiPrompt" hidden></div>
          <div class="khud__aiTools"></div>
          <details class="khud__aiThink" hidden>
            <summary class="khud__aiThinkSum"></summary>
            <div class="khud__aiThinkBody"></div>
          </details>
          <div class="khud__md"></div>
        </div>
      </div>`;
    aiDom = {
      inner: aiEl.querySelector(".khud__aiInner"),
      hist: aiEl.querySelector(".khud__aiHist"),
      prompt: aiEl.querySelector(".khud__aiPrompt"),
      tools: aiEl.querySelector(".khud__aiTools"),
      think: aiEl.querySelector(".khud__aiThink"),
      thinkSum: aiEl.querySelector(".khud__aiThinkSum"),
      thinkBody: aiEl.querySelector(".khud__aiThinkBody"),
      body: aiEl.querySelector(".khud__md"),
    };
    if (typeof ResizeObserver !== "undefined" && !aiRO) {
      aiRO = new ResizeObserver(() => {
        if (isOpen && mode === "ai") syncAiHeight(false);
      });
      aiRO.observe(aiDom.inner);
    }
    aiEl.addEventListener("scroll", () => {
      const dist = aiEl.scrollHeight - aiEl.scrollTop - aiEl.clientHeight;
      aiScrollLock = dist <= 36;
      syncAiMask();
    }, { passive: true });
    aiEl.addEventListener("wheel", (e) => {
      if (e.deltaY < 0) { aiScrollLock = false; syncAiMask(); }
    }, { passive: true });
    aiDom.thinkSum.addEventListener("click", () => { aiState.userToggledThink = true; });
    aiDom.hist.addEventListener("click", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest(".khud__aiTurnBtn") : null;
      if (!btn) return;
      const turnEl = btn.closest(".khud__aiTurn");
      if (!turnEl) return;
      e.preventDefault();
      setTurnOpen(turnEl, turnEl.dataset.open !== "1", false);
      syncAiCtxBtnState();
    });
    aiDom.hist.addEventListener("toggle", () => { syncAiHeight(false); }, true);
    aiDom.tools.addEventListener("toggle", () => { syncAiHeight(false); }, true);
    aiEl.addEventListener("click", (e) => {
      const copyBtn = e.target && e.target.closest ? e.target.closest(".khud__copy") : null;
      if (!copyBtn) return;
      const pre = copyBtn.closest(".khud__codeWrap")?.querySelector("pre code");
      const txt = pre ? pre.textContent : "";
      if (txt && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => {
          copyBtn.textContent = "copied";
          copyBtn.classList.add("is-ok");
          setTimeout(() => { copyBtn.textContent = "copy"; copyBtn.classList.remove("is-ok"); }, 1200);
        }).catch(() => {});
      }
    });
    return aiDom;
  }

  function hydrateHistoryTurn(turnEl) {
    const idx = +turnEl.dataset.idx;
    const t = aiState.history[idx];
    const box = turnEl.querySelector(".khud__aiTurnBody");
    if (!t || !box) return;
    let html = "";
    if (Array.isArray(t.tools) && t.tools.length) html += `<div class="khud__aiTools">${renderToolsHtml(t.tools)}</div>`;
    if (t.thinking) html += `<details class="khud__aiThink"><summary>思考过程</summary><div class="khud__aiThinkBody">${esc(t.thinking)}</div></details>`;
    html += `<div class="khud__md">${renderMd(t.reply || "（无正文输出）")}</div>`;
    box.innerHTML = html;
    turnEl.dataset.rendered = "1";
  }

  function setTurnOpen(turnEl, wantOpen, instant = false) {
    if (!turnEl) return;
    const next = !!wantOpen;
    if ((turnEl.dataset.open === "1") === next && turnEl.classList.contains("is-open") === next) return;
    turnEl.dataset.open = next ? "1" : "0";
    const btn = turnEl.querySelector(".khud__aiTurnBtn");
    if (next && turnEl.dataset.rendered !== "1") hydrateHistoryTurn(turnEl);
    if (btn) btn.setAttribute("aria-expanded", String(next));
    if (!aiState.running) aiScrollLock = false;
    if (instant || prefersReducedMotion()) {
      const clip = turnEl.querySelector(".khud__aiTurnClip");
      if (clip) clip.style.transition = "none";
      turnEl.classList.toggle("is-open", next);
      if (clip) { void clip.offsetHeight; clip.style.transition = ""; }
      syncAiHeight(instant);
      return;
    }
    if (next) {
      void turnEl.offsetHeight;
      requestAnimationFrame(() => {
        if (!turnEl.isConnected || turnEl.dataset.open !== "1") return;
        turnEl.classList.add("is-open");
        syncAiHeight(false);
      });
    } else {
      turnEl.classList.remove("is-open");
      syncAiHeight(false);
    }
  }

  function syncAiCtxBtnState() {
    if (!aiDom || !aiDom.hist || !aiCtxBtn) return;
    const turns = Array.from(aiDom.hist.querySelectorAll(".khud__aiTurn"));
    if (!turns.length) return;
    const allOpen = turns.every((el) => el.dataset.open === "1");
    aiState.ctxExpanded = allOpen;
    aiCtxBtn.textContent = allOpen ? "收起" : `上下文(${turns.length})`;
  }

  function scheduleAiRender(flags = { head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: true }) {
    for (const k of Object.keys(flags)) { if (flags[k]) aiDirty[k] = true; }
    if (aiRaf) return;
    aiRaf = requestAnimationFrame(() => {
      aiRaf = 0;
      flushAiRender();
    });
  }

  function flushAiRender(forceStatic = false) {
    const d = ensureAiDom();
    if (!d) return;

    const histTurns = aiState.running
      ? aiState.history
      : (aiState.history.length > 1 ? aiState.history.slice(0, -1) : []);

    if (aiDirty.head) {
      aiDirty.head = false;
      setPromptText(aiState.running ? "ai…>" : "ai>");
      if (aiCtxBtn) {
        const showCtx = histTurns.length > 0;
        aiCtxBtn.hidden = !showCtx;
        if (aiCtxSep) aiCtxSep.hidden = !showCtx;
        if (showCtx) aiCtxBtn.textContent = aiState.ctxExpanded ? "收起" : `上下文(${histTurns.length})`;
      }
      if (aiSessBtn) {
        aiSessBtn.textContent = aiState.sessionId
          ? `${aiState.sessionArchived ? "归档" : "会话"} #${aiState.sessionId.slice(0, 4)}`
          : (aiState.sessionsCount > 0 ? `会话(${aiState.sessionsCount})` : "会话");
      }
      renderAiFooterTelemetry();
    }

    if (aiDirty.hist) {
      aiDirty.hist = false;
      const sig = `${aiState.sessionId || "new"}|${histTurns.map((t) => t.id || t.ts).join(",")}`;
      if (sig !== aiHistSig) {
        aiHistSig = sig;
        if (!histTurns.length) {
          d.hist.innerHTML = "";
        } else {
          d.hist.innerHTML = histTurns.map((t, i) => {
            const toolsN = Array.isArray(t.tools) ? t.tools.length : 0;
            const meta = [toolsN ? `${toolsN} 调用` : "", t.ms ? fmtMs(t.ms) : ""].filter(Boolean).join(" · ");
            return `<div class="khud__aiTurn${aiState.ctxExpanded ? " is-open" : ""}" data-idx="${i}" data-open="${aiState.ctxExpanded ? "1" : "0"}"><button type="button" class="khud__aiTurnBtn" aria-expanded="${aiState.ctxExpanded ? "true" : "false"}"><span class="khud__aiTurnQ">${esc((t.prompt || "").replace(/\s+/g, " "))}</span><span class="khud__aiTurnMeta">${esc(meta)}</span></button><div class="khud__aiTurnClip"><div class="khud__aiTurnBody"></div></div></div>`;
          }).join("");
          if (aiState.ctxExpanded) {
            d.hist.querySelectorAll(".khud__aiTurn").forEach((el) => hydrateHistoryTurn(el));
          }
        }
      }
    }

    if (aiDirty.prompt) {
      aiDirty.prompt = false;
      if (aiState.showHelp) {
        d.prompt.hidden = false;
        d.prompt.textContent = "help";
      } else if (aiState.prompt) {
        d.prompt.hidden = false;
        d.prompt.textContent = aiState.prompt;
      } else {
        d.prompt.hidden = true;
        d.prompt.textContent = "";
      }
    }

    if (aiDirty.tools) {
      aiDirty.tools = false;
      diffToolsDom(d.tools, aiState.showHelp ? [] : aiState.tools);
    }

    if (aiDirty.think) {
      aiDirty.think = false;
      if (aiState.showHelp || !aiState.thinking) {
        d.think.hidden = true;
        d.think.classList.remove("is-live");
      } else {
        d.think.hidden = false;
        const stillThinking = aiState.running && !aiState.text;
        d.think.classList.toggle("is-live", stillThinking);
        const dur = aiState.thinkStartAt ? fmtMs((aiState.thinkEndAt || Date.now()) - aiState.thinkStartAt) : "";
        d.thinkSum.textContent = (stillThinking ? "思考中" : "思考过程") + (dur ? ` · ${dur}` : "");
        d.thinkBody.textContent = aiState.thinking;
        if (stillThinking) d.thinkBody.scrollTop = d.thinkBody.scrollHeight;
        if (!aiState.userToggledThink) d.think.open = stillThinking;
      }
    }

    if (aiDirty.body) {
      aiDirty.body = false;
      if (aiState.showHelp) {
        d.body.innerHTML = renderMd(AI_HELP_MD);
      } else if (aiState.err) {
        d.body.innerHTML = `<div class="khud__aiErr">${esc(aiState.err)}</div>`;
      } else if (aiState.running || (!forceStatic && aiDispText.length < (aiState.text || "").length)) {
        if (!aiState.text && !aiDispText) diffMdDom(d.body, renderMd("", { streaming: true }), false);
        else kickAiStreamPacer();
      } else if (aiState.text) {
        aiDispText = aiState.text;
        diffMdDom(d.body, renderMd(aiState.text, { streaming: false }), false);
      } else {
        aiDispText = "";
        d.body.innerHTML = "";
      }
    }

    syncAiHeight(false);
    if (aiDirty.scroll) {
      aiDirty.scroll = false;
      syncAiMask();
    }
  }

  function agentUrl(sub) {
    return `${API_BASE}/agent${sub}${sub.includes("?") ? "&" : "?"}_t=${Date.now()}`;
  }
  function agentFetch(sub, opts = {}) {
    const hdrs = authHeaders({ "Cache-Control": "no-cache, no-store", "Pragma": "no-cache", ...(opts.headers || {}) });
    return fetch(agentUrl(sub), { ...opts, cache: "no-store", headers: hdrs });
  }
  function detachAiStream() {
    stopAiTimers();
    if (aiState.controller) {
      try { aiState.controller.abort(); } catch {}
      aiState.controller = null;
    }
  }

  let aiFlashTimer = 0;
  function flashAiStat(msg, ms = 1600) {
    clearTimeout(aiFlashTimer);
    updateStatus(msg);
    aiFlashTimer = setTimeout(() => {
      aiFlashTimer = 0;
      if (isOpen && mode === "ai" && !aiState.running && !input.value.trim()) updateStatus();
    }, ms);
  }
  function toggleAiCtx() {
    const next = !aiState.ctxExpanded;
    aiState.ctxExpanded = next;
    const d = ensureAiDom();
    const turns = d && d.hist ? Array.from(d.hist.querySelectorAll(".khud__aiTurn")) : [];
    if (turns.length) {
      if (aiCtxBtn) aiCtxBtn.textContent = next ? "收起" : `上下文(${turns.length})`;
      turns.forEach((el) => setTurnOpen(el, next, false));
    } else {
      aiHistSig = "";
      scheduleAiRender({ head: true, hist: true });
    }
    updateStatus();
  }
  function showAiHelp() {
    aiState.showHelp = true;
    pulseAiSwap();
    render([], "", "");
    scheduleAiRender({ head: true, prompt: true, tools: true, think: true, body: true, scroll: false });
    if (aiEl) aiEl.scrollTop = 0;
  }
  function rejectAiCmd(bad) {
    shakeBox();
    flashAiStat(`未知指令 ${bad}`, 2200);
  }

  let aiPopOpen = false, aiPopRaf = 0;
  function closeModelPop() {
    aiPopOpen = false;
    if (aiPopRaf) { cancelAnimationFrame(aiPopRaf); aiPopRaf = 0; }
    if (aiPopEl) aiPopEl.classList.remove("is-open");
    if (aiModelBtn) {
      aiModelBtn.classList.remove("is-open");
      aiModelBtn.setAttribute("aria-expanded", "false");
    }
  }
  function isModelOptionCurrent(m) {
    if (m.engine === "agy") return aiState.engine === "agy" && (aiState.agyModel || aiState.model) === m.agyModel;
    return aiState.engine === "claude" && aiState.effort === m.effort;
  }
  function renderModelPop() {
    if (!aiPopEl) return;
    const lockedEng = currentLockedEngine();
    const wk = aiState.quota && aiState.quota.agy && aiState.quota.agy.weekly;
    const ds = aiState.quota && aiState.quota.deepseek;
    const groups = [
      { id: "claude", title: "DeepSeek Flash", meta: ds && ds.total ? `¥${ds.total}` : "", items: AI_MODELS.filter((m) => m.engine === "claude") },
      { id: "agy", title: "Antigravity", meta: wk ? `周 ${wk.pct}%` : "", items: AI_MODELS.filter((m) => m.engine === "agy") },
    ];
    aiPopEl.innerHTML = groups.map((g, gi) => {
      const dis = !!(lockedEng && lockedEng !== g.id);
      const rightTag = dis ? '<span class="khud__popLock">需新会话</span>' : (g.meta ? `<span class="khud__popMeta">${esc(g.meta)}</span>` : "");
      const head = `<div class="khud__popGrp${gi > 0 ? " khud__popSep" : ""}"><span>${esc(g.title)}</span>${rightTag}</div>`;
      const rowsHtml = g.items.map((m) => {
        const cur = isModelOptionCurrent(m);
        return `<button type="button" class="khud__popItem${cur ? " is-cur" : ""}${dis ? " is-locked" : ""}" data-mkey="${esc(m.key)}"${dis ? ' aria-disabled="true"' : ""}><i class="khud__popDot" aria-hidden="true"></i><span class="khud__popLbl">${esc(m.label || m.title)}</span><span class="khud__popSub">${cur ? "当前" : esc(m.sub)}</span></button>`;
      }).join("");
      return head + rowsHtml;
    }).join("");
  }
  function openModelPop() {
    if (!aiPopEl || !aiModelBtn || !root) return;
    if (aiPopRaf) { cancelAnimationFrame(aiPopRaf); aiPopRaf = 0; }
    renderModelPop();
    aiPopEl.style.transition = "none";
    aiPopEl.classList.remove("is-open");
    const rootR = root.getBoundingClientRect();
    const rect = aiModelBtn.getBoundingClientRect();
    const popW = Math.min(220, rootR.width - 24);
    const left = Math.max(12, Math.min(rect.left - rootR.left, rootR.width - popW - 12));
    aiPopEl.style.left = `${Math.round(left)}px`;
    aiPopEl.style.top = "";
    aiPopEl.style.bottom = "";
    const estH = aiPopEl.offsetHeight || 220;
    const spaceAbove = rect.top - rootR.top - 12;
    const spaceBelow = rootR.bottom - rect.bottom - 12;
    if (spaceAbove >= estH || spaceAbove >= spaceBelow) {
      aiPopEl.classList.remove("is-down");
      aiPopEl.style.bottom = `${Math.round(rootR.bottom - rect.top + 8)}px`;
    } else {
      aiPopEl.classList.add("is-down");
      aiPopEl.style.top = `${Math.round(rect.bottom - rootR.top + 8)}px`;
    }
    void aiPopEl.offsetHeight;
    void getComputedStyle(aiPopEl).transform;
    aiPopEl.style.transition = "";
    aiPopOpen = true;
    aiModelBtn.classList.add("is-open");
    aiModelBtn.setAttribute("aria-expanded", "true");
    aiPopRaf = requestAnimationFrame(() => {
      aiPopRaf = requestAnimationFrame(() => {
        aiPopRaf = 0;
        if (aiPopEl && aiPopOpen) aiPopEl.classList.add("is-open");
      });
    });
  }
  function toggleModelPop() {
    if (aiPopOpen) closeModelPop();
    else openModelPop();
  }

  async function switchAiModel(cfg) {
    const lockedEng = currentLockedEngine();
    if (lockedEng && lockedEng !== cfg.engine) {
      closeModelPop();
      shakeBox();
      flashAiStat(lockedEng === "agy" ? "AGY 对话无法切至 Flash，请先点新会话" : "Flash 对话无法切至 AGY，请先点新会话", 2400);
      return;
    }
    closeModelPop();
    setLoading(true);
    if (aiModelBtn) aiModelBtn.classList.add("is-swap");
    try {
      const body = { engine: cfg.engine };
      if (cfg.effort) body.effort = cfg.effort;
      if (cfg.agyModel) body.agyModel = cfg.agyModel;
      const r = await agentFetch("/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      setLoading(false);
      if (r.status === 401) { if (aiModelBtn) aiModelBtn.classList.remove("is-swap"); clearAuth(); startAuth({ type: "ai" }); return; }
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && d.error === "ENGINE_LOCKED") {
        if (aiModelBtn) aiModelBtn.classList.remove("is-swap");
        aiState.engineLocked = true;
        aiState.lockedEngine = d.sessionEngine || aiState.engine;
        shakeBox();
        flashAiStat(d.message || "跨引擎切换请先新开会话", 2400);
        return;
      }
      if (r.ok && d.ok) {
        aiState.model = d.model || cfg.model;
        aiState.effort = d.effort || cfg.effort || aiState.effort;
        aiState.engine = d.engine || cfg.engine;
        aiState.agyModel = d.agyModel || cfg.agyModel || aiState.agyModel;
        if (typeof d.engineLocked === "boolean") {
          aiState.engineLocked = d.engineLocked;
          aiState.lockedEngine = d.lockedEngine || null;
        }
        aiState.showHelp = false;
        const label = shortModelName(aiState.model, aiState.engine, aiState.effort);
        pushLog("ai /m", label);
        if (input.value.trim() || rows.length) {
          input.value = "";
          syncClearBtn();
          render([], "", "");
        }
        renderAiFooterTelemetry();
        requestAnimationFrame(() => { if (aiModelBtn) aiModelBtn.classList.remove("is-swap"); });
        scheduleAiRender({ head: true });
      } else {
        if (aiModelBtn) aiModelBtn.classList.remove("is-swap");
        flashAiStat(`切换失败 ${r.status}`);
      }
    } catch {
      setLoading(false);
      if (aiModelBtn) aiModelBtn.classList.remove("is-swap");
      flashAiStat("offline");
    }
  }

  async function runAiAbort() {
    input.value = "";
    syncClearBtn();
    render([], "aborting…", "");
    await agentFetch("/abort", { method: "POST" }).catch(() => {});
    detachAiStream();
    aiState.running = false;
    setLoading(false);
    pushLog("ai", "abort sent");
    syncAiState({ quiet: true });
  }

  async function runAiNew() {
    input.value = "";
    syncClearBtn();
    detachAiStream();
    render([], "new session…", "");
    await agentFetch("/reset", { method: "POST" }).catch(() => {});
    aiState.sessionId = null;
    aiState.sessionTitle = "";
    aiState.sessionArchived = false;
    aiState.engineLocked = false;
    aiState.lockedEngine = null;
    closeModelPop();
    aiState.history = [];
    aiState.prompt = "";
    aiState.text = "";
    aiDispText = "";
    aiStreamDone = false;
    aiState.thinking = "";
    aiState.tools = [];
    aiState.err = "";
    aiState.lastMs = 0;
    aiState.usage = { ctxTokens: 0, ctxLimit: 1000000, turnIn: 0, turnOut: 0, cacheRead: 0, totalIn: 0, totalOut: 0, totalCache: 0 };
    aiState.showHelp = false;
    aiState.sessionsList = null;
    aiHistSig = "";
    pushLog("ai", "new session");
    scheduleAiRender({ head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: true });
    updateStatus();
    syncAiState({ quiet: true });
  }

  async function fetchAiSessions(filterQ = "", viewMode = "s") {
    if (aiState.sessionsLoading) return;
    aiState.sessionsLoading = true;
    render([{ tag: "…", title: "拉取服务器对话列表…", sub: "no-cache" }], `/${viewMode}`, "");
    try {
      const res = await agentFetch("/sessions?scope=all", { method: "GET" });
      aiState.sessionsLoading = false;
      if (res.status === 401) { clearAuth(); startAuth({ type: "ai" }); return; }
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        render([{ tag: "err", title: `获取会话失败 (${res.status})`, sub: "", errRow: true }], "err", "");
        return;
      }
      aiState.sessionsList = Array.isArray(d.sessions) ? d.sessions : [];
      aiState.sessionsCount = Number(d.activeCount != null ? d.activeCount : aiState.sessionsList.filter((x) => !x.archived).length);
      aiState.archivedCount = Number(d.archivedCount != null ? d.archivedCount : aiState.sessionsList.filter((x) => !!x.archived).length);
      if (mode !== "ai") return;
      const curIn = input.value.trim();
      if (viewMode === "arc" && /^\/(?:arc|archive|gd)(?:\s|$)/i.test(curIn)) renderAiArchivePicker(filterQ);
      else if (viewMode === "del" && /^\/(?:del|delete|rm)(?:\s|$)/i.test(curIn)) renderAiDeletePicker(filterQ);
      else if (/^\/(?:s|sessions|ls|session)(?:\s|$)/i.test(curIn)) renderAiSessionPicker(filterQ);
    } catch {
      aiState.sessionsLoading = false;
      render([{ tag: "err", title: "无法连接服务器会话列表", sub: "offline", errRow: true }], "offline", "");
    }
  }

  function renderAiSessionPicker(q) {
    const all = aiState.sessionsList || [];
    const activeList = all.filter((s) => !s.archived);
    const archivedN = all.length - activeList.length;
    const ql = String(q || "").trim();
    const matched = activeList.filter((s) => !ql || matchNamePy(s.title || s.sessionId, ql) || String(s.sessionId).toLowerCase().includes(ql.toLowerCase()));
    const items = matched.map((s) => {
      const isCur = s.sessionId === aiState.sessionId;
      return {
        tag: isCur ? "●" : `${s.turns || 0}t`,
        title: s.title || s.sessionId.slice(0, 12),
        sub: `${shortModelName(s.model, s.engine, s.effort)} · ${fmtRelTime(s.updatedAt)}`,
        action: () => switchAiSession(s.sessionId),
      };
    });
    if (!items.length) {
      items.push({ tag: "—", title: ql ? `无匹配「${ql}」的活跃对话` : "暂无活跃历史对话", sub: "", actRow: true });
    }
    if (archivedN > 0) {
      items.push({
        tag: "arc",
        title: `已归档对话 (${archivedN})`,
        sub: "/arc 查看恢复",
        sep: true,
        actRow: true,
        action: () => { input.value = "/arc"; syncClearBtn(); evaluateAiInput("/arc"); safeFocus(); },
      });
    }
    items.push({ tag: "+", title: "新建空白对话", sub: "/new", sep: archivedN === 0, actRow: true, action: () => runAiNew() });
    render(items, "", ql);
  }

  function renderAiArchivePicker(q) {
    const all = aiState.sessionsList || [];
    const archList = all.filter((s) => !!s.archived);
    const ql = String(q || "").trim();
    const items = [];
    if (aiState.sessionId) {
      const curTitle = aiState.sessionTitle || `#${aiState.sessionId.slice(0, 6)}`;
      if (aiState.sessionArchived) {
        items.push({
          tag: "res",
          title: `取消归档当前对话 · ${curTitle}`,
          sub: "↵ 恢复至活跃",
          action: () => runAiSessionAction("unarchive", aiState.sessionId, { open: true }),
        });
      } else {
        items.push({
          tag: "arc",
          title: `归档当前对话 · ${curTitle}`,
          sub: "↵ 归档收起",
          action: () => runAiSessionAction("archive", aiState.sessionId),
        });
      }
    }
    const matched = archList.filter((s) => !ql || matchNamePy(s.title || s.sessionId, ql) || String(s.sessionId).toLowerCase().includes(ql.toLowerCase()));
    matched.forEach((s, idx) => {
      items.push({
        tag: "归档",
        title: s.title || s.sessionId.slice(0, 12),
        sub: `${s.turns || 0}t · ${fmtRelTime(s.archivedAt || s.updatedAt)} · ↵ 恢复`,
        sep: idx === 0 && items.length > 0,
        action: () => runAiSessionAction("unarchive", s.sessionId, { open: true }),
      });
    });
    if (!matched.length && !items.length) {
      items.push({ tag: "—", title: "暂无可归档或已归档的对话", sub: "", actRow: true });
    }
    if (archList.length > 0) {
      const purgeIdx = items.length;
      items.push({
        tag: "clr",
        title: `清空全部已归档对话 (${archList.length})`,
        sub: "↵ 确认清空",
        sep: true,
        errRow: true,
        action: () => confirmPurgeArchived(purgeIdx),
      });
    }
    render(items, "", ql);
  }

  function renderAiDeletePicker(q) {
    const all = aiState.sessionsList || [];
    const ql = String(q || "").trim();
    const sorted = [...all].sort((a, b) => (b.sessionId === aiState.sessionId ? 1 : 0) - (a.sessionId === aiState.sessionId ? 1 : 0));
    const matched = sorted.filter((s) => !ql || matchNamePy(s.title || s.sessionId, ql) || String(s.sessionId).toLowerCase().includes(ql.toLowerCase()));
    if (!matched.length) {
      render([{ tag: "—", title: ql ? `无匹配「${ql}」的对话` : "暂无可删除的历史对话", sub: "", actRow: true }], "", ql);
      return;
    }
    const items = matched.map((s, idx) => {
      const isCur = s.sessionId === aiState.sessionId;
      const prefix = isCur ? "当前 · " : (s.archived ? "归档 · " : "");
      return {
        tag: isCur ? "del" : (s.archived ? "arc" : `${s.turns || 0}t`),
        title: `${prefix}${s.title || s.sessionId.slice(0, 12)}`,
        sub: `${fmtRelTime(s.updatedAt)} · ↵ 删除`,
        errRow: isCur,
        action: () => confirmDeleteAiSession(s.sessionId, idx, s.title || s.sessionId.slice(0, 8)),
      };
    });
    render(items, "", ql);
  }

  async function runAiSessionAction(action, sid, extra = {}) {
    input.value = "";
    syncClearBtn();
    setLoading(true);
    render([], action === "archive" ? "归档中…" : action === "unarchive" ? "恢复中…" : action === "rename" ? "重命名…" : "处理中…", "");
    try {
      const res = await agentFetch("/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, sessionId: sid, ...extra }),
      });
      setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "ai" }); return; }
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        aiState.sessionsList = null;
        aiHistSig = "";
        aiScrollLock = true;
        pulseAiSwap();
        pushLog(`ai /${action.slice(0, 3)}`, extra.title || (sid ? sid.slice(0, 8) : "ok"));
        await syncAiState();
        if (action === "archive") flashAiStat("已归档");
        else if (action === "unarchive") flashAiStat("已恢复");
        else if (action === "rename") flashAiStat(`已重命名 → ${d.title || extra.title}`);
      } else {
        updateStatus(d.error || `err ${res.status}`);
      }
    } catch {
      setLoading(false);
      updateStatus("offline");
    }
  }

  async function confirmPurgeArchived(rowIdx) {
    const key = "purge:archived";
    if (aiArmedKey !== key) {
      aiArmedKey = key;
      updateRowSub(rowIdx, "再按 ↵ 清空归档", "再次回车永久清空全部已归档对话", true);
      return;
    }
    aiArmedKey = "";
    await runAiSessionAction("purge", "", { scope: "archived" });
    updateStatus("已清空全部归档对话");
  }

  async function switchAiSession(sid) {
    if (!sid) return;
    input.value = "";
    syncClearBtn();
    aiState.sessionsList = null;
    aiState.showHelp = false;
    if (sid === aiState.sessionId) {
      render([], "已在当前会话", "");
      return;
    }
    setLoading(true);
    render([], "切换会话…", "");
    try {
      const res = await agentFetch("/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "switch", sessionId: sid }) });
      setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "ai" }); return; }
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        aiHistSig = "";
        aiScrollLock = true;
        pulseAiSwap();
        pushLog("ai /s", sid.slice(0, 8));
        await syncAiState();
      } else {
        updateStatus(d.error || `err ${res.status}`);
      }
    } catch {
      setLoading(false);
      updateStatus("offline");
    }
  }

  async function confirmDeleteAiSession(sid, rowIdx = 0, label = "") {
    const targetSid = sid || aiState.sessionId;
    if (!targetSid) {
      input.value = "";
      syncClearBtn();
      render([], "当前无已保存会话", "");
      return;
    }
    const key = `del:${targetSid}`;
    if (aiArmedKey !== key) {
      aiArmedKey = key;
      updateRowSub(rowIdx, "再按 ↵ 永久删除", `再次回车永久删除「${label || targetSid.slice(0, 8)}」`, true);
      return;
    }
    aiArmedKey = "";
    input.value = "";
    syncClearBtn();
    setLoading(true);
    render([], "删除中…", "");
    try {
      const res = await agentFetch(`/session?sessionId=${encodeURIComponent(targetSid)}`, { method: "DELETE" });
      setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "ai" }); return; }
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        aiState.sessionsList = null;
        aiHistSig = "";
        pulseAiSwap();
        pushLog("ai /del", `deleted ${targetSid.slice(0, 8)}`);
        await syncAiState();
        flashAiStat("已删除对话");
      } else {
        updateStatus(d.error || `err ${res.status}`);
      }
    } catch {
      setLoading(false);
      updateStatus("offline");
    }
  }

  function evaluateAiInput(raw) {
    aiArmedKey = "";
    const s = String(raw || "");
    const trimmed = s.trim();
    if (!trimmed) {
      aiState.sessionsList = null;
      render([], "", "");
      return;
    }
    const low = trimmed.toLowerCase();
    if (low === "help" || low === "?") {
      render([{ tag: "help", title: "查看指令表与示例", sub: "↵ 展开", action: () => { input.value = ""; syncClearBtn(); showAiHelp(); } }], "", "");
      return;
    }
    if (trimmed.startsWith("/")) {
      const parts = trimmed.split(/\s+/);
      const cmdTok = parts[0].toLowerCase();
      const argStr = parts.slice(1).join(" ").trim();

      if (cmdTok === "/m" || cmdTok === "/model") {
        const al = argStr.toLowerCase();
        const opts = AI_MODELS.filter((m) => !al || m.key.startsWith(al) || (m.aliases && m.aliases.some((a) => a.startsWith(al))) || m.title.toLowerCase().includes(al));
        if (!opts.length) {
          render([{ tag: "err", title: `未知档位「${argStr}」`, sub: "low / med / high / max / agy", errRow: true, action: () => rejectAiCmd(`/m ${argStr}`) }], `未知档位「${argStr}」`, "");
          return;
        }
        const lockedEng = currentLockedEngine();
        render(opts.map((m) => {
          const isCur = isModelOptionCurrent(m);
          const locked = !!(lockedEng && lockedEng !== m.engine);
          return {
            tag: isCur ? "●" : (locked ? "锁" : m.key),
            title: m.title,
            sub: isCur ? "当前使用" : (locked ? "跨引擎 · 需先 /new" : m.sub),
            actRow: locked,
            action: () => switchAiModel(m),
          };
        }), "", al);
        return;
      }

      if (cmdTok === "/s" || cmdTok === "/sessions" || cmdTok === "/ls" || cmdTok === "/session") {
        if (aiState.sessionsList) renderAiSessionPicker(argStr);
        else fetchAiSessions(argStr, "s");
        return;
      }

      if (cmdTok === "/arc" || cmdTok === "/archive" || cmdTok === "/gd") {
        if (aiState.sessionsList) renderAiArchivePicker(argStr);
        else fetchAiSessions(argStr, "arc");
        return;
      }

      if (cmdTok === "/del" || cmdTok === "/delete" || cmdTok === "/rm") {
        if (aiState.sessionsList) renderAiDeletePicker(argStr);
        else fetchAiSessions(argStr, "del");
        return;
      }

      if (cmdTok === "/ren" || cmdTok === "/rename" || cmdTok === "/title") {
        if (!aiState.sessionId) {
          render([{ tag: "—", title: "当前尚无已保存对话可重命名", sub: "", actRow: true }], "", "");
        } else if (!argStr) {
          render([{ tag: "ren", title: `当前标题：${aiState.sessionTitle || "#" + aiState.sessionId.slice(0, 6)}`, sub: "输入 /ren 新标题", actRow: true }], "", "");
        } else {
          render([{ tag: "ren", title: `重命名为「${argStr}」`, sub: "↵ 确认", action: () => runAiSessionAction("rename", aiState.sessionId, { title: argStr }) }], "", "");
        }
        return;
      }

      aiState.sessionsList = null;
      const matched = AI_COMMANDS.filter((c) => c.cmd.startsWith(cmdTok) || c.aliases.some((a) => a.startsWith(cmdTok)));
      if (!matched.length) {
        render([{ tag: "err", title: `未知指令 ${cmdTok}`, sub: "输入 /help 查看全部", errRow: true, action: () => rejectAiCmd(cmdTok) }], `未知指令 ${cmdTok}`, "");
        return;
      }
      render(matched.map((c) => ({
        tag: c.tag,
        title: c.title,
        sub: c.sub,
        tabFill: c.fillAi || c.cmd,
        action: () => {
          if (c.fillAi) {
            input.value = c.fillAi;
            syncClearBtn();
            evaluateAiInput(c.fillAi);
            safeFocus();
          } else {
            input.value = "";
            syncClearBtn();
            render([], "", "");
            c.exec();
          }
        },
      })), "", "");
      return;
    }

    aiState.sessionsList = null;
    if (rows.length) render([], "", "");
    updateStatus(aiState.running ? "生成中 · /stop 中止" : "");
  }

  async function consumeAgentSse(res) {
    const reader = res.body && res.body.getReader ? res.body.getReader() : null;
    if (!reader) return;
    const dec = new TextDecoder("utf-8");
    let buf = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) !== -1) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          let evName = "message", dataStr = "";
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith("event:")) evName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += (dataStr ? "\n" : "") + line.slice(5).trim();
          }
          if (!dataStr) continue;
          let payload;
          try { payload = JSON.parse(dataStr); } catch { continue; }
          if (evName === "init") {
            aiState.running = true;
            aiState.showHelp = false;
            aiState.err = "";
            aiState.prompt = payload.prompt || aiState.prompt;
            aiState.model = payload.model || aiState.model;
            if (payload.effort) aiState.effort = payload.effort;
            aiState.engine = payload.engine || aiState.engine;
            aiState.startedAt = payload.startedAt || Date.now();
            aiState.thinkStartAt = 0;
            aiState.thinkEndAt = 0;
            aiState.userToggledThink = false;
            if (!payload.replay) { aiState.text = ""; aiDispText = ""; aiStreamDone = false; aiState.thinking = ""; aiState.tools = []; }
            setLoading(true);
            scheduleAiRender({ head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: true });
            updateStatus(`${shortModelName(aiState.model, aiState.engine, aiState.effort)} · 连接中…`);
          } else if (evName === "session" && payload.sessionId) {
            aiState.sessionId = payload.sessionId;
            scheduleAiRender({ head: true });
          } else if (evName === "meta") {
            if (payload.sessionId) aiState.sessionId = payload.sessionId;
            if (payload.model) aiState.model = payload.model;
            if (payload.effort) aiState.effort = payload.effort;
            if (typeof payload.warm === "boolean") aiState.warm = payload.warm;
            updateStatus(`${shortModelName(aiState.model, aiState.engine, aiState.effort)} · ${payload.warm ? "热池" : "冷启"}`);
            scheduleAiRender({ head: true });
          } else if (evName === "thinking" && payload.text) {
            if (!aiState.thinkStartAt) {
              aiState.thinkStartAt = Date.now();
              if (!aiThinkTimer) aiThinkTimer = setInterval(() => { if (aiState.running && !aiState.text) scheduleAiRender({ think: true }); }, 250);
            }
            aiState.thinking += payload.text;
            updateStatus(`${shortModelName(aiState.model, aiState.engine, aiState.effort)} · 思考中…`);
            scheduleAiRender({ think: true, scroll: true });
          } else if (evName === "tool" && payload.name) {
            const t = normTool({ ...payload, status: payload.status || "run" });
            const exist = t.id && aiState.tools.find((x) => x.id === t.id);
            if (exist) {
              exist.name = t.name;
              exist.kind = t.kind;
              exist.input = t.input || exist.input;
            } else {
              aiState.tools.push(t);
            }
            updateStatus(activeToolBrief(aiState.tools));
            scheduleAiRender({ tools: true, scroll: true });
          } else if (evName === "tool_result") {
            const target = (payload.id && aiState.tools.find((x) => x.id === payload.id))
              || [...aiState.tools].reverse().find((x) => x.status === "run");
            if (target) {
              target.status = payload.ok === false || payload.error ? "err" : "ok";
              target.ms = payload.ms || target.ms || 0;
              if (payload.summary) target.summary = payload.summary;
              updateStatus(activeToolBrief(aiState.tools));
              scheduleAiRender({ tools: true });
            }
          } else if (evName === "usage" && payload) {
            aiState.usage = { ...aiState.usage, ...payload };
            renderAiFooterTelemetry();
          } else if (evName === "delta" && payload.text) {
            if (aiState.thinkStartAt && !aiState.thinkEndAt) {
              aiState.thinkEndAt = Date.now();
              if (aiThinkTimer) { clearInterval(aiThinkTimer); aiThinkTimer = 0; }
              scheduleAiRender({ think: true });
            }
            aiState.text += payload.text;
            if (!aiState.tools.some((x) => x.status === "run")) updateStatus();
            kickAiStreamPacer();
          } else if (evName === "done") {
            if (aiThinkTimer) { clearInterval(aiThinkTimer); aiThinkTimer = 0; }
            aiState.running = false;
            aiState.lastMs = payload.ms || 0;
            aiState.ttftMs = payload.ttftMs || 0;
            aiState.cacheRead = payload.cacheRead || 0;
            if (payload.usage) aiState.usage = { ...aiState.usage, ...payload.usage };
            if (payload.sessionId) aiState.sessionId = payload.sessionId;
            if (aiState.prompt || aiState.text) {
              const localTurn = {
                id: payload.runId || `local-${Date.now()}`,
                ts: Date.now(),
                prompt: aiState.prompt,
                reply: aiState.text,
                thinking: aiState.thinking,
                tools: aiState.tools.slice(),
                ms: aiState.lastMs,
              };
              const lastH = aiState.history[aiState.history.length - 1];
              if (!lastH || lastH.id !== localTurn.id) aiState.history = [...aiState.history, localTurn];
            }
            setLoading(false);
            pushLog("ai", `${shortModelName(aiState.model, aiState.engine, aiState.effort)} · ${fmtMs(payload.ms || 0)}`);
            if (aiDispText.length < (aiState.text || "").length && !prefersReducedMotion()) {
              aiStreamDone = true;
              kickAiStreamPacer();
            } else {
              aiDispText = aiState.text || "";
              aiStreamDone = false;
              scheduleAiRender({ body: true });
            }
            scheduleAiRender({ head: true, tools: true, think: true, scroll: true });
            updateStatus();
            setTimeout(() => { if (isOpen && mode === "ai" && !aiState.running) syncAiState({ quiet: true }); }, 280);
          } else if (evName === "aborted") {
            stopAiTimers();
            aiState.running = false;
            aiDispText = aiState.text || "";
            aiStreamDone = false;
            setLoading(false);
            pushLog("ai", "aborted", true);
            scheduleAiRender({ head: true, tools: true, body: true });
            flushAiRender(true);
            updateStatus("aborted");
          } else if (evName === "error") {
            stopAiTimers();
            aiState.running = false;
            aiState.err = payload.error || "agent error";
            aiDispText = "";
            aiStreamDone = false;
            setLoading(false);
            pushLog("ai", aiState.err.slice(0, 48), true);
            scheduleAiRender({ head: true, tools: true, body: true, scroll: true });
            flushAiRender(true);
            updateStatus("error");
          }
        }
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
      stopAiTimers();
      aiState.running = false;
      setLoading(false);
      scheduleAiRender({ head: true, body: true });
      updateStatus("stream closed");
    }
  }

  async function attachAiStream() {
    detachAiStream();
    const ctrl = new AbortController();
    aiState.controller = ctrl;
    try {
      const res = await agentFetch("/stream", { method: "GET", headers: { Accept: "text/event-stream" }, signal: ctrl.signal });
      if (res.status === 401) { clearAuth(); startAuth({ type: "ai" }); return; }
      if (!res.ok) return;
      await consumeAgentSse(res);
    } catch {}
  }

  async function syncAiState({ quiet = false } = {}) {
    if (!readAuth()) { startAuth({ type: "ai" }); return null; }
    if (!quiet) { setLoading(true); updateStatus("syncing…"); }
    try {
      const res = await agentFetch("/state", { method: "GET" });
      if (!quiet) setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "ai" }); return null; }
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        aiState.err = d.message || d.error || `err ${res.status}`;
        scheduleAiRender({ head: true, body: true });
        if (!quiet) updateStatus(`err ${res.status}`);
        return null;
      }
      aiState.model = d.model || "deepseek-flash";
      aiState.effort = d.effort || "low";
      aiState.engine = d.engine || "claude";
      aiState.agyModel = d.agyModel || "gemini-4-neon-medium";
      aiState.engineLocked = !!d.engineLocked;
      aiState.lockedEngine = d.lockedEngine || null;
      aiState.sessionId = d.sessionId || null;
      aiState.sessionTitle = d.sessionTitle || "";
      aiState.sessionArchived = !!d.sessionArchived;
      aiState.warm = !!d.warm;
      aiState.dnsIp = d.dnsIp || "";
      aiState.skills = Array.isArray(d.skills) ? d.skills : [];
      aiState.sessionsCount = Number(d.sessionsCount) || 0;
      aiState.archivedCount = Number(d.archivedCount) || 0;
      if (d.usage && typeof d.usage === "object") aiState.usage = { ...aiState.usage, ...d.usage };
      if (d.quota && typeof d.quota === "object") aiState.quota = { ...aiState.quota, ...d.quota };
      if (!quiet && d.engine === "agy" && !(d.quota && d.quota.agy && d.quota.agy.weekly)) {
        setTimeout(() => { if (isOpen && mode === "ai" && !aiState.running) syncAiState({ quiet: true }); }, 2800);
      }
      aiState.history = Array.isArray(d.history) ? d.history : [];
      aiState.running = !!d.running;
      aiState.err = d.configured || aiState.engine === "agy" ? "" : "服务器尚未配置有效 DeepSeek API Key";

      if (d.active && d.running) {
        aiState.showHelp = false;
        aiState.prompt = d.active.prompt || "";
        aiState.text = d.active.text || "";
        aiDispText = aiState.text;
        aiState.thinking = d.active.thinking || "";
        aiState.tools = Array.isArray(d.active.tools) ? d.active.tools.map(normTool) : [];
        aiState.startedAt = d.active.startedAt || Date.now();
        scheduleAiRender({ head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: true });
        if (aiState.tools.some((x) => x.status === "run")) updateStatus(activeToolBrief(aiState.tools));
        if (!aiState.controller) attachAiStream();
      } else {
        const last = aiState.history.length ? aiState.history[aiState.history.length - 1] : null;
        if (last) {
          aiState.prompt = last.prompt || "";
          aiState.text = last.reply || "";
          if (!aiStreamRaf) aiDispText = aiState.text;
          aiState.thinking = last.thinking || "";
          aiState.tools = Array.isArray(last.tools) ? last.tools.map(normTool) : [];
          aiState.lastMs = last.ms || aiState.lastMs || 0;
        } else if (!aiState.running) {
          aiState.prompt = ""; aiState.text = ""; if (!aiStreamRaf) aiDispText = ""; aiState.thinking = ""; aiState.tools = []; aiState.lastMs = 0;
        }
        scheduleAiRender({ head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: !quiet });
        if (!quiet) updateStatus();
      }
      return d;
    } catch {
      if (!quiet) setLoading(false);
      aiState.err = "无法连接服务器 Agent 桥接";
      scheduleAiRender({ head: true, body: true });
      if (!quiet) updateStatus("offline");
      return null;
    }
  }

  async function sendAiPrompt(raw) {
    const text = String(raw || "").trim();
    if (!text) return;
    if (text === "?" || text.toLowerCase() === "help") { showAiHelp(); return; }
    if (text.startsWith("/")) { rejectAiCmd(text.split(/\s+/)[0]); return; }

    detachAiStream();
    aiState.showHelp = false;
    aiState.running = true;
    aiState.prompt = text;
    aiState.text = "";
    aiDispText = "";
    aiStreamDone = false;
    aiState.thinking = "";
    aiState.tools = [];
    aiState.err = "";
    aiState.lastMs = 0;
    aiState.startedAt = Date.now();
    aiState.thinkStartAt = 0;
    aiState.thinkEndAt = 0;
    aiState.userToggledThink = false;
    aiScrollLock = true;
    setLoading(true);
    scheduleAiRender({ head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: true });
    updateStatus("连接服务器…");

    const ctrl = new AbortController();
    aiState.controller = ctrl;
    try {
      const res = await agentFetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ prompt: text }),
        signal: ctrl.signal,
      });
      if (res.status === 401) { setLoading(false); aiState.running = false; clearAuth(); startAuth({ type: "ai", prompt: text }); return; }
      if (res.status === 409) {
        updateStatus("已有任务运行中，同步实时流…");
        await syncAiState();
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        aiState.running = false;
        aiState.err = d.message || d.error || `HTTP ${res.status}`;
        setLoading(false);
        pushLog("ai", aiState.err.slice(0, 48), true);
        scheduleAiRender({ head: true, body: true, scroll: true });
        updateStatus(`err ${res.status}`);
        return;
      }
      await consumeAgentSse(res);
    } catch (e) {
      if (e && e.name === "AbortError") return;
      stopAiTimers();
      aiState.running = false;
      aiState.err = `连接中断 (${e && e.message ? e.message : "network"})`;
      setLoading(false);
      scheduleAiRender({ head: true, body: true, scroll: true });
      updateStatus("offline");
    }
  }

  async function enterAiMode(initialPrompt = "") {
    if (!readAuth()) { startAuth({ type: "ai", prompt: initialPrompt || "" }); return; }
    setMode("ai");
    aiState.showHelp = false;
    aiState.sessionsList = null;
    aiScrollLock = true;
    render([], "syncing…", "", { animate: false });
    ensureAiDom();
    scheduleAiRender({ head: true, hist: true, prompt: true, tools: true, think: true, body: true, scroll: true });
    requestAnimationFrame(() => { safeFocus(); syncViewport(); });
    if (initialPrompt) {
      await syncAiState();
      if (!aiState.running) {
        if (initialPrompt === "?" || initialPrompt.toLowerCase() === "help" || initialPrompt.toLowerCase() === "/help") showAiHelp();
        else sendAiPrompt(initialPrompt);
      }
    } else {
      await syncAiState();
    }
  }

  let probeSeq = 0;
  async function probeFile(file, isReprobe = false) {
    const seq = ++probeSeq;
    vault.selected = file;
    vault.probe = {
      r2: { ok: false, pending: true, sub: "…" },
      oss: { ok: false, pending: true, sub: "…" },
    };
    if (isReprobe && mode === "file" && listEl && listEl.children.length >= 2) {
      updateFileSub(0, "…");
      updateFileSub(1, "…", `${file.name} · ${fmtSize(file.size)}`);
    } else {
      setMode("file");
      renderFileRows(`${file.name} · ${fmtSize(file.size)}`, true);
    }

    setLoading(true);
    const t0 = performance.now();
    try {
      const res = await fetch(`${API_BASE}/vault/probe`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: file.key }),
      });
      if (seq !== probeSeq) { setLoading(false); return; }
      const r2Ms = Math.round(performance.now() - t0);
      if (res.status === 401) { setLoading(false); clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setLoading(false);
        vault.probe.r2 = { ok: false, pending: false, sub: `err ${res.status}` };
        vault.probe.oss = { ok: false, pending: false, sub: "—" };
        updateFileSub(0, vault.probe.r2.sub, undefined, true);
        updateFileSub(1, vault.probe.oss.sub);
        pushLog(`probe ${file.name}`, `err ${res.status}`, true);
        return;
      }

      vault.probe.r2 = data.r2 && data.r2.available
        ? { ok: true, pending: false, sub: `${r2Ms}ms · ${data.colo || "APAC"}` }
        : { ok: false, pending: false, sub: "404" };
      updateFileSub(0, vault.probe.r2.sub, undefined, !vault.probe.r2.ok);

      if (!data.oss || !data.oss.configured || !data.oss.probeUrl) {
        setLoading(false);
        vault.probe.oss = { ok: false, pending: false, sub: "—" };
        updateFileSub(1, vault.probe.oss.sub);
        pushLog(`probe ${file.name}`, `r2:${r2Ms}ms oss:—`);
        return;
      }

      const t1 = performance.now();
      try {
        const oRes = await fetch(data.oss.probeUrl, { method: "HEAD", mode: "cors" });
        if (seq !== probeSeq) { setLoading(false); return; }
        const ossMs = Math.round(performance.now() - t1);
        vault.probe.oss = oRes.ok
          ? { ok: true, pending: false, sub: `${ossMs}ms · SH` }
          : { ok: false, pending: false, sub: String(oRes.status) };
      } catch (oe) {
        if (seq !== probeSeq) { setLoading(false); return; }
        vault.probe.oss = { ok: false, pending: false, sub: "err" };
      }
      setLoading(false);
      updateFileSub(1, vault.probe.oss.sub, undefined, !vault.probe.oss.ok);
      pushLog(`probe ${file.name}`, `r2:${vault.probe.r2.sub} oss:${vault.probe.oss.sub}`);
    } catch (e) {
      setLoading(false);
      if (seq !== probeSeq) return;
      vault.probe.r2 = { ok: false, pending: false, sub: "err" };
      vault.probe.oss = { ok: false, pending: false, sub: "—" };
      updateFileSub(0, "err", undefined, true);
      updateFileSub(1, "—");
      pushLog(`probe ${file.name}`, "offline", true);
    }
  }

  let rmArmed = false;
  function renderFileRows(stat, animate = false) {
    const f = vault.selected;
    if (!f) return;
    rmArmed = false;
    const p = vault.probe;
    render([
      { tag: "1", title: "R2", sub: p.r2.sub, action: () => downloadFile("r2") },
      { tag: "2", title: "OSS", sub: p.oss.sub, action: () => downloadFile("oss") },
      { tag: "3", title: "临时直链", sub: "10m · 复制", action: () => copyShareLink() },
      { tag: "r", title: "重新探活", sub: "probe", sep: true, actRow: true, action: () => probeFile(f, true) },
      {
        tag: "rm",
        title: "删除文件",
        sub: "R2 + OSS",
        actRow: true,
        action: () => {
          if (!rmArmed) {
            rmArmed = true;
            updateRowSub(4, "再按确认 ↵", "confirm delete", true);
            return;
          }
          rmArmed = false;
          deleteVaultKey(f.key);
        },
      },
      { tag: "..", title: `/${vault.prefix}`, sub: "返回", actRow: true, action: () => { setMode("vault"); renderVaultList("", true); } },
    ], stat, "", { animate });
  }

  async function copyShareLink() {
    const f = vault.selected;
    if (!f) return;
    const src = (vault.probe && vault.probe.oss && vault.probe.oss.ok) ? "oss" : "r2";
    setLoading(true);
    updateStatus(`link (${src})…`);
    try {
      const res = await fetch(`${API_BASE}/vault/ticket`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: f.key, source: src, ttl: 600 }),
      });
      setLoading(false);
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok || !d.url) {
        pushLog(`link ${f.name}`, `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(d.url);
        pushLog(`link ${f.name}`, `10m ${src} copied`);
        updateStatus("copied (10m)");
      } else {
        pushLog(`link ${f.name}`, `10m ${src} ready`);
        updateStatus(d.url.slice(0, 32) + "…");
      }
    } catch {
      setLoading(false);
      pushLog(`link ${f.name}`, "offline", true);
      updateStatus("offline");
    }
  }

  async function downloadFile(source) {
    const f = vault.selected;
    if (!f) return;
    const info = vault.probe && vault.probe[source];
    if (info && !info.pending && !info.ok) {
      pushLog(`dl ${source}`, "unavailable", true);
      updateStatus(`${source} unavailable`);
      return;
    }
    updateStatus(`ticket ${source}…`);
    try {
      const res = await fetch(`${API_BASE}/vault/ticket`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ key: f.key, source }),
      });
      if (res.status === 401) { clearAuth(); startAuth({ type: "wj", prefix: vault.prefix }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.url) {
        pushLog(`get ${f.name}`, `err ${res.status}`, true);
        updateStatus(`err ${res.status}`);
        return;
      }
      pushLog(`get ${f.name}`, `${source} ok`);
      updateStatus(`downloading (${source})`);
      const a = document.createElement("a");
      a.href = data.url;
      a.download = f.name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      pushLog(`get ${f.name}`, "offline", true);
      updateStatus("offline");
    }
  }

  function build() {
    if (root) return;
    injectStyle();
    root = document.createElement("div");
    root.className = "khud";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "终端");
    root.innerHTML = `
      <div class="khud__box">
        <div class="khud__bar">
          <span class="khud__prompt" aria-hidden="true">&gt;</span>
          <input class="khud__in" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
          <button type="button" class="khud__clr" aria-label="清空" tabindex="-1">&times;</button>
        </div>
        <div class="khud__listWrap is-empty"><i class="khud__cursor" aria-hidden="true"></i><ul class="khud__list" role="listbox"></ul></div>
        <div class="khud__ai" hidden></div>
        <ul class="khud__log" aria-live="polite"></ul>
        <div class="khud__foot">
          <span class="khud__statL"></span>
          <span class="khud__aiFootL" hidden>
            <button type="button" class="khud__fBtn khud__fModel" data-ai-act="model" aria-haspopup="menu" aria-expanded="false" title="切换模型 / 档位 (/m)"><span class="khud__fModelLbl"></span><svg class="khud__chev" viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M2.2 3.6 5 6.4 7.8 3.6" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            <span class="khud__fDiv" aria-hidden="true"></span>
            <span class="khud__aiStat" hidden>
              <span class="khud__ring" hidden>
                <svg viewBox="0 0 18 18" width="12" height="12" aria-hidden="true">
                  <circle class="khud__ringBg" cx="9" cy="9" r="6.2"/>
                  <circle class="khud__ringFg" cx="9" cy="9" r="6.2"/>
                </svg>
              </span>
              <span class="khud__tokTxt"><span class="khud__tokNum">0 / 1M</span><span class="khud__tokUnit">个 token</span></span>
            </span>
            <span class="khud__fDiv khud__balSep" hidden aria-hidden="true"></span>
            <span class="khud__bal" hidden><span class="khud__balCur">¥</span><span class="khud__balNum"></span></span>
          </span>
          <span class="khud__aiFoot" hidden>
            <button type="button" class="khud__fBtn is-accent" data-ai-act="jump" hidden>↓</button>
            <button type="button" class="khud__fBtn" data-ai-act="ctx" hidden>上下文</button>
            <span class="khud__fSep" data-ai-ctxsep hidden aria-hidden="true">·</span>
            <button type="button" class="khud__fBtn" data-ai-act="sessions">会话</button>
            <span class="khud__fSep" aria-hidden="true">·</span>
            <button type="button" class="khud__fBtn" data-ai-act="new">新会话</button>
          </span>
          <span class="khud__statR"></span>
        </div>
      </div>
      <div class="khud__pop" role="menu" aria-label="模型与档位"></div>`;
    document.body.appendChild(root);
    boxEl = root.querySelector(".khud__box");
    barEl = root.querySelector(".khud__bar");
    promptEl = root.querySelector(".khud__prompt");
    input = root.querySelector(".khud__in");
    clearBtn = root.querySelector(".khud__clr");
    listWrap = root.querySelector(".khud__listWrap");
    cursorEl = root.querySelector(".khud__cursor");
    listEl = root.querySelector(".khud__list");
    aiEl = root.querySelector(".khud__ai");
    logEl = root.querySelector(".khud__log");
    statLeft = root.querySelector(".khud__statL");
    statRight = root.querySelector(".khud__statR");
    aiFootL = root.querySelector(".khud__aiFootL");
    aiModelBtn = root.querySelector(".khud__fModel");
    aiModelLbl = root.querySelector(".khud__fModelLbl");
    aiStatWrap = root.querySelector(".khud__aiStat");
    aiRingWrap = root.querySelector(".khud__ring");
    aiRingFg = root.querySelector(".khud__ringFg");
    aiTokTxt = root.querySelector(".khud__tokTxt");
    aiTokNum = root.querySelector(".khud__tokNum");
    aiBalSep = root.querySelector(".khud__balSep");
    aiBalEl = root.querySelector(".khud__bal");
    aiBalNum = root.querySelector(".khud__balNum");
    aiPopEl = root.querySelector(".khud__pop");
    aiFootEl = root.querySelector(".khud__aiFoot");
    aiJumpBtn = root.querySelector('[data-ai-act="jump"]');
    aiCtxBtn = root.querySelector('[data-ai-act="ctx"]');
    aiCtxSep = root.querySelector("[data-ai-ctxsep]");
    aiSessBtn = root.querySelector('[data-ai-act="sessions"]');
    aiNewBtn = root.querySelector('[data-ai-act="new"]');

    aiFootL.addEventListener("pointerdown", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-ai-act="model"]') : null;
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      toggleModelPop();
    });
    aiPopEl.addEventListener("pointerdown", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest(".khud__popItem") : null;
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      if (btn.classList.contains("is-locked")) {
        const lockedEng = currentLockedEngine();
        closeModelPop();
        shakeBox();
        flashAiStat(lockedEng === "agy" ? "AGY 对话无法切至 Flash，请先点新会话" : "Flash 对话无法切至 AGY，请先点新会话", 2200);
        return;
      }
      const m = AI_MODELS.find((x) => x.key === btn.dataset.mkey);
      if (m) switchAiModel(m);
    });

    aiFootEl.addEventListener("pointerdown", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest("[data-ai-act]") : null;
      if (!btn) return;
      e.preventDefault();
      const act = btn.dataset.aiAct;
      if (act === "sessions") {
        if (/^\/(?:s|sessions|ls|session)\b/i.test(input.value.trim()) && rows.length) {
          input.value = "";
          syncClearBtn();
          evaluateAiInput("");
        } else {
          input.value = "/s";
          syncClearBtn();
          evaluateAiInput("/s");
        }
        safeFocus();
      } else if (act === "new") {
        runAiNew();
        safeFocus();
      } else if (act === "ctx") {
        toggleAiCtx();
      } else if (act === "jump") {
        aiScrollLock = true;
        if (aiEl) aiEl.scrollTo({ top: aiEl.scrollHeight, behavior: "smooth" });
        if (aiJumpBtn) aiJumpBtn.hidden = true;
      }
    });

    const nearBq = () => performance.now() - (window.__kataBqAt || 0) < 260;
    const isBqText = (s) => /^[`·]+$/.test(String(s || ""));
    const stripBq = (s) => String(s || "").replace(/[`·]+/g, "");

    try {
      const saved = stripBq(sessionStorage.getItem("kata:hud:q") || "");
      if (saved) input.value = saved;
    } catch (e) {}
    syncClearBtn();
    clearBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      input.value = "";
      syncClearBtn();
      if (mode === "normal") {
        try { sessionStorage.removeItem("kata:hud:q"); } catch (err) {}
        evaluate("");
      } else if (mode === "vault") {
        renderVaultList("");
      } else if (mode === "ai") {
        evaluateAiInput("");
      }
      safeFocus();
    });
    root.addEventListener("pointerdown", (e) => {
      if (aiPopOpen && aiPopEl && !aiPopEl.contains(e.target) && (!aiModelBtn || !aiModelBtn.contains(e.target))) {
        closeModelPop();
      }
      if (e.target === root) { e.preventDefault(); close(); }
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && isOpen && mode === "ai") syncAiState({ quiet: true });
    });
    listEl.addEventListener("scroll", () => { syncCursor(false); syncListMask(); }, { passive: true });
    listEl.addEventListener("mousemove", (e) => {
      if (isCoarse() || performance.now() - lastKeyNavAt < 120) return;
      const li = e.target && e.target.closest ? e.target.closest(".khud__item") : null;
      if (!li) return;
      const idx = +li.dataset.i;
      if (!Number.isNaN(idx) && idx !== active && rows[idx]) select(idx, false);
    }, { passive: true });

    // iOS Safari 触摸滚动隔离：阻断背景页穿透与边界回弹，滑动列表时自动收起键盘
    let touchY = 0, touchScroller = null;
    root.addEventListener("touchstart", (e) => {
      if (!e.touches || !e.touches.length) return;
      touchY = e.touches[0].clientY;
      touchScroller = e.target && e.target.closest ? e.target.closest(".khud__list, .khud__log, .khud__ai") : null;
    }, { passive: true });
    root.addEventListener("touchmove", (e) => {
      if (!e.touches || !e.touches.length) return;
      if (!touchScroller || touchScroller.scrollHeight <= touchScroller.clientHeight + 1) {
        e.preventDefault();
        return;
      }
      const dy = e.touches[0].clientY - touchY;
      if (touchScroller === listEl && Math.abs(dy) > 8 && document.activeElement === input) {
        input.blur();
      }
      const atTop = touchScroller.scrollTop <= 0 && dy > 0;
      const atBot = touchScroller.scrollTop + touchScroller.clientHeight >= touchScroller.scrollHeight - 1 && dy < 0;
      if (atTop || atBot) e.preventDefault();
    }, { passive: false });

    input.addEventListener("beforeinput", (e) => {
      if (mode !== "auth" && (isBqText(e.data) || (nearBq() && e.data && /[`·]/.test(e.data)))) {
        e.preventDefault();
      }
    });
    input.addEventListener("compositionend", () => {
      if (mode !== "auth" && (nearBq() || /[`·]/.test(input.value))) {
        const cleaned = stripBq(input.value);
        input.value = (input.__preBq != null && cleaned === input.__preBq) ? input.__preBq : cleaned;
        delete input.__preBq;
      }
      if (!isOpen) return;
      syncClearBtn();
      if (mode === "ai") evaluateAiInput(input.value);
      else if (mode === "vault") renderVaultList(input.value.trim());
      else if (mode === "normal") evaluate(input.value);
    });

    input.addEventListener("input", () => {
      if (mode !== "auth" && /[`·]/.test(input.value)) {
        const cleaned = stripBq(input.value);
        input.value = (input.__preBq != null && cleaned === input.__preBq) ? input.__preBq : cleaned;
        delete input.__preBq;
        if (nearBq()) return;
      }
      if (!isOpen) return;
      lastInputAt = performance.now();
      syncClearBtn();
      if (mode === "auth" || mode === "confirm") return;
      if (mode === "ai") { evaluateAiInput(input.value); return; }
      if (mode === "vault") { renderVaultList(input.value.trim()); return; }
      if (mode === "ops") {
        const v = input.value.trim().toLowerCase();
        if (v === "r") { input.value = ""; runOps(true); return; }
        if (v === "q" || v === "..") { input.value = ""; exitSubMode(); return; }
        return;
      }
      if (mode === "file") {
        const v = input.value.trim().toLowerCase();
        if (v === "1") { input.value = ""; syncClearBtn(); downloadFile("r2"); return; }
        if (v === "2") { input.value = ""; syncClearBtn(); downloadFile("oss"); return; }
        if (v === "3") { input.value = ""; syncClearBtn(); copyShareLink(); return; }
        if (v === "r") { input.value = ""; syncClearBtn(); probeFile(vault.selected, true); return; }
        if (v === ".." || v === "q") { input.value = ""; syncClearBtn(); setMode("vault"); renderVaultList(""); return; }
        return;
      }
      try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
      evaluate(input.value);
    });

    input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (mode === "ai") {
          if (aiPopOpen) { closeModelPop(); return; }
          if (rows.length || input.value.trim().startsWith("/")) {
            input.value = "";
            syncClearBtn();
            evaluateAiInput("");
            return;
          }
          if (aiState.showHelp) {
            aiState.showHelp = false;
            pulseAiSwap();
            scheduleAiRender({ head: true, prompt: true, tools: true, think: true, body: true });
            return;
          }
          detachAiStream();
          exitSubMode();
          return;
        }
        if (mode === "confirm") { confirmDel = null; setMode("vault"); renderVaultList("", true); return; }
        if (mode === "file") { setMode("vault"); renderVaultList(""); return; }
        if (mode === "vault" || mode === "auth" || mode === "ops") { exitSubMode(); return; }
        close();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        clearLogs();
        exitSubMode();
        return;
      }
      if (mode === "auth") {
        if (e.key === "Enter") { e.preventDefault(); submitAuth(); }
        return;
      }
      if (mode === "confirm") {
        if (e.key === "Enter") { e.preventDefault(); submitConfirmDelete(); }
        else if (e.key === "ArrowLeft" || (e.key === "Backspace" && !input.value)) {
          e.preventDefault(); confirmDel = null; setMode("vault"); renderVaultList("", true);
        }
        return;
      }
      if (mode === "ai") {
        if (e.key === "ArrowDown" && rows.length) { e.preventDefault(); lastKeyNavAt = performance.now(); select((active + 1) % rows.length, true); return; }
        if (e.key === "ArrowUp" && rows.length) { e.preventDefault(); lastKeyNavAt = performance.now(); select((active - 1 + rows.length) % rows.length, true); return; }
        if (e.key === "Tab" && rows.length && rows[active]) {
          e.preventDefault();
          const r = rows[active];
          if (r.tabFill) { input.value = r.tabFill; syncClearBtn(); evaluateAiInput(input.value); }
          else runRow(r);
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (rows.length && rows[active]) { runRow(rows[active]); return; }
          const v = input.value.trim();
          if (!v) return;
          if (v === "?" || v.toLowerCase() === "help") { input.value = ""; syncClearBtn(); showAiHelp(); return; }
          if (v.startsWith("/")) { rejectAiCmd(v.split(/\s+/)[0]); return; }
          input.value = "";
          syncClearBtn();
          sendAiPrompt(v);
        }
        return;
      }
      if (mode === "ops") {
        if (e.key === "ArrowLeft" || (e.key === "Backspace" && !input.value)) {
          e.preventDefault(); exitSubMode(); return;
        }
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
      if (e.key === "ArrowDown") { e.preventDefault(); lastKeyNavAt = performance.now(); if (rows.length) select((active + 1) % rows.length, true); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); lastKeyNavAt = performance.now(); if (rows.length) select((active - 1 + rows.length) % rows.length, true); return; }
      if (e.key === "Enter") { e.preventDefault(); if (rows[active]) runRow(rows[active]); }
    });

    listEl.addEventListener("click", (e) => {
      const li = e.target.closest(".khud__item");
      if (!li) return;
      const r = rows[+li.dataset.i];
      if (r) {
        runRow(r);
        if (isOpen && (!isCoarse() || r.fill != null)) safeFocus();
      }
    });
  }

  const isCoarse = () => !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  function safeFocus() {
    if (!input) return;
    try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
  }

  let savedScrollY = 0, scrollLocked = false;
  function lockPageScroll() {
    if (scrollLocked) return;
    scrollLocked = true;
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add("khud-lock");
    const b = document.body.style;
    b.position = "fixed";
    b.top = `-${savedScrollY}px`;
    b.left = "0";
    b.right = "0";
    b.width = "100%";
    b.overflow = "hidden";
  }
  function unlockPageScroll() {
    if (!scrollLocked) return;
    scrollLocked = false;
    document.documentElement.classList.remove("khud-lock");
    const b = document.body.style;
    b.position = "";
    b.top = "";
    b.left = "";
    b.right = "";
    b.width = "";
    b.overflow = "";
    const html = document.documentElement;
    const prevBeh = html.style.scrollBehavior;
    html.style.scrollBehavior = "auto";
    window.scrollTo(0, savedScrollY);
    html.style.scrollBehavior = prevBeh;
  }

  function syncViewport() {
    if (!isOpen || !root) return;
    if (aiPopOpen) closeModelPop();
    const vv = window.visualViewport;
    const vh = vv ? vv.height : window.innerHeight;
    const vt = vv ? vv.offsetTop : 0;
    root.style.top = vt + "px";
    root.style.height = vh + "px";
    if (listEl) {
      const barH = root.querySelector(".khud__bar")?.offsetHeight || 46;
      const logH = logEl ? logEl.offsetHeight : 0;
      const footH = root.querySelector(".khud__foot")?.offsetHeight || 32;
      const padV = isCoarse() ? 24 : 96;
      const availRaw = Math.floor(vh - barH - logH - footH - padV);
      if (mode === "ai") {
        const availAi = Math.max(180, Math.min(isCoarse() ? 460 : 540, availRaw));
        if (rows.length) {
          const listMax = Math.min(200, Math.floor(availAi * 0.42));
          listEl.style.maxHeight = listMax + "px";
          const usedList = Math.min(listMax, listEl.scrollHeight + 6);
          aiCapH = Math.max(120, availAi - usedList);
        } else {
          listEl.style.maxHeight = "200px";
          aiCapH = availAi;
        }
        syncAiHeight(false);
      } else {
        const avail = Math.max(112, Math.min(320, availRaw));
        listEl.style.maxHeight = avail + "px";
      }
    }
    syncCursor(true);
    syncListMask();
  }

  function syncCursor(instant = false) {
    if (!cursorEl || !listEl) return;
    const el = listEl.children[active];
    if (!el) { cursorEl.style.opacity = "0"; return; }
    const y = el.offsetTop - listEl.scrollTop + 6;
    const h = Math.max(12, el.offsetHeight - 12);
    if (instant) cursorEl.style.transition = "none";
    cursorEl.style.height = h + "px";
    cursorEl.style.transform = `translate3d(0, ${y}px, 0)`;
    cursorEl.style.opacity = (y + h > 0 && y < listEl.clientHeight) ? "1" : "0";
    if (instant) { void cursorEl.offsetHeight; cursorEl.style.transition = ""; }
  }

  function select(i, scrollInto = true) {
    active = i;
    const items = listEl.querySelectorAll(".khud__item");
    items.forEach((el, j) => {
      el.classList.toggle("is-act", j === i);
      el.setAttribute("aria-selected", String(j === i));
    });
    if (scrollInto && items[i]) items[i].scrollIntoView({ block: "nearest" });
    syncCursor(false);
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

  let heightTimer = 0;
  function render(items, stat, q, { animate = false } = {}) {
    rows = items;
    active = 0;
    updateStatus(stat);
    const prevH = listWrap ? listWrap.getBoundingClientRect().height : 0;
    clearTimeout(heightTimer);
    if (listWrap) listWrap.style.height = "";
    listEl.classList.remove("is-fade");
    if (!items.length) {
      listEl.innerHTML = "";
      if (cursorEl) cursorEl.style.opacity = "0";
      if (listWrap) {
        if (prevH > 4) {
          listWrap.style.height = prevH + "px";
          void listWrap.offsetHeight;
          listWrap.style.height = "0px";
          heightTimer = setTimeout(() => { if (listWrap) { listWrap.style.height = ""; listWrap.classList.add("is-empty"); if (mode === "ai") syncViewport(); } }, 185);
        } else {
          listWrap.classList.add("is-empty");
          if (mode === "ai") syncViewport();
        }
      }
      return;
    }
    if (listWrap) listWrap.classList.remove("is-empty");
    listEl.innerHTML = items.map((r, i) => `
      <li class="khud__item${i === 0 ? " is-act" : ""}${r.sep ? " is-sep" : ""}${r.actRow ? " is-act-row" : ""}${r.errRow ? " is-err-row" : ""}" role="option" aria-selected="${i === 0}" data-i="${i}">
        <span class="khud__tag">${esc(r.tag)}</span>
        <span class="khud__title">${r.rawTitle ? r.rawTitle : hl(r.title, q, r.titleIdx)}</span>
        <span class="khud__sub${r.sub === "…" ? " is-wait" : ""}">${esc(r.sub || "")}</span>
      </li>`).join("");
    const nextH = listWrap ? listWrap.getBoundingClientRect().height : 0;
    const rapidTyping = !animate && (performance.now() - lastInputAt < 90);
    if (listWrap && !rapidTyping && Math.abs(nextH - prevH) > 6) {
      listWrap.style.height = prevH + "px";
      void listWrap.offsetHeight;
      listWrap.style.height = nextH + "px";
      heightTimer = setTimeout(() => { if (listWrap) listWrap.style.height = ""; syncListMask(); if (mode === "ai") syncViewport(); }, 195);
    }
    if (animate) {
      void listEl.offsetWidth;
      listEl.classList.add("is-fade");
    }
    requestAnimationFrame(() => { syncCursor(true); syncListMask(); if (mode === "ai") syncViewport(); });
  }

  function setTheme(m) {
    const map = { day: "day", "昼": "day", zhou: "day", light: "day", night: "night", "夜": "night", ye: "night", dark: "night", story: "story", "随": "story", sui: "story", auto: "story" };
    const v = map[(m || "").toLowerCase()];
    if (!v) return false;
    try { localStorage.setItem("kata:theme", v); } catch (e) {}
    if (v === "story") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = v;
    document.querySelectorAll('.seg[data-pref="theme"] button').forEach((b) => b.setAttribute("aria-pressed", String(b.value === v)));
    pushLog(`t ${v}`, "ok");
    return v;
  }

  function runRow(r) {
    if (r.action) { r.action(); return; }
    if (r.fill != null) {
      input.value = r.fill;
      syncClearBtn();
      try { sessionStorage.setItem("kata:hud:q", input.value); } catch (e) {}
      safeFocus();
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
        if (merged.length !== rows.length) render(merged.slice(0, 12), `${merged.length} hits`, q);
      } catch (e) {}
    }, 280);
  }

  function evaluate(raw) {
    clearTimeout(remoteTimer);
    const s = (raw || "").trim();
    if (!s) {
      const recent = posts.slice(0, 5).map(postRow);
      render(recent, posts.length ? `${posts.length} posts` : "…", "");
      return;
    }
    const parts = s.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    if (cmd === "clear" || cmd === "cl" || cmd === "cls") {
      render([{ tag: "cl", title: "clear log", sub: "↵", action: () => { clearLogs(); exitSubMode(); } }], "clear", "");
      return;
    }

    if (cmd === "?" || cmd === "help" || cmd === "h" || cmd === "bz") {
      render(HELP_ROWS.map((h) => ({ tag: h.tag, title: h.title, sub: h.sub, fill: h.fill, run: h.run })), "help", "");
      return;
    }

    if (cmd === "login" || cmd === "dl" || cmd === "denglu" || cmd === "su") {
      const cur = readAuth();
      if (cur) {
        render([{
          tag: "ok",
          title: `already logged in · ${cur.user && cur.user.id || "Wh1te"}`,
          sub: "tc to logout",
          action: () => { pushLog("dl", `already logged in (${cur.user && cur.user.id || "Wh1te"})`); exitSubMode(); },
        }], "auth", "");
      } else {
        render([{ tag: "dl", title: "login Wh1te", sub: "↵", action: () => startAuth(null) }], "auth", "");
      }
      return;
    }
    if (cmd === "logout" || cmd === "tc" || cmd === "tuichu") {
      render([{ tag: "tc", title: "logout", sub: "↵", action: () => { clearAuth(); pushLog("tc", "logged out"); exitSubMode(); } }], "auth", "");
      return;
    }

    if (cmd === "ai" || cmd === "agent" || cmd === "ask") {
      const prompt = args.join(" ").trim();
      const authed = !!readAuth();
      render([{
        tag: authed ? "ai" : "lock",
        title: prompt ? `ai: ${prompt}` : "进入服务器 Agent（DeepSeek · 实时零缓存）",
        sub: authed ? "Claude Code ↵" : "login",
        action: () => enterAiMode(prompt),
      }], "ai", "");
      return;
    }

    if (cmd === "wj" || cmd === "wenjian" || cmd === "vault" || cmd === "f") {
      const target = args.join("/");
      const authed = !!readAuth();
      render([{ tag: authed ? "wj" : "lock", title: target ? `/${target}` : "/vault", sub: authed ? "R2 · OSS" : "login", action: () => loadVault(target) }], "wj", "");
      return;
    }

    if (cmd === "up" || cmd === "upload") {
      const target = args.join("/");
      const authed = !!readAuth();
      render([{ tag: authed ? "up" : "lock", title: target ? `upload to /${target}` : "upload to /vault", sub: authed ? "多选 · 双源" : "login", action: () => triggerUpload(target) }], "up", "");
      return;
    }

    if (cmd === "md" || cmd === "mkdir") {
      const target = args.join("/");
      const authed = !!readAuth();
      render([{
        tag: authed ? "md" : "lock",
        title: target ? `mkdir /${target.replace(/\/?$/, "/")}` : "mkdir <路径>",
        sub: authed ? "R2 + OSS" : "login",
        action: () => { if (target) makeVaultDir(target); },
      }], "md", "");
      return;
    }

    if (cmd === "zip" || cmd === "dlall") {
      const target = args.join("/");
      const authed = !!readAuth();
      render([{
        tag: authed ? "zip" : "lock",
        title: target ? `zip /${target}` : "zip /vault",
        sub: authed ? "打包下载" : "login",
        action: () => downloadFolderZip(target, "oss"),
      }], "zip", "");
      return;
    }

    if (cmd === "zt" || cmd === "status" || cmd === "zhuangtai" || cmd === "ops") {
      const authed = !!readAuth();
      render([{ tag: authed ? "zt" : "lock", title: "server & edge status", sub: authed ? "↵" : "login", action: () => runOps(false) }], "zt", "");
      return;
    }

    if (cmd === "sx" || cmd === "refresh" || cmd === "shuaxin") {
      const authed = !!readAuth();
      render([{ tag: authed ? "sx" : "lock", title: "refresh blog cache", sub: authed ? "↵" : "login", action: () => runRefresh() }], "sx", "");
      return;
    }

    if (cmd === "theme" || cmd === "zhuti" || cmd === "t") {
      const arg = args[0] || "";
      const opts = [
        { tag: "day", title: "昼", sub: "day", action: () => { setTheme("day"); close(); } },
        { tag: "night", title: "夜", sub: "night", action: () => { setTheme("night"); close(); } },
        { tag: "auto", title: "随", sub: "story", action: () => { setTheme("story"); close(); } },
      ];
      const al = arg.toLowerCase();
      const matched = al ? opts.filter((o) => o.sub.startsWith(al) || o.title.includes(arg)) : opts;
      render(matched.length ? matched : opts, "theme", "");
      return;
    }

    if (cmd === "rand" || cmd === "random" || cmd === "sj" || cmd === "suiji") {
      render([{
        tag: "sj", title: "random post", sub: String(posts.length),
        action: () => {
          if (!posts.length) return;
          const pick = posts[Math.floor(Math.random() * posts.length)];
          close();
          location.href = pick.href;
        },
      }], "rand", "");
      return;
    }

    if (cmd === "go" || cmd === "cd" || cmd === "open" || cmd === "tz") {
      const q = args.join(" ").toLowerCase();
      const matched = DESTS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q) || d.keys.some((k) => k.includes(q)));
      render(matched.map((d) => ({ tag: d.ext ? "ext" : "go", title: d.name, sub: d.sub, href: d.href, ext: d.ext })), `${matched.length}`, q);
      return;
    }

    if (cmd === "ls" || cmd === "fl" || cmd === "cat") {
      const target = args.join(" ");
      if (!target) {
        const counts = {};
        posts.forEach((p) => (p.catNames || []).forEach((c) => { counts[c] = (counts[c] || 0) + 1; }));
        const list = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({
          tag: String(n), title: name, sub: `s ${name}`, fill: `s ${name} `,
        }));
        render(list, `${list.length} cats`, "");
        return;
      }
      const cat = matchCategory(target);
      const list = filterPosts(cat || target, "").slice(0, 12).map(postRow);
      render(list, cat ? `${cat} (${list.length})` : "0", "");
      return;
    }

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
    render(hits.slice(0, 12).map(postRow), `${hits.length} hits`, q);
    if (q) scheduleRemoteSearch(catName, q);
  }

  function open(prefill) {
    build();
    hydrateFromCache();
    isOpen = true;
    lockPageScroll();
    root.classList.add("is-open");
    hydrateLogDom();
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncViewport);
      window.visualViewport.addEventListener("scroll", syncViewport);
    }
    window.addEventListener("resize", syncViewport);
    syncViewport();
    if (typeof prefill === "string") {
      setMode("normal");
      input.value = prefill;
      evaluate(prefill);
    } else if (mode === "vault") {
      renderVaultList(input.value.trim());
    } else if (mode === "file") {
      renderFileRows(vault.selected ? vault.selected.name : "");
    } else if (mode === "ops") {
      runOps(true);
    } else if (mode === "ai") {
      syncAiState();
    } else if (mode === "auth") {
      startAuth(authTarget);
    } else {
      evaluate(input.value);
    }
    syncClearBtn();
    // 延后 1 帧聚焦（防 Windows IME 漏字）；触屏设备不强行抢焦弹键盘，避免未点输入就遮挡列表
    requestAnimationFrame(() => {
      if (!isOpen) return;
      if (!isCoarse()) {
        safeFocus();
        if (input.type === "text") input.setSelectionRange(input.value.length, input.value.length);
      }
      syncViewport();
    });
    ensureIndex().then(() => { if (isOpen && mode === "normal") evaluate(input.value); });
  }

  function close() {
    if (!root || !isOpen) return;
    isOpen = false;
    setLoading(false);
    detachAiStream();
    clearTimeout(remoteTimer);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener("resize", syncViewport);
      window.visualViewport.removeEventListener("scroll", syncViewport);
    }
    window.removeEventListener("resize", syncViewport);
    root.style.top = "";
    root.style.height = "";
    if (listEl) listEl.style.maxHeight = "";
    closeModelPop();
    resetAiHeight();
    if (input.__preBq != null) {
      input.value = input.__preBq;
      delete input.__preBq;
    }
    if (mode === "auth" || mode === "confirm") { confirmDel = null; input.value = ""; setMode("normal"); }
    if (mode === "normal") {
      const clean = input.value.replace(/[`·]+$/, "");
      input.value = clean;
      try { sessionStorage.setItem("kata:hud:q", clean); } catch (e) {}
    }
    input.blur();
    root.classList.remove("is-open");
    unlockPageScroll();
  }

  window.KataHUD = { open, close, toggle: () => (isOpen ? close() : open()) };
})();
