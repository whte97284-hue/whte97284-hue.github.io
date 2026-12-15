#!/usr/bin/env node
/**
 * 拉取 Pixiv 日榜缩略图到本地目录，生成 manifest.json 供后续同步到上海 OSS。
 * 用法：node scripts/sync-pixiv-oss.mjs [输出目录]
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.argv[2] || ".tmp-pixiv-daily");
const OSS_BASE = "https://kata-assets-wh1te.oss-cn-shanghai.aliyuncs.com/assets/pixiv-daily";
const API_URL = "https://api-worker.wh1te.top/pixiv/rank";

const thumbUrl = (u) => u.replace(/\/c\/[^/]+\/img-master\//, "/c/600x1200_90_webp/img-master/");

async function main() {
  const res = await fetch(API_URL, {
    headers: {
      Origin: "https://b.wh1te.top",
      Referer: "https://b.wh1te.top/",
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error(`Pixiv API HTTP ${res.status}`);
  const data = await res.json();
  const date = String(data.date || new Date().toISOString().slice(0, 10).replace(/-/g, ""));
  const list = (data.list || []).filter((x) => x && x.id && x.url && /\/img-master\//.test(x.url));
  if (!list.length) throw new Error("Empty Pixiv list");

  const dayDir = path.join(OUT_DIR, date);
  fs.mkdirSync(dayDir, { recursive: true });

  const items = {};
  let okCount = 0;
  let idx = 0;

  async function worker() {
    while (idx < list.length) {
      const it = list[idx++];
      const u = thumbUrl(it.url);
      try {
        const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 KataPixivSync/1.0" } });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 512) continue;
        const file = `${it.id}.webp`;
        fs.writeFileSync(path.join(dayDir, file), buf);
        items[String(it.id)] = `${OSS_BASE}/${date}/${file}`;
        okCount++;
      } catch {}
    }
  }

  await Promise.all(Array.from({ length: 6 }, worker));
  const manifest = { date, updatedAt: new Date().toISOString(), count: okCount, items };
  fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest));
  console.log(`Synced ${okCount}/${list.length} images for ${date} into ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
