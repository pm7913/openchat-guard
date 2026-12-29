/**
 * 文字連結判斷測試：哪些文字訊息會被當成導流連結。不需要登入。
 *   npm run test:links
 */
import { judgeQr, judgeText } from "./qr-policy.js";
import { isPrivateHost, isShortLinkCandidate, resolveBlockedRedirect, type FetchLike, type LookupLike } from "./redirect.js";

/** 測試用的自訂封鎖網域（config.json 的 extraBlockDomains） */
const EXTRA = ["https://scam-shop.com/", "*.evil.example"];

const cases: [text: string, shouldBlock: boolean][] = [
  // 會處理
  ["https://url.kr/qlzmri", true],
  ["https://url.asia/ut2mzt", true],
  ["看這裡 myppt.cc/abc123", true],
  ["https://lurl.cc/xyz99", true],
  ["https://risu.io/AbCd", true],
  ["https://supr.link/AbCd", true],
  ["https://ssur.cc/AbCd", true],
  ["https://linktr.ee/stock_guru", true],
  ["https://portaly.cc/stock_guru", true],
  ["免費飆股群 https://line.me/ti/g2/AbCdEfGh12 名額有限", true],
  ["加官方助理領報告 lin.ee/xYz123", true],
  ["https://liff.line.me/1234567890-AbCdEfGh", true],
  ["進群：t.me/stock_vip", true],
  ["https://wa.me/886912345678", true],
  ["https://chat.whatsapp.com/AbCdEf", true],
  ["進去領免費體驗 bit.ly/3xYz9", true],
  ["https://reurl.cc/AbCdE", true],
  ["ｈｔｔｐｓ：／／ｌｉｎ．ｅｅ／ａｂｃ", true], // 全形
  ["lin。ee/abc", true], // 句號代替點
  ["https://lin​.ee/abc", true], // 零寬字元
  ["line://ti/p/@abc8899", true],
  // 免費網域
  ["物盡其用 · 安心交換\r\nokbin.eu.cc/IjX00vF/", true],
  ["二手交換群 https://okbin.eu.cc", true],
  ["看這裡 abc.us.kg", true],
  ["https://free-stock.duckdns.org/join", true],
  ["https://a1b2.trycloudflare.com/", true],
  ["eu.cc 是什麼？", true], // 免費網域本身也算
  // 自訂網域
  ["優惠在這 https://scam-shop.com/promo", true],
  ["https://www.scam-shop.com/", true],
  ["https://x.evil.example/abc", true],
  // 不處理
  ["台積電今天又漲了，有人有抱嗎？", false],
  ["分享一篇新聞 https://www.cna.com.tw/news/afe/202611100001.aspx", false],
  ["https://tw.stock.yahoo.com/quote/2330.TW", false],
  ["https://www.youtube.com/watch?v=abc123", false],
  ["加 L I N E：@abc8899 領取今日明牌", false], // 沒有連結，QR 守衛不判斷文字內容
  ["我的 email 是 someone@example.com", false],
  // 純文字引導加入其他群（不附連結）
  ["還沒進群的成員請儘快申請加入哦😃😃", true],
  ["還 沒 進 群 的 成 員 請 儘 快 申 請 加 入", true],
  ["请尽快申请加入", true],
  ["還沒加入新群的趕快進來", true],
  ["VIP群名額不多，要的盡快加入", true],
  ["尚未進群的朋友請申請加入", true],
  ["還沒進群的 https://example-group.com 趕快加入", true],
  ["大家盡快加入討論吧", false],
  ["我還沒進群耶，新群是什麼？", false],
  ["申請加入要等管理員審核嗎", false],
  ["主力今天盡快出貨了", false],
  // 假冒公告叫大家搬群
  ["請各位成員配合移至新2群，明日統一核準，新訊息通知會在新社群公佈， 給大家帶來不便之處希望諒解😊", true],
  ["本群即將停用，請大家轉移到新社群", true],
  ["请各位成员移至2群", true],
  ["請問大家要移到新群嗎？", false],
  ["叫大家移至新2群的是詐騙，小心", false],
  ["大家注意，資金轉到AI族群了", false],
  ["請問各位資金是轉到新族群了", false],
  ["請大家把停損移到2元", false],
  ["今天 3.5% 的漲幅不錯", false],
  ["股價 2330.TW 收在 1050", false],
  ["https://notscam-shop.com/", false], // 名字很像，但不是自訂網域或它的子網域
  ["https://www.cna.com.tw/news/aipl/202611130001.aspx", false],
  // LINE TODAY 新聞（網域跟 LINE 小程式一樣，但不是導流）
  ["https://liff.line.me/1454987169-1WAXAP3K/v3/article/j7pDOrx?utm_source=lineshare", false],
  ["https://today.line.me/tw/v2/article/j7pDOrx", false],
  // 新聞連結旁邊夾帶導流連結還是要處理
  ["https://liff.line.me/1454987169-1WAXAP3K/v3/article/abc 想賺錢加 https://line.me/ti/g2/AbCd", true],
  ["https://liff.line.me/1454987169x-AbCd/v3/article/abc", true], // 頻道 ID 不完全一樣
  // 要求加 LINE + 不認識的連結（自架跳轉頁，網域每次換）
  ["加 LINE：https://hjgjhhf.com/UvmIaL 回覆【666】", true],
  ["加 L I N E 好友 https://abcxyz.top/k9", true],
  ["想進群的加賴 qwe123.com/a", true],
  ["加入好友領報告 https://zzz.vip/x", true],
  ["加 LINE 看 https://tw.stock.yahoo.com/quote/2330.TW", false], // 已知大站
  ["加 LINE TODAY 追蹤 https://liff.line.me/1454987169-1WAXAP3K/v3/article/j7pDOrx", false], // LINE 新聞
  ["這家 online 券商 https://hjgjhhf.com/UvmIaL", false], // 沒要人加 LINE
  ["鏈結添加： hjgjhhf.com/vE30FY", true],
  ["傳暗號 666 給我 https://qqq.top/a1", true],
  ["有興趣私訊 https://abc-stock.shop/x", true],
  ["添加後請傳暗號（666）", false], // 沒有連結，QR 守衛不判斷文字內容
  // 垃圾廣告詞 + 不認識的連結
  ["頂 級 1:1 複 刻 產 品 dada.web1337.net/ck3/", true],
  ["高仿名錶包包 https://abc-shop.top/", true],
  ["線上娛樂城 首儲送 https://win888.vip/a", true],
  ["在家刷單日結 https://job-easy.cc/x", true],
  ["名牌包複刻好多 https://www.ettoday.net/news/123", false], // 新聞大站
  ["多空博弈很激烈 https://myblog.tw/post/1", false],
  ["超AI 概念股整理 https://myblog.tw/post/2", false],
  ["複刻版球鞋好醜", false], // 沒有連結
];

/** 守衛學到的導流網域（guard-state.json 的 learnedDomains） */
const LEARNED = ["hjgjhhf.com"];
const learnedCases: [text: string, shouldBlock: boolean][] = [
  ["https://hjgjhhf.com/NewPath", true], // 同網域換路徑，沒寫加 LINE 也處理
  ["看這個 www.hjgjhhf.com/x", true],
  ["https://nothjgjhhf.com/x", false],
];

let pass = 0;
for (const [text, expected] of cases) {
  const v = judgeText(text, { extraDomains: EXTRA });
  const ok = v.block === expected;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${v.block ? "處理  " : "不處理"}｜${text}${v.block ? `｜${v.reason}` : ""}`);
}
for (const [text, expected] of learnedCases) {
  const v = judgeText(text, { extraDomains: EXTRA, learnedDomains: LEARNED });
  const ok = v.block === expected;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${v.block ? "處理  " : "不處理"}｜學到的網域｜${text}${v.block ? `｜${v.reason}` : ""}`);
}
// QR Code 內容也套用同樣的免費網域和自訂網域規則
const qrCases: [qr: string, shouldBlock: boolean][] = [
  ["https://okbin.eu.cc/IjX00vF/", true],
  ["https://scam-shop.com/", true],
  ["https://www.cna.com.tw/", false],
  ["https://liff.line.me/1454987169-1WAXAP3K/v3/article/j7pDOrx", false],
];
for (const [qr, expected] of qrCases) {
  const v = judgeQr([qr], { extraDomains: EXTRA });
  const ok = v.block === expected;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${v.block ? "處理  " : "不處理"}｜QR：${qr}${v.block ? `｜${v.reason}` : ""}`);
}

let total = cases.length + learnedCases.length + qrCases.length;

// ── 未知短網址跳轉追蹤（純離線模擬，不連網） ──
const publicLookup: LookupLike = async (host) => (host === "internal.test" ? ["10.0.0.5"] : ["93.184.216.34"]);
/** javascript-obfuscator 風格的程式（字串陣列輪轉 while(!![]) + parseInt） */
const OBFUSCATED =
  "(function(a,b){var c=a();while(!![]){try{var d=parseInt(_d(0x361))/0x1+-parseInt(_d(0x162))/0x2;if(d===b)break;else c['push'](c['shift']());}catch(e){c['push'](c['shift']());}}}(_c,0xe72d8));" +
  "var _0x1=['\x68\x72\x65\x66'];".repeat(200);
const mockTable: Record<string, { status: number; location?: string; rejectHead?: boolean; body?: string }> = {
  "https://foo.bz/x9k2": { status: 302, location: "https://line.me/ti/g2/AbCdEf" },
  "https://foo.bz/hop1": { status: 301, location: "https://bar.bz/hop2" },
  "https://bar.bz/hop2": { status: 302, location: "https://lin.ee/ZxYvWu" },
  "https://foo.bz/nohead": { status: 302, location: "https://t.me/vip_group", rejectHead: true },
  "https://foo.bz/news": { status: 302, location: "https://www.cna.com.tw/news/1" },
  "https://fake.bz/UvmIaL": { status: 200, body: `<html><head><title>Add LINE friend &hellip;</title></head><body><script>/* 混淆 */</script></body></html>` },
  "https://fake.bz/zh": { status: 200, body: `<html><head><meta property="og:title" content="加入好友"><title>載入中</title></head></html>` },
  "https://fake.bz/meta": { status: 200, body: `<html><head><meta http-equiv="refresh" content="0;url=https://line.me/ti/g2/MetaGrp"></head></html>` },
  "https://fake.bz/js": { status: 200, body: `<html><head><title>loading</title><script>window.location.href = "https://lin.ee/JsHop";</script></head></html>` },
  "https://fake.bz/hop": { status: 302, location: "https://fake.bz/UvmIaL" },
  "https://fake.bz/blog": { status: 200, body: `<html><head><title>台積電法說會重點整理</title></head></html>` },
  "https://fake.bz/pdf": { status: 200, body: "Add LINE friend" },
  "https://fake.bz/cloak": { status: 200, body: `<html><head><title>opening &hellip;</title></head><body><script>${OBFUSCATED}</script><div id="code">opening &hellip;</div></body></html>` },
  "https://fake.bz/cloak-cut": { status: 200, body: `<html><head><title>opening</title></head><body><script>${OBFUSCATED.repeat(20)}` }, // 超過讀取上限、script 沒收尾
  "https://fake.bz/article": { status: 200, body: `<html><head><title>心得</title></head><body><script>${OBFUSCATED}</script><article>${"台積電今天走勢很強，".repeat(40)}</article></body></html>` },
  "https://free.bz/ck3/": {
    status: 200,
    body: `<html><body><script type="text/javascript" src="/aes.js" ></script><script>var a=toNumbers("f655"),b=toNumbers("9834"),c=toNumbers("e54c");document.cookie="__test="+toHex(slowAES.decrypt(c,2,a,b))+"; path=/"; location.href="https://free.bz/ck3/?i=1";</script></body></html>`,
  },
  "https://fake.bz/spa": { status: 200, body: `<html><head><title>App</title></head><body><div id="root"></div><script>${"var a=1;".repeat(1000)}</script></body></html>` },
};
let fetchedUrls: string[] = [];
const mockFetch: FetchLike = async (url, init) => {
  fetchedUrls.push(`${init?.method ?? "GET"} ${url}`);
  const row = mockTable[url];
  if (!row) return new Response(null, { status: 404 });
  if (row.rejectHead && init?.method === "HEAD") return new Response(null, { status: 405 });
  const headers: Record<string, string> = {};
  if (row.location) headers.location = row.location;
  if (row.body !== undefined) headers["content-type"] = url.endsWith("/pdf") ? "application/pdf" : "text/html;charset=UTF-8";
  const body = init?.method === "HEAD" ? null : (row.body ?? null);
  return new Response(body, { status: row.status, headers });
};

const redirectChecks: [name: string, fn: () => Promise<boolean>][] = [
  ["候選連結：未知短網址納入", async () => isShortLinkCandidate("https://foo.bz/x9k2") === "https://foo.bz/x9k2"],
  ["候選連結：知名新聞站略過", async () => isShortLinkCandidate("https://www.cna.com.tw/news/1") === null],
  ["候選連結：內網位址拒絕", async () => isPrivateHost("127.0.0.1") && isPrivateHost("localhost") && isShortLinkCandidate("http://127.0.0.1/abc") === null],
  [
    "1 跳短網址跳轉至 LINE 群組 → 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://foo.bz/x9k2"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.text?.includes("line.me/ti/g2/AbCdEf"));
    },
  ],
  [
    "2 跳短網址跳轉至 lin.ee → 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://foo.bz/hop1"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.text?.includes("lin.ee/ZxYvWu"));
    },
  ],
  [
    "HEAD 回 405 改 GET 追到 Telegram → 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://foo.bz/nohead"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.text?.includes("t.me/vip_group"));
    },
  ],
  [
    "短網址跳轉至一般新聞 → 不處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://foo.bz/news"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return v === null;
    },
  ],
  [
    "網頁標題「Add LINE friend」（JS 藏連結）→ 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://fake.bz/UvmIaL"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.reason.includes("偽裝成 LINE 加好友頁"));
    },
  ],
  [
    "og:title「加入好友」→ 處理",
    async () => Boolean((await resolveBlockedRedirect(["https://fake.bz/zh"], { fetcher: mockFetch, lookup: publicLookup, useCache: false }))?.block),
  ],
  [
    "meta refresh 指向 LINE 群組 → 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://fake.bz/meta"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.text?.includes("line.me/ti/g2/MetaGrp"));
    },
  ],
  [
    "JS 寫死 location.href 指向 lin.ee → 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://fake.bz/js"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.text?.includes("lin.ee/JsHop"));
    },
  ],
  [
    "先跳轉再停在偽裝頁 → 處理",
    async () => Boolean((await resolveBlockedRedirect(["https://fake.bz/hop"], { fetcher: mockFetch, lookup: publicLookup, useCache: false }))?.block),
  ],
  [
    "一般網頁標題 → 不處理",
    async () => (await resolveBlockedRedirect(["https://fake.bz/blog"], { fetcher: mockFetch, lookup: publicLookup, useCache: false })) === null,
  ],
  [
    "不是 HTML（PDF）→ 不讀內容、不處理",
    async () => (await resolveBlockedRedirect(["https://fake.bz/pdf"], { fetcher: mockFetch, lookup: publicLookup, useCache: false })) === null,
  ],
  [
    "加密跳轉頁（標題 opening …、全是混淆程式）→ 處理並標記可學習網域",
    async () => {
      const v = await resolveBlockedRedirect(["https://fake.bz/cloak"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.reason.includes("加密跳轉頁") && v.learnHost === "fake.bz");
    },
  ],
  [
    "加密跳轉頁超過讀取上限 → 仍處理",
    async () => Boolean((await resolveBlockedRedirect(["https://fake.bz/cloak-cut"], { fetcher: mockFetch, lookup: publicLookup, useCache: false }))?.block),
  ],
  [
    "有混淆程式但頁面有正常文章 → 不處理",
    async () => (await resolveBlockedRedirect(["https://fake.bz/article"], { fetcher: mockFetch, lookup: publicLookup, useCache: false })) === null,
  ],
  [
    "免費架站空間防機器人頁（slowAES + __test）→ 處理",
    async () => {
      const v = await resolveBlockedRedirect(["https://free.bz/ck3/"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return Boolean(v?.block && v.reason.includes("免費架站空間") && v.learnHost === "free.bz");
    },
  ],
  [
    "一般單頁應用（大段程式、沒混淆特徵）→ 不處理",
    async () => (await resolveBlockedRedirect(["https://fake.bz/spa"], { fetcher: mockFetch, lookup: publicLookup, useCache: false })) === null,
  ],
  [
    "DNS 解析為內網 IP → 不發請求（防 SSRF）",
    async () => {
      fetchedUrls = [];
      const v = await resolveBlockedRedirect(["https://internal.test/abc"], { fetcher: mockFetch, lookup: publicLookup, useCache: false });
      return v === null && fetchedUrls.length === 0;
    },
  ],
  [
    "第一次逾時不快取成安全，第二次追到 LINE → 處理",
    async () => {
      let calls = 0;
      const flaky: FetchLike = async (url, init) => {
        calls++;
        if (calls === 1) throw new Error("timeout");
        return mockFetch(url === "https://foo.bz/flaky" ? "https://foo.bz/x9k2" : url, init);
      };
      const first = await resolveBlockedRedirect(["https://foo.bz/flaky"], { fetcher: flaky, lookup: publicLookup });
      const second = await resolveBlockedRedirect(["https://foo.bz/flaky"], { fetcher: flaky, lookup: publicLookup });
      return first === null && Boolean(second?.block);
    },
  ],
  [
    "確定沒跳轉的結果會快取，不重複發請求",
    async () => {
      let calls = 0;
      const counting: FetchLike = async (url, init) => {
        calls++;
        return mockFetch(url, init);
      };
      await resolveBlockedRedirect(["https://foo.bz/cached"], { fetcher: counting, lookup: publicLookup });
      await resolveBlockedRedirect(["https://foo.bz/cached"], { fetcher: counting, lookup: publicLookup });
      return calls === 1;
    },
  ],
];

for (const [name, fn] of redirectChecks) {
  total++;
  const ok = await fn();
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} 跳轉測試｜${name}`);
}

console.log(`\n${pass}/${total} 通過`);
process.exit(pass === total ? 0 : 1);
