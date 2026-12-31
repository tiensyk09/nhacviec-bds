import { type Env, type MoiGioi, congNgay, giaiMa, homNay, ngayVN, sha256, tienVN } from "./db";
import { henDangCho, khachCanNhac } from "./crm";

export const Q_SHEET = "https://www.googleapis.com/auth/drive.file";
export const Q_LICH = "https://www.googleapis.com/auth/calendar.app.created";
export const SCOPES = ["openid", "email", Q_SHEET, Q_LICH].join(" ");

const url = (env: Env, that: string) => (env.GOOGLE_GIA ? env.GOOGLE_GIA + "/" + new URL(that).host + new URL(that).pathname + new URL(that).search : that);
export const coGoogle = (env: Env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.KHOA_MA_HOA);

export class LoiGoogle extends Error { constructor(public status: number, m: string) { super(m); } }

export async function doiToken(env: Env, body: Record<string, string>) {
  const r = await fetch(url(env, "https://oauth2.googleapis.com/token"), {
    method: "POST", body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new LoiGoogle(r.status, j.error ?? "token_error");
  return j as { access_token: string; refresh_token?: string; id_token?: string; scope?: string };
}

export async function thuHoi(env: Env, mg: MoiGioi) {
  if (!mg.g_token) return;
  const token = await giaiMa(env, mg.g_token);
  await fetch(url(env, "https://oauth2.googleapis.com/revoke"), { method: "POST", body: new URLSearchParams({ token }) });
}

async function goi(env: Env, at: string, method: string, u: string, body?: unknown) {
  const r = await fetch(url(env, u), {
    method, headers: { authorization: `Bearer ${at}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) {
    let m = t.slice(0, 200);
    try { m = JSON.parse(t).error.message; } catch { /* giữ nguyên */ }
    throw new LoiGoogle(r.status, m);
  }
  return t ? JSON.parse(t) : {};
}

// ---------- Google Sheet ----------
type O = string | number | null | undefined;
const TAB = [
  { ten: "Khách", cot: ["ID", "Tên", "SĐT", "Zalo", "Facebook", "Yêu cầu", "Khu vực", "Giá từ (triệu)", "Giá đến (triệu)", "Nhóm", "Trạng thái", "Liên hệ cuối", "Ghi chú"] },
  { ten: "Chủ nhà - BĐS", cot: ["ID", "Địa chỉ", "Loại", "Giá (triệu)", "Diện tích (m²)", "Tên chủ", "SĐT chủ", "Zalo", "Facebook", "Trạng thái", "Mô tả"] },
  { ten: "Lịch hẹn", cot: ["ID", "Thời gian", "Khách", "SĐT khách", "Địa điểm", "Chủ nhà", "SĐT chủ", "Trạng thái", "Ghi chú"] },
  { ten: "Lịch sử", cot: ["Ngày", "Khách", "SĐT", "Việc", "BĐS", "Thiện chí", "Trả giá", "Nội dung"] },
];
const NHAN: Record<string, string> = {
  dan_xem: "Dẫn xem", da_luu: "Đã lưu", dang_theo: "Đang theo", da_chot: "Đã chốt", ngung: "Ngừng", dang_ban: "Đang bán", da_ban: "Đã bán",
  cho: "Chờ", xong: "Xong", huy: "Huỷ", nhan_tin: "Nhắn tin", goi_dien: "Gọi điện", tra_gia: "Trả giá", ghi_chu: "Ghi chú", cao: "Cao", vua: "Vừa", thap: "Thấp",
};
const nhan = (s: string) => NHAN[s] ?? s;
const o = (v: O) => (v == null || v === "" ? {} : { userEnteredValue: typeof v === "number" ? { numberValue: v } : { stringValue: v } });

async function taoSheet(env: Env, at: string) {
  const r = await goi(env, at, "POST", "https://sheets.googleapis.com/v4/spreadsheets?fields=spreadsheetId", {
    properties: { title: "Nhắc việc BĐS - khách và chủ nhà (chỉ xem, sửa qua AI)", locale: "vi_VN", timeZone: "Asia/Ho_Chi_Minh" },
    sheets: TAB.map((t, i) => ({
      properties: { sheetId: i + 1, title: t.ten, gridProperties: { rowCount: 1000, columnCount: t.cot.length, frozenRowCount: 1 } },
      protectedRanges: [{ range: { sheetId: i + 1 }, warningOnly: true, description: "Bản sao tự động. Sửa ở đây sẽ bị ghi đè, hãy sửa qua AI." }],
      data: [{ rowData: [{ values: t.cot.map((c) => ({ ...o(c), userEnteredFormat: { textFormat: { bold: true } } })) }] }],
    })),
  });
  return r.spreadsheetId as string;
}

async function ghiSheet(env: Env, at: string, mg: MoiGioi, id: string) {
  const q = (s: string) => env.DB.prepare(s).bind(mg.id);
  const [k, b, h, a] = await env.DB.batch<Record<string, any>>([
    q("SELECT * FROM khach WHERE mg_id=? ORDER BY sua_luc DESC, id DESC"),
    q("SELECT * FROM bds WHERE mg_id=? ORDER BY sua_luc DESC, id DESC"),
    q("SELECT h.*, k.ten, k.sdt, b.dia_chi, b.chu_ten, b.chu_sdt FROM lich_hen h LEFT JOIN khach k ON k.id=h.khach_id LEFT JOIN bds b ON b.id=h.bds_id WHERE h.mg_id=? ORDER BY h.luc DESC LIMIT 1000"),
    q("SELECT a.*, k.ten, k.sdt, b.dia_chi FROM hoat_dong a LEFT JOIN khach k ON k.id=a.khach_id LEFT JOIN bds b ON b.id=a.bds_id WHERE a.mg_id=? ORDER BY a.ngay DESC, a.id DESC LIMIT 2000"),
  ]);
  const dong: O[][][] = [
    k.results.map((r) => [r.id, r.ten, r.sdt, r.zalo, r.fb, r.yeu_cau, r.khu_vuc, r.gia_tu, r.gia_den, nhan(r.nhom), nhan(r.trang_thai), ngayVN(r.lien_he_cuoi), r.ghi_chu]),
    b.results.map((r) => [r.id, r.dia_chi, r.loai, r.gia, r.dien_tich, r.chu_ten, r.chu_sdt, r.chu_zalo, r.chu_fb, nhan(r.trang_thai), r.mo_ta]),
    h.results.map((r) => [r.id, `${ngayVN(r.luc)} ${r.luc.slice(11)}`, r.ten, r.sdt, r.dia_diem || r.dia_chi, r.chu_ten, r.chu_sdt, nhan(r.trang_thai), r.ghi_chu]),
    a.results.map((r) => [ngayVN(r.ngay), r.ten, r.sdt, nhan(r.loai), r.dia_chi, r.thien_chi && nhan(r.thien_chi), tienVN(r.gia_tra), r.noi_dung]),
  ];
  // Một lệnh duy nhất nên Sheet không bao giờ bị trống giữa chừng
  await goi(env, at, "POST", `https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, {
    requests: dong.flatMap((ds, i) => {
      const sheetId = i + 1;
      return [
        { updateSheetProperties: { properties: { sheetId, gridProperties: { rowCount: Math.max(1000, ds.length + 100) } }, fields: "gridProperties.rowCount" } },
        { updateCells: { range: { sheetId, startRowIndex: 1 }, fields: "userEnteredValue" } },
        ...(ds.length ? [{ updateCells: { start: { sheetId, rowIndex: 1, columnIndex: 0 }, fields: "userEnteredValue", rows: ds.map((d) => ({ values: d.map(o) })) } }] : []),
      ];
    }),
  });
}

// ---------- Google Calendar ----------
const CAL = "https://www.googleapis.com/calendar/v3/calendars";
const TZ = "Asia/Ho_Chi_Minh";

function suKien(tieuDe: string, moTa: string, luc: string, phut: number, nhac: number[], diaDiem?: string) {
  const ket = new Date(Date.parse(luc + ":00Z") + phut * 60_000).toISOString().slice(0, 16);
  return {
    summary: tieuDe, description: moTa.slice(0, 7000), ...(diaDiem ? { location: diaDiem } : {}), status: "confirmed",
    start: { dateTime: luc + ":00", timeZone: TZ }, end: { dateTime: ket + ":00", timeZone: TZ },
    reminders: { useDefault: false, overrides: nhac.map((minutes) => ({ method: "popup", minutes })) },
  };
}

async function ghiLich(env: Env, at: string, mg: MoiGioi, lich: string) {
  const nay = homNay();
  const muon = new Map<string, ReturnType<typeof suKien>>();

  const ks = await khachCanNhac(env, mg, congNgay(nay, 3));
  for (let i = 0; i <= 3; i++) {
    const n = congNgay(nay, i);
    const ds = ks.filter((k) => (i === 0 ? k.nhac_ngay <= n : k.nhac_ngay === n));
    if (!ds.length) continue;
    const ten = ds.slice(0, 3).map((k) => k.ten || k.sdt || `#${k.id}`).join(", ") + (ds.length > 3 ? "…" : "");
    const moTa = ds.map((k) => [
      `${k.nhom === "dan_xem" ? "[Dẫn xem]" : "[Đã lưu]"} ${k.ten ?? ""} ${k.sdt ?? k.zalo ?? k.fb ?? ""}`.trim(), k.yeu_cau, k.sdt && `https://zalo.me/${k.sdt}`,
    ].filter(Boolean).join("\n")).join("\n\n");
    muon.set("nhac" + n.replace(/-/g, ""), suKien(`Nhắn lại ${ds.length} khách: ${ten}`, moTa, `${n}T${mg.gio_nhac}`, 30, [0]));
  }
  // Giới hạn 15 lịch hẹn gần nhất mỗi lần; các lịch xa hơn được đưa lên ở lần sau
  for (const h of (await henDangCho(env, mg, nay, congNgay(nay, 60))).slice(0, 15)) {
    muon.set("henbds" + h.id, suKien(`Dẫn xem: ${h.ten || h.sdt || h.dia_chi || "khách"}`, [
      h.sdt && `Khách: ${h.ten ?? ""} ${h.sdt}`, h.chu_sdt && `Chủ: ${h.chu_ten ?? ""} ${h.chu_sdt}`, h.ghi_chu,
    ].filter(Boolean).join("\n"), h.luc, 60, [60, 1440], h.dia_diem || h.dia_chi || undefined));
  }

  const { results: cu } = await env.DB.prepare("SELECT ma, hash FROM g_su_kien WHERE mg_id=?").bind(mg.id).all<{ ma: string; hash: string }>();
  const daCo = new Map(cu.map((x) => [x.ma, x.hash]));
  const goc = `${CAL}/${encodeURIComponent(lich)}/events`;
  for (const [ma, sk] of muon) {
    const hash = await sha256(JSON.stringify(sk));
    if (daCo.get(ma) === hash) continue;
    const them = () => goi(env, at, "POST", goc, { id: ma, ...sk });
    const sua = () => goi(env, at, "PUT", `${goc}/${ma}`, sk);
    try { await (daCo.has(ma) ? sua() : them()); }
    catch (e) {
      if (!(e instanceof LoiGoogle)) throw e;
      if (daCo.has(ma) && (e.status === 404 || e.status === 410)) await them();
      else if (!daCo.has(ma) && e.status === 409) await sua();
      else throw e;
    }
    await env.DB.prepare("INSERT INTO g_su_kien VALUES(?,?,?) ON CONFLICT(mg_id,ma) DO UPDATE SET hash=excluded.hash").bind(mg.id, ma, hash).run();
  }
  // Gỡ sự kiện không còn đúng: khách đã nhắn, hẹn đã huỷ. Lịch hẹn đã xong hoặc đã qua thì giữ lại.
  const { results: con } = await env.DB.prepare("SELECT id FROM lich_hen WHERE mg_id=? AND trang_thai IN ('cho','xong')").bind(mg.id).all<{ id: number }>();
  const giuHen = new Set(con.map((h) => "henbds" + h.id));
  const mocNay = "nhac" + nay.replace(/-/g, "");
  const xoaLenh: D1PreparedStatement[] = [];
  for (const { ma } of cu) {
    if (muon.has(ma) || (ma.startsWith("henbds") && giuHen.has(ma))) continue;
    if (ma.startsWith("henbds") || ma >= mocNay) {
      try { await goi(env, at, "DELETE", `${goc}/${ma}`); }
      catch (e) { if (!(e instanceof LoiGoogle) || (e.status !== 404 && e.status !== 410)) throw e; }
    }
    xoaLenh.push(env.DB.prepare("DELETE FROM g_su_kien WHERE mg_id=? AND ma=?").bind(mg.id, ma));
  }
  if (xoaLenh.length) await env.DB.batch(xoaLenh);
}

// ---------- Đồng bộ ----------
/** Chạy lại nếu file/lịch đã bị khách xoá: tạo cái mới rồi ghi lần nữa */
async function voiTaoLai(id: string | null, tao: () => Promise<string>, ghi: (id: string) => Promise<void>) {
  if (id) {
    try { return await ghi(id); }
    catch (e) { if (!(e instanceof LoiGoogle) || (e.status !== 404 && e.status !== 410)) throw e; }
  }
  await ghi(await tao());
}

export async function dongBo(env: Env, mgId: number) {
  const mg = await env.DB.prepare("SELECT * FROM moi_gioi WHERE id=? AND trang_thai='hoat_dong' AND g_token IS NOT NULL").bind(mgId).first<MoiGioi>();
  if (!mg || !coGoogle(env)) return;
  const dat = (c: string, v: unknown) => env.DB.prepare(`UPDATE moi_gioi SET ${c}=? WHERE id=?`).bind(v, mg.id).run();
  const loi: string[] = [];
  let at = "";
  try {
    at = (await doiToken(env, { grant_type: "refresh_token", refresh_token: await giaiMa(env, mg.g_token!) })).access_token;
  } catch (e: any) {
    console.error("token", mg.id, e.message);
    loi.push(e.message === "invalid_grant"
      ? "Quyền Google đã hết hạn hoặc bị gỡ. Hãy ngắt kết nối rồi kết nối lại trong ứng dụng AI và đăng nhập Google. Dữ liệu vẫn được lưu đầy đủ."
      : "Tạm thời chưa đồng bộ được với Google, hệ thống sẽ tự thử lại.");
  }
  if (at) {
    const viec: [string, string, () => Promise<void>][] = [
      [Q_SHEET, "Google Sheet", () => voiTaoLai(mg.g_sheet, async () => {
        const id = await taoSheet(env, at); await dat("g_sheet", id); return id;
      }, (id) => ghiSheet(env, at, mg, id))],
      [Q_LICH, "Google Calendar", () => voiTaoLai(mg.g_lich, async () => {
        const { id } = await goi(env, at, "POST", CAL, { summary: "Nhắc việc BĐS", timeZone: TZ });
        await dat("g_lich", id);
        await env.DB.prepare("DELETE FROM g_su_kien WHERE mg_id=?").bind(mg.id).run();
        return id;
      }, (id) => ghiLich(env, at, mg, id))],
    ];
    for (const [quyen, ten, lam] of viec) {
      if (!(mg.g_scope ?? "").split(" ").includes(quyen)) { loi.push(`Chưa được cấp quyền ${ten}. Hãy kết nối lại và tích chọn quyền này.`); continue; }
      try { await lam(); } catch (e: any) { console.error(ten, mg.id, e.message); loi.push(`Chưa đồng bộ được ${ten}: ${e.message}`); }
    }
  }
  await env.DB.prepare("UPDATE moi_gioi SET g_loi=?, da_dong_bo=max(da_dong_bo,?), ngay_dong_bo=? WHERE id=?")
    .bind(loi.join(" ") || null, mg.can_dong_bo, homNay(), mg.id).run();
}

/** Gọi sau mỗi lần dữ liệu đổi. Nếu có thay đổi mới chen vào lúc đang đồng bộ thì chạy thêm một lượt. */
export async function danhDauVaDongBo(env: Env, mgId: number) {
  const r = await env.DB.prepare("UPDATE moi_gioi SET can_dong_bo=can_dong_bo+1 WHERE id=? RETURNING can_dong_bo, g_token").bind(mgId).first<{ can_dong_bo: number; g_token: string | null }>();
  if (!r?.g_token) return;
  await dongBo(env, mgId);
  const s = await env.DB.prepare("SELECT can_dong_bo, da_dong_bo FROM moi_gioi WHERE id=?").bind(mgId).first<{ can_dong_bo: number; da_dong_bo: number }>();
  if (s && s.can_dong_bo > r.can_dong_bo && s.can_dong_bo > s.da_dong_bo) await dongBo(env, mgId);
}

/** Cron sáng sớm: dồn khách quá hạn sang hôm nay và đưa lên lịch */
export async function cronSang(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id FROM moi_gioi WHERE trang_thai='hoat_dong' AND g_token IS NOT NULL AND (ngay_dong_bo IS NULL OR ngay_dong_bo<?) ORDER BY ngay_dong_bo, id LIMIT ?")
    .bind(homNay(), Number(env.CRON_MOI_LUOT) || 3).all<{ id: number }>();
  for (const { id } of results) {
    try { await dongBo(env, id); } catch (e: any) { console.error("cron", id, e.message); }
  }
}
