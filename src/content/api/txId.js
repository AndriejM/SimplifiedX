// Генерация заголовка x-client-transaction-id для GraphQL-записей X.
//
// Перенос пакета Lqm1/x-client-transaction-id (MIT, v0.3.3) в браузерную
// среду (content script). Алгоритм идентичен пакету:
//   1. Документ-оболочка responsive-web с https://x.com/i/jf/ (credentials
//      omit — без cookie сессии, как в пакете).
//   2. vk_bytes = base64-decode <meta name="twitter-site-verification">.
//   3. Индексы байтов — ДИНАМИЧЕСКИ из ondemand.s-чанка (URL резолвится
//      regex'ом по webpack-runtime; индексы ротируются с билдом X, хардкодить
//      нельзя).
//   4. frameRows — из SVG loading-x-anim (путь keyBytes[5] % 4).
//   5. animKey — Chromium gfx::CubicBezier (порт ниже), %.6g-печать матрицы,
//      floatToHex.
//   6. tx = base64([randomByte, ...bytes XOR randomByte]), где bytes =
//      vk_bytes + 4 LE-байта ts + sha256(`${METHOD}!${path}!${ts}obfiowerehiring
//      ${animKey}`)[:16] + 3; ts = секунды от 1682924400.
//
// Зачем: анти-автоматизация X отклоняет/удаляет записи без валидного tx
// (CreateTweet без tx → 344 на same-origin либо 200 + тихий дроп медиа на
// api.x.com; твит превращается в tombstone).
//
// Модель сессии (как в пакете ClientTransaction): документ тянется ОДИН раз,
// keyBytes + animationKey кэшируются, каждая мутация получает новый tx из
// кэша (новый ts + randomByte + hash). Кэш сбрасывается при 344
// (invalidateTxSession, см. client.js) — vk может отвалиться, тогда тянем
// свежий документ.

// ---------- base64 ----------
const encodeBase64 = (data) => {
  const bytes =
    typeof data === "string"
      ? new TextEncoder().encode(data)
      : new Uint8Array(data);
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
};
const decodeBase64 = (b64) =>
  Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// ---------- math ----------
const interpolateNum = (fromVal, toVal, f) => {
  if (typeof fromVal === "number" && typeof toVal === "number") {
    return fromVal * (1 - f) + toVal * f;
  }
  if (typeof fromVal === "boolean" && typeof toVal === "boolean") {
    return Number(f < 0.5 ? fromVal : toVal);
  }
  return 0;
};
const interpolate = (fromList, toList, f) =>
  fromList.map((from, i) => interpolateNum(from, toList[i], f));
const convertRotationToMatrix = (rotation) => {
  const rad = (rotation * Math.PI) / 180;
  return [Math.cos(rad), -Math.sin(rad), Math.sin(rad), Math.cos(rad)];
};
const floatToHex = (x) => {
  const integer = Math.floor(x);
  let fraction = x - integer;
  let result = integer > 0 ? integer.toString(16).toUpperCase() : "";
  if (fraction === 0) return result;
  result += ".";
  while (fraction > 0) {
    fraction *= 16;
    const digit = Math.floor(fraction);
    fraction -= digit;
    result += digit.toString(16).toUpperCase();
  }
  return result;
};
const isOdd = (num) => (num % 2 ? -1.0 : 0.0);

// Печать значения матрицы как в Chromium: 6 значащих цифр, научная нотация
// вне [-4, 6). Критично: любая ошибка здесь меняет animKey → tx невалиден.
const formatMatrixValue = (value) => {
  if (value === 0) return "0";
  const sign = value < 0 ? "-" : "";
  const [mantissa, exponentText] = Math.abs(value).toExponential(5).split("e");
  const exponent = parseInt(exponentText, 10);
  const digits = mantissa.replace(".", "").replace(/0+$/, "") || "0";
  if (exponent < -4 || exponent >= 6) {
    const head = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    const expSign = exponent < 0 ? "-" : "+";
    const expDigits = String(Math.abs(exponent)).padStart(2, "0");
    return `${sign}${head}e${expSign}${expDigits}`;
  }
  if (exponent >= 0) {
    const intPart = digits.slice(0, exponent + 1).padEnd(exponent + 1, "0");
    const fracPart = digits.slice(exponent + 1);
    return fracPart ? `${sign}${intPart}.${fracPart}` : `${sign}${intPart}`;
  }
  return `${sign}0.${"0".repeat(-exponent - 1)}${digits}`;
};
const matrixNumbers = (value) =>
  (formatMatrixValue(value).match(/[\d.-]+/g) ?? []).map(Number);

// ---------- Cubic (порт Chromium gfx::CubicBezier) ----------
// 11 сплайн-сэмплов + 4 итерации Ньютона + бисекция, EPSILON 1e-7.
// Наивная бисекция без сэмплов даёт иную 10-ю цифру → другой animKey.
class Cubic {
  constructor(curves) {
    const [x1, y1, x2, y2] = curves;
    this.EPSILON = 1e-7;
    this.NEWTON_ITERATIONS = 4;
    this.SPLINE_SAMPLES = 11;
    this.SPLINE_STEP = 1.0 / (this.SPLINE_SAMPLES - 1);
    this.cx = 3.0 * x1;
    this.bx = 3.0 * (x2 - x1) - this.cx;
    this.ax = 1.0 - this.cx - this.bx;
    this.cy = 3.0 * y1;
    this.by = 3.0 * (y2 - y1) - this.cy;
    this.ay = 1.0 - this.cy - this.by;
    if (x1 > 0) this.startGradient = y1 / x1;
    else if (y1 === 0 && x2 > 0) this.startGradient = y2 / x2;
    else if (y1 === 0 && y2 === 0) this.startGradient = 1;
    else this.startGradient = 0;
    if (x2 < 1) this.endGradient = (y2 - 1) / (x2 - 1);
    else if (y2 === 1 && x1 < 1) this.endGradient = (y1 - 1) / (x1 - 1);
    else if (y2 === 1 && y1 === 1) this.endGradient = 1;
    else this.endGradient = 0;
    this.splineSamples = Array.from({ length: this.SPLINE_SAMPLES }, (_, i) =>
      this.sampleX(i * this.SPLINE_STEP),
    );
  }
  getValue(time) {
    if (time < 0) return this.startGradient * time;
    if (time > 1) return 1.0 + this.endGradient * (time - 1.0);
    return this.sampleY(this.solveCurveX(time));
  }
  sampleX(t) {
    return ((this.ax * t + this.bx) * t + this.cx) * t;
  }
  sampleY(t) {
    return ((this.ay * t + this.by) * t + this.cy) * t;
  }
  sampleDerivativeX(t) {
    return (3.0 * this.ax * t + 2.0 * this.bx) * t + this.cx;
  }
  solveCurveX(x) {
    let t0 = 0.0,
      t1 = 1.0,
      t2 = x;
    for (let i = 1; i < this.SPLINE_SAMPLES; i++) {
      if (x <= this.splineSamples[i]) {
        t1 = this.SPLINE_STEP * i;
        t0 = t1 - this.SPLINE_STEP;
        t2 =
          t0 +
          ((t1 - t0) * (x - this.splineSamples[i - 1])) /
            (this.splineSamples[i] - this.splineSamples[i - 1]);
        break;
      }
    }
    let x2 = 0;
    for (let i = 0; i < this.NEWTON_ITERATIONS; i++) {
      x2 = this.sampleX(t2) - x;
      if (Math.abs(x2) < this.EPSILON) return t2;
      const d2 = this.sampleDerivativeX(t2);
      if (Math.abs(d2) < this.EPSILON) break;
      t2 -= x2 / d2;
    }
    if (Math.abs(x2) < this.EPSILON) return t2;
    while (t0 < t1) {
      x2 = this.sampleX(t2);
      if (Math.abs(x2 - x) < this.EPSILON) return t2;
      if (x > x2) t0 = t2;
      else t1 = t2;
      t2 = (t1 + t0) * 0.5;
    }
    return t2;
  }
}

// ---------- animation ----------
const TOTAL_TIME = 4096;
const solve = (value, minVal, maxVal, rounding) => {
  const result = (value * (maxVal - minVal)) / 255 + minVal;
  return rounding ? Math.floor(result) : Math.round(result * 100) / 100;
};
const animate = (frameRow, targetTime) => {
  const fromColor = frameRow.slice(0, 3);
  const toColor = frameRow.slice(3, 6);
  const toRotation = solve(frameRow[6], 60, 360, true);
  const curves = frameRow.slice(7).map((value, index) =>
    solve(value, isOdd(index), 1, false),
  );
  const progress = new Cubic(curves).getValue(targetTime);
  const color = interpolate(fromColor, toColor, progress).map((channel) =>
    Math.round(Math.max(0, Math.min(255, channel))).toString(16),
  );
  const rotation = interpolateNum(0, toRotation, progress);
  const matrix = convertRotationToMatrix(rotation)
    .flatMap((value) => matrixNumbers(value))
    .map((number) => {
      const hex = floatToHex(Math.abs(Number(number.toFixed(2)))).toLowerCase();
      return hex.startsWith(".") ? `0${hex}` : hex || "0";
    });
  return [...color, ...matrix, "0", "0"].join("").replace(/[.-]/g, "");
};
const getAnimationKey = (keyBytes, indices, frameRows) => {
  const rowIndex = keyBytes[indices.rowIndex] % 16;
  const frameRow = frameRows[rowIndex];
  if (!frameRow) throw new Error("txId: frameRow missing, rowIndex=" + rowIndex);
  const frameTime = indices.keyBytesIndices.reduce(
    (time, index) => time * (keyBytes[index] % 16),
    1,
  );
  // Округление frameTime — ОДИН раз после цикла (как в пакете).
  return animate(frameRow, (Math.round(frameTime / 10) * 10) / TOTAL_TIME);
};

// ---------- home-page ----------
const APP_SHELL_URL = "https://x.com/i/jf/";
const ON_DEMAND_FILE_HASH_REGEX =
  /(\d+):\s*["']ondemand\.s["'][\s\S]*?\}\)\[e\]\s*\|\|\s*e\)\s*\+\s*["']\.["']\s*\+\s*\(\{[\s\S]*?\b\1:\s*["']([a-zA-Z0-9_-]+)["']/;
const KEY_BYTE_INDEX_REGEX = /\(\w\[(\d{1,2})\],\s*16\)/g;

const getVerificationKey = (doc) => {
  const key = doc
    .querySelector("[name='twitter-site-verification']")
    ?.getAttribute("content");
  if (!key) throw new Error("txId: no twitter-site-verification meta");
  return key;
};
const getOnDemandFileUrl = (doc) => {
  const runtimeSources = Array.from(doc.querySelectorAll("script"), (s) => s.textContent ?? "").filter(
    (source) => source.includes("ondemand.s"),
  );
  runtimeSources.push(doc.documentElement.outerHTML);
  for (const source of runtimeSources) {
    const hash = ON_DEMAND_FILE_HASH_REGEX.exec(source)?.[2];
    if (hash)
      return `https://abs.twimg.com/responsive-web/client-web/ondemand.s.${hash}a.js`;
  }
  throw new Error("txId: ondemand.s URL not found");
};
const fetchKeyByteIndices = async (doc) => {
  const url = getOnDemandFileUrl(doc);
  const response = await fetch(url);
  if (!response.ok) throw new Error("txId: ondemand.s fetch failed: " + response.status);
  const source = await response.text();
  const indices = Array.from(source.matchAll(KEY_BYTE_INDEX_REGEX), (m) => Number(m[1]));
  if (indices.length === 0) throw new Error("txId: no key byte indices");
  const [rowIndex, ...keyBytesIndices] = indices;
  return { rowIndex, keyBytesIndices };
};
const getAnimationFrameRows = (doc, keyBytes) => {
  const frames = doc.querySelectorAll("[id^='loading-x-anim']");
  const path = frames[keyBytes[5] % 4]?.children[0]?.children[1]?.getAttribute("d");
  if (!path) return [];
  return path
    .substring(9)
    .split("C")
    .map((segment) => (segment.match(/\d+/g) ?? []).map(Number));
};

// ---------- transaction ----------
const KEYWORD = "obfiowerehiring";
const ADDITIONAL_RANDOM_NUMBER = 3;
const EPOCH_SECONDS = 1682924400;

const buildTransactionId = (method, path, keyBytes, animationKey) => {
  const time = Math.floor((Date.now() - EPOCH_SECONDS * 1000) / 1000);
  const data = `${method}!${path}!${time}${KEYWORD}${animationKey}`;
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(data))
    .then((digest) => {
      const hash = new Uint8Array(digest);
      const randomByte = Math.floor(Math.random() * 256);
      const bytes = [
        ...keyBytes,
        ...[0, 8, 16, 24].map((shift) => (time >> shift) & 0xff),
        ...hash.slice(0, 16),
        ADDITIONAL_RANDOM_NUMBER,
      ];
      const out = Uint8Array.from([randomByte, ...bytes.map((b) => b ^ randomByte)]);
      return encodeBase64(out).replace(/=/g, "");
    });
};

// ---------- сессия ----------
// Как в пакете: документ + индексы + frameRows тянутся один раз, keyBytes и
// animationKey кэшируются. TTL — страховка от протухшего vk при долго открытой
// вкладке; при 344 клиент вызывает invalidateTxSession() и тянет свежий.
const SESSION_TTL_MS = 5 * 60 * 1000;
let session = null; // { keyBytes, animationKey, fetchedAt }

async function refreshSession() {
  const r = await fetch(APP_SHELL_URL, { credentials: "omit" });
  if (!r.ok) throw new Error("txId: app shell fetch failed: " + r.status);
  const html = await r.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const keyBytes = Array.from(decodeBase64(getVerificationKey(doc)));
  const indices = await fetchKeyByteIndices(doc);
  const frameRows = getAnimationFrameRows(doc, keyBytes);
  const animationKey = getAnimationKey(keyBytes, indices, frameRows);
  session = { keyBytes, animationKey, fetchedAt: Date.now() };
  return session;
}

/**
 * Возвращает свежий x-client-transaction-id для мутации.
 * @param {"GET"|"POST"} method HTTP-метод запроса
 * @param {string} path канонический путь, напр. `/graphql/<queryId>/CreateTweet`
 */
export async function getTransactionId(method, path) {
  if (!session || Date.now() - session.fetchedAt > SESSION_TTL_MS) {
    await refreshSession();
  }
  return buildTransactionId(method, path, session.keyBytes, session.animationKey);
}

/** Сбросить кэш сессии (при 344 — vk/animKey могли отвалиться). */
export function invalidateTxSession() {
  session = null;
}