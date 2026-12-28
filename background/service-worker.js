// Background Service Worker (MV3)：管理 IndexedDB 错题与套题仓库、徽章计数、错题页打开
importScripts("../shared/render-utils.js", "../shared/db.js");

async function updateBadge() {
  try {
    const stats = await MistakeDB.getStats();
    const text = stats.total > 0 ? (stats.total > 999 ? "999+" : String(stats.total)) : "";
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({
      color: stats.dueCount > 0 ? "#ef4444" : "#2563eb"
    });
  } catch (_) {}
}

async function openOrFocusMistakeBook(hashParams = "") {
  const baseUrl = chrome.runtime.getURL("mistakes/mistakes.html");
  const targetUrl = hashParams ? `${baseUrl}${hashParams}` : baseUrl;
  const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (tabs.length > 0) {
    const tab = tabs[0];
    const updateProps = hashParams ? { active: true, url: targetUrl } : { active: true };
    await chrome.tabs.update(tab.id, updateProps);
    if (tab.windowId !== undefined) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    return tab;
  }
  return chrome.tabs.create({ url: targetUrl });
}

chrome.runtime.onInstalled.addListener(() => updateBadge());
chrome.runtime.onStartup.addListener(() => updateBadge());

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      switch (msg?.type) {
        case "GET_IDS": {
          const ids = await MistakeDB.getAllMistakeIds();
          sendResponse({ ok: true, ids });
          break;
        }
        case "GET_STATS": {
          const stats = await MistakeDB.getStats();
          sendResponse({ ok: true, stats });
          break;
        }
        case "GET_ALL": {
          const items = await MistakeDB.getAllMistakes();
          sendResponse({ ok: true, items });
          break;
        }
        case "UPSERT_MISTAKES": {
          const res = await MistakeDB.upsertMistakes(msg.records || []);
          // 如果附带整套试卷成绩汇总，顺便自动写入套题成绩库
          if (msg.examSummary && msg.examSummary.title) {
            await MistakeDB.upsertExam(msg.examSummary);
          }
          await updateBadge();
          sendResponse({ ok: true, ...res });
          break;
        }
        case "UPSERT_EXAM": {
          const exam = await MistakeDB.upsertExam(msg.exam);
          sendResponse({ ok: true, exam });
          break;
        }
        case "DELETE_MISTAKES": {
          const count = await MistakeDB.deleteMistakes(msg.ids || []);
          await updateBadge();
          sendResponse({ ok: true, deleted: count });
          break;
        }
        case "PATCH_MISTAKE": {
          const item = await MistakeDB.patchMistake(msg.id, msg.patch || {});
          await updateBadge();
          sendResponse({ ok: true, item });
          break;
        }
        case "OPEN_MISTAKE_BOOK": {
          await openOrFocusMistakeBook(msg.hash || "");
          sendResponse({ ok: true });
          break;
        }
        case "AI_FETCH": {
          const resp = await fetch(msg.url, {
            method: "POST",
            headers: msg.headers || { "Content-Type": "application/json" },
            body: JSON.stringify(msg.body || {})
          });
          const text = await resp.text().catch(() => "");
          sendResponse({
            ok: resp.ok,
            status: resp.status,
            statusText: resp.statusText,
            text
          });
          break;
        }
        case "WEBDAV_FETCH": {
          const init = {
            method: msg.method || "GET",
            headers: msg.headers || {},
            credentials: "omit"
          };
          if (msg.body !== undefined && msg.body !== null) {
            init.body = msg.body;
          }
          const resp = await fetch(msg.url, init);
          const text = await resp.text().catch(() => "");
          const respHeaders = {};
          resp.headers.forEach((v, k) => {
            respHeaders[k.toLowerCase()] = v;
          });
          sendResponse({
            ok: resp.ok,
            status: resp.status,
            statusText: resp.statusText,
            text,
            headers: respHeaders
          });
          break;
        }
        case "REFRESH_BADGE": {
          await updateBadge();
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: `Unknown message type: ${msg?.type}` });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});
