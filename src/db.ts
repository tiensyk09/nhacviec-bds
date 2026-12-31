import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export interface Env {
  DB: D1Database;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  ADMIN_KEY: string;
  KHOA_MA_HOA: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TU_DUYET?: string;
  LIEN_HE?: string;
  CRON_MOI_LUOT?: string;
  /** Chỉ dùng khi chạy thử: thay máy chủ Google bằng máy giả */
  GOOGLE_GIA?: string;
}

export interface MoiGioi {
  id: number; ten: string; email: string | null; google_sub: string | null;
  trang_thai: "hoat_dong" | "cho_duyet" | "khoa"; phien: number;
  ck_dan_xem: number; ck_luu: number; gio_nhac: string;
  g_token: string | null; g_scope: string | null; g_sheet: string | null; g_lich: string | null; g_loi: string | null;
  can_dong_bo: number; da_dong_bo: number; ngay_dong_bo: string | null; tao_luc: string;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS moi_gioi(
    id INTEGER PRIMARY KEY AUTOINCREMENT, ten TEXT NOT NULL, email TEXT, google_sub TEXT UNIQUE, ma_hash TEXT UNIQUE,
    trang_thai TEXT NOT NULL DEFAULT 'hoat_dong', phien INTEGER NOT NULL DEFAULT 1,
    ck_dan_xem INTEGER NOT NULL DEFAULT 2, ck_luu INTEGER NOT NULL DEFAULT 7, gio_nhac TEXT NOT NULL DEFAULT '08:00',
    g_token TEXT, g_scope TEXT, g_sheet TEXT, g_lich TEXT, g_loi TEXT,
    can_dong_bo INTEGER NOT NULL DEFAULT 1, da_dong_bo INTEGER NOT NULL DEFAULT 0, ngay_dong_bo TEXT, tao_luc TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS khach(
    id INTEGER PRIMARY KEY AUTOINCREMENT, mg_id INTEGER NOT NULL, ten TEXT, sdt TEXT, zalo TEXT, fb TEXT,
    yeu_cau TEXT, khu_vuc TEXT, gia_tu REAL, gia_den REAL, ghi_chu TEXT,
    nhom TEXT NOT NULL DEFAULT 'da_luu', trang_thai TEXT NOT NULL DEFAULT 'dang_theo',
    chu_ky INTEGER, lien_he_cuoi TEXT NOT NULL, nhac_tay TEXT, tim TEXT NOT NULL DEFAULT '', tao_luc TEXT NOT NULL, sua_luc TEXT NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS khach_sdt ON khach(mg_id, sdt) WHERE sdt IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS khach_mg ON khach(mg_id, trang_thai)`,
  `CREATE TABLE IF NOT EXISTS bds(
    id INTEGER PRIMARY KEY AUTOINCREMENT, mg_id INTEGER NOT NULL, chu_ten TEXT, chu_sdt TEXT, chu_zalo TEXT, chu_fb TEXT,
    dia_chi TEXT, loai TEXT, gia REAL, dien_tich REAL, mo_ta TEXT,
    trang_thai TEXT NOT NULL DEFAULT 'dang_ban', tim TEXT NOT NULL DEFAULT '', tao_luc TEXT NOT NULL, sua_luc TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS bds_mg ON bds(mg_id, trang_thai)`,
  `CREATE TABLE IF NOT EXISTS hoat_dong(
    id INTEGER PRIMARY KEY AUTOINCREMENT, mg_id INTEGER NOT NULL, khach_id INTEGER NOT NULL, bds_id INTEGER,
    loai TEXT NOT NULL, thien_chi TEXT, gia_tra REAL, noi_dung TEXT, ngay TEXT NOT NULL, tao_luc TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS hd_khach ON hoat_dong(mg_id, khach_id)`,
  `CREATE INDEX IF NOT EXISTS hd_bds ON hoat_dong(mg_id, bds_id)`,
  `CREATE TABLE IF NOT EXISTS lich_hen(
    id INTEGER PRIMARY KEY AUTOINCREMENT, mg_id INTEGER NOT NULL, khach_id INTEGER, bds_id INTEGER,
    luc TEXT NOT NULL, dia_diem TEXT, ghi_chu TEXT, trang_thai TEXT NOT NULL DEFAULT 'cho', tao_luc TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS hen_mg ON lich_hen(mg_id, trang_thai, luc)`,
  `CREATE TABLE IF NOT EXISTS g_su_kien(mg_id INTEGER NOT NULL, ma TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(mg_id, ma))`,
];

let sanSang: Promise<unknown> | null = null;
export function chuanBiDb(env: Env) {
  sanSang ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { sanSang = null; throw e; });
  return sanSang;
}

export class LoiNguoiDung extends Error {}

/** Giờ Việt Nam dạng YYYY-MM-DDTHH:MM */
export const bayGio = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16);
export const homNay = () => bayGio().slice(0, 10);
export function congNgay(ngay: string, n: number) {
  const d = new Date(ngay + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const soNgay = (tu: string, den: string) => Math.round((Date.parse(den) - Date.parse(tu)) / 86400_000);
export const ngayVN = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

export const boDau = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export function chuanSdt(s: string) {
  let d = s.replace(/\D/g, "");
  if (d.startsWith("0084")) d = "0" + d.slice(4);
  else if (d.startsWith("84") && d.length >= 11) d = "0" + d.slice(2);
  else if (d.length === 9 && /^[35789]/.test(d)) d = "0" + d;
  return d;
}

export function tienVN(trieu: number | null | undefined) {
  if (trieu == null) return "";
  const f = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
  return trieu >= 1000 ? `${f(trieu / 1000)} tỷ` : `${f(trieu)} triệu`;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function khoaAes(env: Env) {
  if (!env.KHOA_MA_HOA) throw new Error("Thiếu KHOA_MA_HOA");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.KHOA_MA_HOA));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function maHoa(env: Env, s: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await khoaAes(env), new TextEncoder().encode(s));
  return b64(iv) + "." + b64(new Uint8Array(c));
}
export async function giaiMa(env: Env, s: string) {
  const [iv, c] = s.split(".");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await khoaAes(env), unb64(c)));
}

export const layMoiGioi = (env: Env, id: number) =>
  env.DB.prepare("SELECT * FROM moi_gioi WHERE id=?").bind(id).first<MoiGioi>();
