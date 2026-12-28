/**
 * WebDAV 云端备份与同步客户端
 * - 全部请求优先经由 MV3 Background Service Worker (WEBDAV_FETCH) 代理，彻底规避浏览器 CORS 预检拦截
 * - 兼容 Nginx / Caddy / Alist / Nextcloud / Cloudflare R2 WebDAV / 坚果云等标准 WebDAV 服务
 */

export interface WebDavConfig {
  serverUrl: string;
  remoteDir: string;
  username: string;
  password: string;
  overwriteLatest: boolean;
  lastBackupAt?: number;
  lastBackupFile?: string;
}

export interface WebDavBackupFile {
  name: string;
  url: string;
  size: number;
  lastModified: string;
  lastModifiedMs: number;
}

export interface WebDavUploadResult {
  fileName: string;
  url: string;
  bytes: number;
  uploadedAt: number;
}

const STORAGE_KEY = "fenbi_webdav_config_v1";

export const DEFAULT_WEBDAV_URL = "https://dav.example.com";
export const DEFAULT_WEBDAV_DIR = "/fenbi-mistakes";
export const DEFAULT_WEBDAV_USER = "";

export const DEFAULT_WEBDAV_CONFIG: WebDavConfig = {
  serverUrl: "",
  remoteDir: DEFAULT_WEBDAV_DIR,
  username: DEFAULT_WEBDAV_USER,
  password: "",
  overwriteLatest: false,
};

export function loadWebDavConfig(): WebDavConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WEBDAV_CONFIG };
    const parsed = JSON.parse(raw) as Partial<WebDavConfig>;
    return {
      ...DEFAULT_WEBDAV_CONFIG,
      ...parsed,
      serverUrl: (parsed.serverUrl ?? "").trim(),
      remoteDir: parsed.remoteDir !== undefined ? parsed.remoteDir : DEFAULT_WEBDAV_DIR,
    };
  } catch {
    return { ...DEFAULT_WEBDAV_CONFIG };
  }
}

export function saveWebDavConfig(cfg: WebDavConfig): WebDavConfig {
  const normalized: WebDavConfig = {
    ...cfg,
    serverUrl: normalizeServerUrl(cfg.serverUrl),
    remoteDir: normalizeRemoteDir(cfg.remoteDir),
    username: (cfg.username || "").trim(),
    password: cfg.password || "",
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

export function normalizeServerUrl(raw: string): string {
  let s = (raw || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) {
    const isLocal = /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(s);
    s = `${isLocal ? "http://" : "https://"}${s}`;
  }
  return s.replace(/\/+$/, "");
}

export function normalizeRemoteDir(raw: string): string {
  const cleaned = (raw || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return cleaned ? `/${cleaned}` : "/";
}

function encodeBasicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(binary)}`;
}

function buildAuthHeaders(cfg: WebDavConfig, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (cfg.username || cfg.password) {
    headers.Authorization = encodeBasicAuth(cfg.username || "", cfg.password || "");
  }
  return headers;
}

function buildDirUrl(cfg: WebDavConfig): string {
  const base = normalizeServerUrl(cfg.serverUrl);
  const dir = normalizeRemoteDir(cfg.remoteDir);
  if (dir === "/") return `${base}/`;
  const encodedPath = dir
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${base}/${encodedPath}/`;
}

function buildFileUrl(cfg: WebDavConfig, fileName: string): string {
  return `${buildDirUrl(cfg)}${encodeURIComponent(fileName)}`;
}

interface ProxyResponse {
  ok: boolean;
  status: number;
  statusText: string;
  text: string;
  headers: Record<string, string>;
}

async function webdavFetch(
  url: string,
  method: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<ProxyResponse> {
  // 优先走 MV3 Service Worker 代理，彻底规避浏览器页面级 CORS 拦截
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      const res = await new Promise<
        Partial<ProxyResponse> & { error?: string; unsupported?: boolean }
      >((resolve) => {
        chrome.runtime.sendMessage(
          { type: "WEBDAV_FETCH", url, method, headers, body },
          (resp) => {
            if (chrome.runtime.lastError) {
              resolve({ unsupported: true, error: chrome.runtime.lastError.message });
            } else if (!resp || String(resp.error || "").includes("Unknown message type")) {
              resolve({ unsupported: true });
            } else {
              resolve(resp);
            }
          },
        );
      });
      if (!res.unsupported) {
        if (res.error && !res.status) {
          throw new Error(res.error);
        }
        return {
          ok: Boolean(res.ok),
          status: res.status || 0,
          statusText: res.statusText || "",
          text: res.text || "",
          headers: res.headers || {},
        };
      }
    }
  } catch (err) {
    if (err instanceof Error && !/Failed to fetch/i.test(err.message)) {
      throw err;
    }
  }

  try {
    const resp = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? body : undefined,
      credentials: "omit",
    });
    const text = await resp.text().catch(() => "");
    const respHeaders: Record<string, string> = {};
    resp.headers.forEach((v, k) => {
      respHeaders[k.toLowerCase()] = v;
    });
    return {
      ok: resp.ok,
      status: resp.status,
      statusText: resp.statusText,
      text,
      headers: respHeaders,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `网络请求失败（${msg}）。请确认：\n1) 已在 edge://extensions/ 点击刷新扩展使 WebDAV 代理生效；\n2) 目标服务 ${url} 已启动且协议（https/http）与证书正确。`,
    );
  }
}

function formatHttpError(action: string, res: ProxyResponse): string {
  if (res.status === 401 || res.status === 403) {
    return `${action}失败（HTTP ${res.status} 认证被拒绝），请检查 WebDAV 用户名与密码`;
  }
  if (res.status === 404) {
    return `${action}失败（HTTP 404 路径不存在），请检查服务地址或远程目录`;
  }
  if (res.status === 405) {
    return `${action}失败（HTTP 405 服务不支持该方法），请确认目标地址已开启 WebDAV 读写`;
  }
  return `${action}失败（HTTP ${res.status} ${res.statusText || ""}）${res.text ? `：${res.text.slice(0, 140)}` : ""}`;
}

export async function testWebDavConnection(
  cfg: WebDavConfig,
): Promise<{ ok: boolean; message: string; davHeader?: string }> {
  const normalizedBase = normalizeServerUrl(cfg.serverUrl);
  if (!normalizedBase) {
    return { ok: false, message: "请先填写 WebDAV 服务地址（例如 https://dav.example.com）" };
  }
  const baseUrl = `${normalizedBase}/`;
  const headers = buildAuthHeaders(cfg, { Depth: "0" });

  // 1. 先尝试标准 PROPFIND (Depth: 0)
  let res = await webdavFetch(baseUrl, "PROPFIND", headers);

  // 2. 若根路径拒绝 PROPFIND (405/404)，尝试 OPTIONS 或目标子目录 PROPFIND
  if (res.status === 405 || res.status === 404) {
    const optRes = await webdavFetch(baseUrl, "OPTIONS", buildAuthHeaders(cfg));
    if (optRes.status >= 200 && optRes.status < 300) {
      res = optRes;
    } else {
      const dirRes = await webdavFetch(buildDirUrl(cfg), "PROPFIND", headers);
      if (dirRes.status === 207 || (dirRes.status >= 200 && dirRes.status < 300)) {
        res = dirRes;
      }
    }
  }

  if (res.status === 207 || (res.status >= 200 && res.status < 300)) {
    const dav = res.headers["dav"] || res.headers["allow"] || "";
    return {
      ok: true,
      davHeader: dav,
      message: `连接成功（HTTP ${res.status}${dav ? ` · DAV ${dav.slice(0, 24)}` : ""}）`,
    };
  }

  return {
    ok: false,
    message: formatHttpError("连接测试", res),
  };
}

export async function ensureRemoteDir(cfg: WebDavConfig): Promise<void> {
  const dir = normalizeRemoteDir(cfg.remoteDir);
  if (dir === "/") return;

  const base = normalizeServerUrl(cfg.serverUrl);
  const segments = dir.split("/").filter(Boolean);
  let current = base;

  for (const seg of segments) {
    current = `${current}/${encodeURIComponent(seg)}`;
    const res = await webdavFetch(`${current}/`, "MKCOL", buildAuthHeaders(cfg));
    // 201 Created, 405 Already Exists, 200/204/301/302/409 OK
    if (res.status === 401 || res.status === 403) {
      throw new Error(formatHttpError("创建远程目录", res));
    }
    if (res.status >= 500) {
      throw new Error(formatHttpError("创建远程目录", res));
    }
  }
}

function formatBackupFileName(overwriteLatest: boolean): string {
  if (overwriteLatest) {
    return "fenbi-mistakes-latest.json";
  }
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `fenbi-mistakes-${stamp}.json`;
}

export async function uploadBackupToWebDav(
  cfg: WebDavConfig,
  payload: unknown,
): Promise<WebDavUploadResult> {
  if (!normalizeServerUrl(cfg.serverUrl)) {
    throw new Error("请先填写 WebDAV 服务地址（例如 https://dav.example.com）");
  }
  await ensureRemoteDir(cfg);

  const fileName = formatBackupFileName(cfg.overwriteLatest);
  const url = buildFileUrl(cfg, fileName);
  const body = JSON.stringify(payload, null, 2);
  const bytes = new TextEncoder().encode(body).length;

  const res = await webdavFetch(
    url,
    "PUT",
    buildAuthHeaders(cfg, {
      "Content-Type": "application/json; charset=utf-8",
    }),
    body,
  );

  if (!(res.status === 200 || res.status === 201 || res.status === 204)) {
    throw new Error(formatHttpError("上传备份", res));
  }

  return {
    fileName,
    url,
    bytes,
    uploadedAt: Date.now(),
  };
}

const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:">
  <d:prop>
    <d:displayname/>
    <d:getcontentlength/>
    <d:getlastmodified/>
    <d:resourcetype/>
  </d:prop>
</d:propfind>`;

function firstChildText(parent: Element, localName: string): string {
  const byNs = parent.getElementsByTagNameNS("*", localName);
  if (byNs.length > 0 && byNs[0].textContent !== null) {
    return byNs[0].textContent.trim();
  }
  const byTag = parent.getElementsByTagName(localName);
  if (byTag.length > 0 && byTag[0].textContent !== null) {
    return byTag[0].textContent.trim();
  }
  return "";
}

function isCollectionResponse(el: Element): boolean {
  const rt = el.getElementsByTagNameNS("*", "resourcetype")[0];
  if (!rt) return false;
  return rt.getElementsByTagNameNS("*", "collection").length > 0;
}

export async function listWebDavBackups(cfg: WebDavConfig): Promise<WebDavBackupFile[]> {
  if (!normalizeServerUrl(cfg.serverUrl)) {
    throw new Error("请先填写 WebDAV 服务地址（例如 https://dav.example.com）");
  }
  const dirUrl = buildDirUrl(cfg);
  const res = await webdavFetch(
    dirUrl,
    "PROPFIND",
    buildAuthHeaders(cfg, {
      Depth: "1",
      "Content-Type": "application/xml; charset=utf-8",
    }),
    PROPFIND_BODY,
  );

  if (res.status === 404) {
    return [];
  }
  if (res.status !== 207 && !(res.status >= 200 && res.status < 300)) {
    throw new Error(formatHttpError("读取云端列表", res));
  }

  const doc = new DOMParser().parseFromString(res.text, "application/xml");
  const responseEls = Array.from(doc.getElementsByTagNameNS("*", "response"));
  const origin = new URL(normalizeServerUrl(cfg.serverUrl)).origin;
  const dirPathClean = new URL(dirUrl).pathname.replace(/\/+$/, "");

  const files: WebDavBackupFile[] = [];

  for (const el of responseEls) {
    if (isCollectionResponse(el)) continue;

    const rawHref = firstChildText(el, "href");
    if (!rawHref) continue;

    let fullUrl: string;
    try {
      fullUrl = /^https?:\/\//i.test(rawHref) ? rawHref : new URL(rawHref, origin).toString();
    } catch {
      continue;
    }

    const parsedPath = new URL(fullUrl).pathname.replace(/\/+$/, "");
    if (parsedPath === dirPathClean) continue;

    const rawSeg = parsedPath.split("/").pop() || "";
    let decodedName = rawSeg;
    try {
      decodedName = decodeURIComponent(rawSeg);
    } catch {
      // keep rawSeg
    }
    const displayName = firstChildText(el, "displayname") || decodedName;
    const finalName = displayName.endsWith(".json") ? displayName : decodedName;
    if (!finalName.toLowerCase().endsWith(".json")) continue;

    const size = Number(firstChildText(el, "getcontentlength")) || 0;
    const lastModified = firstChildText(el, "getlastmodified") || "";
    const parsedTime = lastModified ? Date.parse(lastModified) : 0;

    files.push({
      name: finalName,
      url: fullUrl,
      size,
      lastModified,
      lastModifiedMs: Number.isNaN(parsedTime) ? 0 : parsedTime,
    });
  }

  return files.sort(
    (a, b) => b.lastModifiedMs - a.lastModifiedMs || b.name.localeCompare(a.name),
  );
}

export async function downloadBackupFromWebDav(
  cfg: WebDavConfig,
  fileUrl: string,
): Promise<unknown> {
  const res = await webdavFetch(fileUrl, "GET", buildAuthHeaders(cfg));
  if (!(res.status >= 200 && res.status < 300)) {
    throw new Error(formatHttpError("下载云端备份", res));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(res.text);
  } catch {
    throw new Error("云端文件内容不是有效的 JSON 备份格式");
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(parsed) && !Array.isArray(obj?.mistakes) && !Array.isArray(obj?.records)) {
    throw new Error("JSON 缺少错题备份数据结构（mistakes / records）");
  }
  return parsed;
}

export async function deleteWebDavBackup(cfg: WebDavConfig, fileUrl: string): Promise<void> {
  const res = await webdavFetch(fileUrl, "DELETE", buildAuthHeaders(cfg));
  if (!(res.status === 200 || res.status === 204 || res.status === 404)) {
    throw new Error(formatHttpError("删除云端备份", res));
  }
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatBackupDate(ms: number, fallbackStr = ""): string {
  if (ms > 0) {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return fallbackStr || "—";
}
