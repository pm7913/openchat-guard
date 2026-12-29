/**
 * 導流連結判斷：QR Code 內容或文字訊息裡的連結，哪些一出現就視為詐騙導流。
 * 純字串比對，不需要網路或 AI。
 */
import { compactText, normalizeText } from "./normalize.js";

/**
 * LINE 自家的新聞連結：網域跟 LINE 加好友／小程式連結一樣，但只是新聞文章，不是導流。
 * 先比對這份白名單，命中就不處理。
 *   - today.line.me/...：LINE TODAY 網頁版
 *   - liff.line.me/1454987169-xxxx/...：LINE TODAY 在 App 裡的分享連結（1454987169 是 LINE TODAY 的頻道 ID）
 */
export const LINE_NEWS_LINK = /(?:(?:^|\/\/)today\.line\.me\/|(?:^|\/\/)liff\.line\.me\/1454987169-)\S*/gi;

function isLineNews(link: string): boolean {
  LINE_NEWS_LINK.lastIndex = 0;
  return LINE_NEWS_LINK.test(link.trim());
}

const BLOCK: [RegExp, string][] = [
  [/(^|\/\/|\.)line\.me\//i, "LINE 加好友／加群連結"],
  [/(^|\/\/)lin\.ee\//i, "LINE 官方帳號短連結"],
  [/liff\.line\.me/i, "LINE 小程式連結"],
  [/^line:\/\//i, "LINE App 連結"],
  [/(^|\/\/)(t|telegram)\.me\//i, "Telegram 連結"],
  [/(^|\/\/)(wa\.me|chat\.whatsapp\.com)\//i, "WhatsApp 連結"],
  [/weixin|wechat|u\.wechat\.com|wxp:\/\//i, "微信連結"],
  [
    /(^|\/\/)(reurl\.cc|bit\.ly|tinyurl\.com|ppt\.cc|myppt\.cc|pse\.is|lihi\d?\.(cc|com|me)|cutt\.ly|is\.gd|v\.gd|goo\.gl|rebrand\.ly|shorturl\.at|s\.id|t\.ly|url\.kr|url\.asia|url\.tw|lurl\.cc|risu\.io|supr\.link|ssur\.cc|gg\.gg|tiny\.cc|ow\.ly|rb\.gy|0rz\.tw|tinyurl\.tw)\//i,
    "短網址（常用來藏真正的連結）",
  ],
  [/(^|\/\/)(linktr\.ee|portaly\.cc)\//i, "多連結導流頁（常用來藏 LINE／群組連結）"],
];

/**
 * 免費子網域、動態 DNS、臨時通道服務：任何人都能馬上申請一個新網址（例如 okbin.eu.cc），
 * 詐騙集團常拿來架導流頁、換網域繞過封鎖。一般成員幾乎不會分享這類網址。
 */
const FREE_DOMAINS = [
  "eu.cc", "us.kg", "xx.kg", "dpdns.org", "qzz.io", "ggff.net",
  "ddns.net", "duckdns.org", "hopto.org", "zapto.org", "sytes.net",
  "trycloudflare.com", "ngrok-free.app", "ngrok.app", "ngrok.io", "loca.lt",
];

/** 常見新聞、股市、影音、社群主站：不是短網址、也不會是導流頁。跳轉追蹤和「要求加 LINE」判斷都略過。 */
export const KNOWN_SITES = [
  "cna.com.tw", "udn.com", "ltn.com.tw", "yahoo.com", "ettoday.net",
  "setn.com", "tvbs.com.tw", "chinatimes.com", "storm.mg", "businessweekly.com.tw",
  "cw.com.tw", "bnext.com.tw", "technews.tw", "moneydj.com", "cnyes.com",
  "anue.com", "wantgoo.com", "cmoney.tw", "goodinfo.tw", "twse.com.tw",
  "tpex.org.tw", "tradingview.com", "investing.com", "youtube.com", "youtu.be",
  "google.com", "wikipedia.org", "github.com", "ptt.cc", "dcard.tw",
  "mobile01.com", "facebook.com", "instagram.com", "threads.net", "threads.com",
  "x.com", "twitter.com",
];

/** 連結或 QR 內容的網域（小寫）。不是網址就回傳空字串。 */
export function hostOf(link: string): string {
  const m = link.trim().match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#\s:@]+)/i);
  return m ? m[1].toLowerCase().replace(/\.$/, "") : "";
}

/** host 是 domain 本身或它的子網域 */
export function isUnder(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** 把使用者填的網域整理成可比對的格式：去掉 http://、路徑、開頭的 *. 或 . */
export function normalizeDomain(input: string): string {
  return hostOf(input.trim().replace(/^\*?\./, ""));
}

export interface PolicyOptions {
  /** true = 任何 QR Code 都視為詐騙（社群規定不准貼 QR 時用）。只用在 QR Code。 */
  blockAnyQr?: boolean;
  /** 自訂要封鎖的網域（含子網域），config.json 的 extraBlockDomains */
  extraDomains?: string[];
  /** 守衛自己學到的導流網域：之前追到偽裝頁、加密跳轉頁的網域，之後同網域換路徑也直接處理 */
  learnedDomains?: string[];
}

/** 單一連結或 QR 內容是不是導流 */
function judgeOne(text: string, extraDomains: string[], learnedDomains: string[] = []): string | null {
  const t = text.trim();
  if (isLineNews(t)) return null;
  for (const [re, reason] of BLOCK) if (re.test(t)) return reason;
  const host = hostOf(t);
  if (!host || !host.includes(".")) return null;
  for (const d of extraDomains) if (d && isUnder(host, d)) return "自訂封鎖網域";
  for (const d of learnedDomains) if (d && isUnder(host, d)) return "之前抓過的導流網域";
  for (const d of FREE_DOMAINS) if (isUnder(host, d)) return "免費網域（常用來架導流頁）";
  return null;
}

export interface QrVerdict {
  /** 是否視為詐騙導流 */
  block: boolean;
  /** 命中的原因（給人看的） */
  reason: string;
  /** 觸發的那個 QR 內容 */
  text?: string;
  /** 這個網域自己架了偽裝頁／加密跳轉頁，值得記住（之後同網域直接處理） */
  learnHost?: string;
  /** 只靠文字判斷、連結本身還沒查過（可以背景追一下，學網域） */
  learnable?: boolean;
}

/** @param qrTexts 圖片裡解出的所有 QR 內容 */
export function judgeQr(qrTexts: string[], opts: PolicyOptions = {}): QrVerdict {
  const extra = (opts.extraDomains ?? []).map(normalizeDomain);
  const learned = (opts.learnedDomains ?? []).map(normalizeDomain);
  for (const text of qrTexts) {
    const reason = judgeOne(text, extra, learned);
    if (reason) return { block: true, reason, text };
  }
  if (qrTexts.length === 0) return { block: false, reason: "沒有 QR Code" };
  if (opts.blockAnyQr) return { block: true, reason: "含 QR Code（設定為一律處理）", text: qrTexts[0] };
  return { block: false, reason: "QR Code 不是已知的導流連結", text: qrTexts[0] };
}

/**
 * 文字裡看起來像連結的片段：有 http(s):// 或 line:// 的，或是沒寫開頭的網域（例如 lin.ee/abc、okbin.eu.cc）。
 * email 的 @ 後面不算。抓到的只拿來比對導流清單，一般網域不會被處理。
 */
const LINK = /(?:https?:\/\/|line:\/\/)\S+|(?<![@\w.-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?![\w-])(?:\/\S*)?/gi;

/** 全形字轉半形、去掉零寬字元，「line。me」這類寫法也還原，避免連結被刻意變形繞過。 */
function normalizeForLinks(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[​-‏⁠-⁯﻿]/g, "")
    .replace(/[。｡]/g, ".");
}

/** 從文字訊息裡找出所有連結。 */
export function extractLinks(text: string): string[] {
  return normalizeForLinks(text).match(LINK) ?? [];
}

/**
 * 文字明講要人「加 LINE／加賴／加好友」「鏈結添加」「傳暗號」「私訊」（壓縮後比對，「加 L I N E」「加 賴」也算）。
 * 搭配一條不認識的連結，幾乎就是導流：連結本身常是自架的跳轉頁，網域每次都換，靠清單擋不住。
 */
const ASK_ADD_LINE = /加(入)?(line|好友)|addline|line好友|添加|暗號|暗号|私訊/;

/**
 * 跟股票社群無關的垃圾廣告詞：仿冒精品、博弈、刷單兼職。搭配不認識的連結就處理。
 * 單獨出現（沒有連結）不算，免得聊天提到這些詞被誤傷。
 */
const SPAM_AD: [RegExp, string][] = [
  // 不放「超A」（會撞到「超AI」）、「原單」（下單用語）
  [/複刻|复刻|高仿|精仿|a貨|a货|頂級仿|顶级仿/, "仿冒精品廣告"],
  // 不放「博弈」（「多空博弈」是股市常用語）
  [/娛樂城|娱乐城|百家樂|百家乐|老虎機|老虎机|真人荷官/, "博弈廣告"],
  [/刷單|刷单|打字員|打字员|點讚賺|点赞赚|日結|日结/, "刷單兼職廣告"],
];

/**
 * 不附連結、純文字引導成員去加入「另一個群」：例如「還沒進群的成員請儘快申請加入哦」。
 * 人已經在這個社群裡，「還沒進群」「申請加入」講的一定是別的群，通常是在幫前後貼的 QR Code
 * 或私訊的邀請連結催人。單一詞太常見（「盡快加入討論」「我還沒進群」），所以要兩類同時出現：
 *   - 指向別的群：還沒進群／尚未加入／新群／主群／VIP 群…
 *   - 催促加入：儘快加入／趕快進群／申請加入…
 * 或「儘快申請加入」這種催促 + 申請連在一起的寫法（正常聊天幾乎不會這樣講）。
 * 管理員發的公告不受影響（守衛本來就不處理管理員）。
 */
const NOT_JOINED = /(還沒|还没|尚未|沒有|没有|還未|还未)(進|进|入|加|加入|申請|申请)(新)?(群|社群|群組|群组)|(還沒|还没|尚未)(進|进|加)來/;
const OTHER_GROUP = /新群|主群|分群|二群|備用群|备用群|vip群|會員群|会员群|核心群|內部群|内部群|學員群|学员群/;
const URGE_JOIN =
  /(儘快|盡快|尽快|趕快|赶快|趕緊|赶紧|抓緊|抓紧|速速|立即|立刻|馬上|马上)(申請|申请)?(加入|進群|进群|入群|進來|进来|加群)/;
const APPLY_JOIN = /(申請|申请)(加入|進群|进群|入群)/;
const URGE_APPLY = /(儘快|盡快|尽快|趕快|赶快|趕緊|赶紧|抓緊|抓紧|速速|立即|立刻|馬上|马上)(申請|申请)(加入|進群|进群|入群)/;

/**
 * 假冒公告叫大家「搬群」：例如「請各位成員配合移至新2群，明日統一核準，新訊息通知會在新社群公佈」。
 * 要同時有「移到新群」和對大家喊話的字眼（請、各位、成員、配合…）。
 * 目的地必須是「新群／新2群／2群／新社群」，「資金轉到AI族群」「轉到新族群」不算。
 */
const MOVE_GROUP =
  /(移至|移到|移往|移步|搬到|搬至|搬去|轉到|转到|轉至|转至|轉移到|转移到|轉移至|转移至|遷至|迁至|遷到|迁到|遷移到|迁移到|遷移至|迁移至|換到|换到)(我們|我们|的)?(新(的)?[0-9一二三四五]?|第?[0-9二三四五]|備用|备用)(號|号)?(群|社群|社区|聊天室)/;
const ANNOUNCE = /請|请|各位|大家|成員|成员|群友|配合|統一|统一|通知|公告/;
/** 發問或提醒別人小心的說法，不是在叫人搬群 */
const ASK_OR_WARN = /嗎|吗|為什麼|为什么|是不是|要不要|(是|都是|像|疑似)(詐騙|诈骗|騙|骗|假)|小心|別(理|信|加|去|相信)|别(理|信|加|去|相信)|不要(理|信|加|去|相信|移|搬|轉)/;

/** 純文字引導加入別的群，命中就回傳命中的片段 */
function judgeJoinOtherGroup(compact: string): string | null {
  const urge = compact.match(URGE_APPLY);
  if (urge) return urge[0];
  const target = compact.match(NOT_JOINED) ?? compact.match(OTHER_GROUP);
  const ask = compact.match(URGE_JOIN) ?? compact.match(APPLY_JOIN);
  if (target && ask) return `${target[0]}…${ask[0]}`;
  const move = compact.match(MOVE_GROUP);
  if (move && ANNOUNCE.test(compact) && !ASK_OR_WARN.test(compact)) return move[0];
  return null;
}

/** 不在已知大站、也不是 LINE 新聞的連結 */
function isUnknownSite(link: string): boolean {
  if (isLineNews(link)) return false;
  const host = hostOf(link);
  if (!host || !host.includes(".")) return false;
  return !KNOWN_SITES.some((d) => isUnder(host, d));
}

/**
 * 文字訊息裡有沒有導流連結。只看已知的導流連結，或「要求加 LINE／垃圾廣告詞 + 不認識的連結」；
 * 一般網站（例如新聞）不處理。
 */
export function judgeText(text: string, opts: Pick<PolicyOptions, "extraDomains" | "learnedDomains"> = {}): QrVerdict {
  const links = extractLinks(text);
  if (links.length === 0) {
    const hit = judgeJoinOtherGroup(compactText(normalizeText(normalizeForLinks(text))));
    if (hit) return { block: true, reason: "文字引導加入其他群", text: hit };
    return { block: false, reason: "沒有連結" };
  }
  const verdict = judgeQr(links, { extraDomains: opts.extraDomains, learnedDomains: opts.learnedDomains });
  if (verdict.block) return verdict;
  const unknown = links.find(isUnknownSite);
  if (unknown) {
    const rest = compactText(normalizeText(normalizeForLinks(text).replace(LINK, " ")));
    if (ASK_ADD_LINE.test(rest)) {
      return { block: true, reason: "文字要求加 LINE／私訊並附上不明連結", text: unknown, learnable: true };
    }
    const ad = SPAM_AD.find(([re]) => re.test(rest));
    if (ad) return { block: true, reason: `${ad[1]}並附上不明連結`, text: unknown, learnable: true };
  }
  const hit = judgeJoinOtherGroup(compactText(normalizeText(normalizeForLinks(text).replace(LINK, " "))));
  if (hit) return { block: true, reason: "文字引導加入其他群", text: hit };
  return { block: false, reason: "連結不是已知的導流連結", text: links[0] };
}
