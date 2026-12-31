import {
  type Env, type MoiGioi, LoiNguoiDung, bayGio, boDau, chuanSdt, congNgay, homNay, soNgay, tienVN,
} from "./db";

type Row = Record<string, any>;
/** Ngày cần nhắn lại: ngày hẹn tay, nếu không có thì lần liên hệ cuối + chu kỳ */
const NHAC = `COALESCE(k.nhac_tay, date(k.lien_he_cuoi, '+' || COALESCE(k.chu_ky, CASE k.nhom WHEN 'dan_xem' THEN m.ck_dan_xem ELSE m.ck_luu END) || ' days'))`;

const gon = (o: Row) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""));

export function hienKhach(k: Row) {
  return gon({
    id: k.id, ten: k.ten, sdt: k.sdt, zalo: k.zalo, link_zalo: k.sdt ? `https://zalo.me/${k.sdt}` : null, fb: k.fb,
    yeu_cau: k.yeu_cau, khu_vuc: k.khu_vuc,
    ngan_sach: k.gia_tu != null && k.gia_den != null ? `${tienVN(k.gia_tu)} - ${tienVN(k.gia_den)}`
      : k.gia_den != null ? `đến ${tienVN(k.gia_den)}` : k.gia_tu != null ? `từ ${tienVN(k.gia_tu)}` : null,
    ghi_chu: k.ghi_chu, nhom: k.nhom, trang_thai: k.trang_thai, lien_he_cuoi: k.lien_he_cuoi,
    nhac_ngay: k.trang_thai === "dang_theo" ? k.nhac_ngay : null,
  });
}
export function hienBds(b: Row) {
  return gon({
    id: b.id, dia_chi: b.dia_chi, loai: b.loai, gia: tienVN(b.gia), dien_tich_m2: b.dien_tich,
    chu_ten: b.chu_ten, chu_sdt: b.chu_sdt, chu_zalo: b.chu_zalo, link_zalo: b.chu_sdt ? `https://zalo.me/${b.chu_sdt}` : null,
    chu_fb: b.chu_fb, mo_ta: b.mo_ta, trang_thai: b.trang_thai,
  });
}
export function hienHen(h: Row) {
  return gon({
    id: h.id, luc: h.luc, trang_thai: h.trang_thai, khach_id: h.khach_id, khach: h.ten, sdt: h.sdt,
    bds_id: h.bds_id, dia_diem: h.dia_diem || h.dia_chi, chu_nha: h.chu_ten, sdt_chu: h.chu_sdt, ghi_chu: h.ghi_chu,
  });
}

const tenKhach = (k: Row) => k.ten || k.sdt || `Khách #${k.id}`;
/** "" và 0 nghĩa là xoá trống ô đó; undefined nghĩa là giữ nguyên */
function lamSach(d: Row, cot: string[]) {
  const o: Row = {};
  for (const c of cot) {
    if (d[c] === undefined) continue;
    const v = typeof d[c] === "string" ? d[c].trim() : d[c];
    o[c] = v === "" || v === 0 ? null : v;
  }
  return o;
}

async function ghi(env: Env, bang: "khach" | "bds", mgId: number, cu: Row | null, moi: Row, cotTim: string[]) {
  const du = { ...cu, ...moi };
  moi.tim = boDau(cotTim.map((c) => du[c]).filter(Boolean).join(" "));
  moi.sua_luc = bayGio();
  if (cu) {
    const c = Object.keys(moi);
    return env.DB.prepare(`UPDATE ${bang} SET ${c.map((x) => x + "=?").join(",")} WHERE id=? AND mg_id=? RETURNING *`)
      .bind(...c.map((x) => moi[x]), cu.id, mgId).first<Row>();
  }
  moi.mg_id = mgId; moi.tao_luc = moi.sua_luc;
  const c = Object.keys(moi);
  return env.DB.prepare(`INSERT INTO ${bang}(${c.join(",")}) VALUES(${c.map(() => "?").join(",")}) RETURNING *`)
    .bind(...c.map((x) => moi[x])).first<Row>();
}

function thayDoi(cu: Row, moi: Row, cot: string[]) {
  const o: Row = {};
  for (const c of cot) if (moi[c] !== undefined && cu[c] != null && cu[c] !== moi[c]) o[c] = cu[c];
  return Object.keys(o).length ? o : undefined;
}
const canhBaoSdt = (s?: string | null) =>
  s && !/^0\d{9,10}$/.test(s) ? `Số ${s} không giống số điện thoại Việt Nam, nhờ môi giới kiểm tra lại` : undefined;

const COT_KHACH = ["ten", "sdt", "zalo", "fb", "yeu_cau", "khu_vuc", "gia_tu", "gia_den", "ghi_chu", "nhom", "trang_thai", "chu_ky", "lien_he_cuoi", "nhac_tay"];
export async function luuKhach(env: Env, mg: MoiGioi, d: Row) {
  const moi = lamSach(d, COT_KHACH);
  if (moi.sdt) moi.sdt = chuanSdt(moi.sdt) || null;
  for (const c of ["nhom", "trang_thai", "lien_he_cuoi"]) if (moi[c] === null) delete moi[c];
  if (moi.lien_he_cuoi > homNay()) throw new LoiNguoiDung("Ngày liên hệ cuối không thể ở tương lai. Muốn hẹn ngày nhắc thì dùng nhac_tay.");
  let cu: Row | null = null;
  if (d.id) {
    cu = await env.DB.prepare("SELECT * FROM khach WHERE id=? AND mg_id=?").bind(d.id, mg.id).first<Row>();
    if (!cu) throw new LoiNguoiDung(`Không có khách #${d.id}`);
  }
  if (moi.sdt && moi.sdt !== cu?.sdt) {
    const trung = await env.DB.prepare("SELECT * FROM khach WHERE mg_id=? AND sdt=?").bind(mg.id, moi.sdt).first<Row>();
    if (trung && cu) throw new LoiNguoiDung(`Số ${moi.sdt} đã thuộc khách #${trung.id} ${trung.ten ?? ""}`);
    cu = trung;
  }
  if (!cu && !moi.ten && !moi.sdt && !moi.zalo && !moi.fb) throw new LoiNguoiDung("Cần ít nhất tên hoặc một cách liên lạc của khách");
  const cuGiu = cu;
  if (!cu) moi.lien_he_cuoi ??= homNay();
  const r = (await ghi(env, "khach", mg.id, cu, moi, ["ten", "sdt", "zalo", "fb", "yeu_cau", "khu_vuc", "ghi_chu"]))!;
  const nhac = r.nhac_tay ?? congNgay(r.lien_he_cuoi, r.chu_ky ?? (r.nhom === "dan_xem" ? mg.ck_dan_xem : mg.ck_luu));
  return gon({
    ket_qua: cuGiu ? "đã cập nhật khách có sẵn" : "đã thêm khách mới",
    khach: hienKhach({ ...r, nhac_ngay: nhac }),
    gia_tri_cu_bi_thay: cuGiu ? thayDoi(cuGiu, moi, COT_KHACH) : undefined, canh_bao: canhBaoSdt(moi.sdt),
  });
}

const COT_BDS = ["chu_ten", "chu_sdt", "chu_zalo", "chu_fb", "dia_chi", "loai", "gia", "dien_tich", "mo_ta", "trang_thai"];
export async function luuBds(env: Env, mg: MoiGioi, d: Row) {
  const moi = lamSach(d, COT_BDS);
  if (moi.chu_sdt) moi.chu_sdt = chuanSdt(moi.chu_sdt) || null;
  if (moi.trang_thai === null) delete moi.trang_thai;
  let cu: Row | null = null;
  if (d.id) {
    cu = await env.DB.prepare("SELECT * FROM bds WHERE id=? AND mg_id=?").bind(d.id, mg.id).first<Row>();
    if (!cu) throw new LoiNguoiDung(`Không có BĐS #${d.id}`);
  } else if (moi.chu_sdt && moi.dia_chi) {
    // Một chủ có thể có nhiều căn, nên chỉ coi là trùng khi cùng số và cùng địa chỉ
    const { results } = await env.DB.prepare("SELECT * FROM bds WHERE mg_id=? AND chu_sdt=?").bind(mg.id, moi.chu_sdt).all<Row>();
    const chuan = (s: string) => boDau(s ?? "").replace(/[^a-z0-9/]/g, "");
    cu = results.find((b) => chuan(b.dia_chi) === chuan(moi.dia_chi)) ?? null;
  }
  if (!cu && !moi.dia_chi && !moi.chu_sdt && !moi.chu_ten && !moi.chu_zalo && !moi.chu_fb) throw new LoiNguoiDung("Cần ít nhất địa chỉ hoặc thông tin chủ");
  const r = (await ghi(env, "bds", mg.id, cu, moi, ["dia_chi", "loai", "chu_ten", "chu_sdt", "chu_zalo", "chu_fb", "mo_ta"]))!;
  return gon({
    ket_qua: cu ? "đã cập nhật BĐS có sẵn" : "đã thêm BĐS mới", bds: hienBds(r),
    gia_tri_cu_bi_thay: cu ? thayDoi(cu, moi, COT_BDS) : undefined, canh_bao: canhBaoSdt(moi.chu_sdt),
  });
}

async function kiemTraThuoc(env: Env, mg: MoiGioi, bang: "khach" | "bds", ids: number[]) {
  const ds = [...new Set(ids)];
  if (!ds.length) return [];
  const { results } = await env.DB.prepare(`SELECT * FROM ${bang} WHERE mg_id=? AND id IN (${ds.map(() => "?").join(",")})`).bind(mg.id, ...ds).all<Row>();
  const thieu = ds.filter((i) => !results.some((r) => r.id === i));
  if (thieu.length) throw new LoiNguoiDung(`Không có ${bang === "khach" ? "khách" : "BĐS"} #${thieu.join(", #")}`);
  return results;
}

export async function ghiHoatDong(env: Env, mg: MoiGioi, d: Row) {
  const ngay = d.ngay ?? homNay();
  if (ngay > homNay()) throw new LoiNguoiDung("Việc chưa diễn ra thì dùng luu_lich_hen, không ghi vào lịch sử");
  if (d.loai === "tra_gia" && !d.gia_tra) throw new LoiNguoiDung("Trả giá thì cần gia_tra (triệu đồng)");
  const ks = await kiemTraThuoc(env, mg, "khach", d.khach_ids);
  if (d.bds_id) await kiemTraThuoc(env, mg, "bds", [d.bds_id]);
  const luc = bayGio();
  const lenh: D1PreparedStatement[] = ks.map((k) =>
    env.DB.prepare("INSERT INTO hoat_dong(mg_id,khach_id,bds_id,loai,thien_chi,gia_tra,noi_dung,ngay,tao_luc) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(mg.id, k.id, d.bds_id ?? null, d.loai, d.thien_chi ?? null, d.gia_tra ?? null, d.noi_dung ?? null, ngay, luc));
  const dau = ks.map(() => "?").join(",");
  const ids = ks.map((k) => k.id);
  if (d.loai !== "ghi_chu")
    lenh.push(env.DB.prepare(`UPDATE khach SET lien_he_cuoi=max(lien_he_cuoi,?), nhac_tay=NULL, sua_luc=? WHERE mg_id=? AND id IN (${dau})`).bind(ngay, luc, mg.id, ...ids));
  if (d.loai === "dan_xem")
    lenh.push(env.DB.prepare(`UPDATE khach SET nhom='dan_xem' WHERE mg_id=? AND id IN (${dau})`).bind(mg.id, ...ids));
  if (d.nhac_lai_ngay)
    lenh.push(env.DB.prepare(`UPDATE khach SET nhac_tay=? WHERE mg_id=? AND id IN (${dau})`).bind(d.nhac_lai_ngay, mg.id, ...ids));
  if (d.lich_hen_id) {
    const h = await env.DB.prepare("SELECT id FROM lich_hen WHERE id=? AND mg_id=?").bind(d.lich_hen_id, mg.id).first();
    if (!h) throw new LoiNguoiDung(`Không có lịch hẹn #${d.lich_hen_id}`);
    lenh.push(env.DB.prepare("UPDATE lich_hen SET trang_thai='xong' WHERE id=? AND mg_id=?").bind(d.lich_hen_id, mg.id));
  }
  await env.DB.batch(lenh);
  const { results } = await env.DB.prepare(`SELECT k.*, ${NHAC} nhac_ngay FROM khach k JOIN moi_gioi m ON m.id=k.mg_id WHERE k.mg_id=? AND k.id IN (${dau})`).bind(mg.id, ...ids).all<Row>();
  return { ket_qua: `đã ghi ${d.loai} ngày ${ngay}`, khach: results.map((k) => ({ id: k.id, ten: tenKhach(k), nhom: k.nhom, nhac_ngay: k.nhac_ngay })) };
}

const HEN = `SELECT h.*, k.ten, k.sdt, b.dia_chi, b.chu_ten, b.chu_sdt FROM lich_hen h
  LEFT JOIN khach k ON k.id=h.khach_id AND k.mg_id=h.mg_id LEFT JOIN bds b ON b.id=h.bds_id AND b.mg_id=h.mg_id`;

export async function luuLichHen(env: Env, mg: MoiGioi, d: Row) {
  if (d.khach_id) await kiemTraThuoc(env, mg, "khach", [d.khach_id]);
  if (d.bds_id) await kiemTraThuoc(env, mg, "bds", [d.bds_id]);
  const moi = lamSach(d, ["khach_id", "bds_id", "luc", "dia_diem", "ghi_chu", "trang_thai"]);
  let id = d.id;
  if (id) {
    const c = Object.keys(moi);
    if (!c.length) throw new LoiNguoiDung("Chưa có gì để sửa");
    const r = await env.DB.prepare(`UPDATE lich_hen SET ${c.map((x) => x + "=?").join(",")} WHERE id=? AND mg_id=?`).bind(...c.map((x) => moi[x]), id, mg.id).run();
    if (!r.meta.changes) throw new LoiNguoiDung(`Không có lịch hẹn #${id}`);
  } else {
    if (!moi.luc) throw new LoiNguoiDung("Cần ngày giờ hẹn (luc)");
    if (!moi.khach_id && !moi.bds_id) throw new LoiNguoiDung("Cần khach_id hoặc bds_id");
    const r = await env.DB.prepare("INSERT INTO lich_hen(mg_id,khach_id,bds_id,luc,dia_diem,ghi_chu,tao_luc) VALUES(?,?,?,?,?,?,?) RETURNING id")
      .bind(mg.id, moi.khach_id ?? null, moi.bds_id ?? null, moi.luc, moi.dia_diem ?? null, moi.ghi_chu ?? null, bayGio()).first<Row>();
    id = r!.id;
  }
  const h = (await env.DB.prepare(`${HEN} WHERE h.id=? AND h.mg_id=?`).bind(id, mg.id).first<Row>())!;
  return gon({
    ket_qua: d.id ? "đã sửa lịch hẹn" : "đã đặt lịch hẹn", lich_hen: hienHen(h),
    canh_bao: h.trang_thai === "cho" && h.luc < bayGio() ? "Giờ hẹn này đã qua, nhờ môi giới kiểm tra lại" : undefined,
  });
}

export async function khachCanNhac(env: Env, mg: MoiGioi, denNgay: string) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM (SELECT k.*, ${NHAC} nhac_ngay FROM khach k JOIN moi_gioi m ON m.id=k.mg_id WHERE k.mg_id=? AND k.trang_thai='dang_theo')
     WHERE nhac_ngay<=? ORDER BY CASE nhom WHEN 'dan_xem' THEN 0 ELSE 1 END, nhac_ngay LIMIT 1000`).bind(mg.id, denNgay).all<Row>();
  return results;
}
export async function henDangCho(env: Env, mg: MoiGioi, tu: string, den: string) {
  const { results } = await env.DB.prepare(`${HEN} WHERE h.mg_id=? AND h.trang_thai='cho' AND h.luc>=? AND h.luc<? ORDER BY h.luc LIMIT 200`).bind(mg.id, tu, den).all<Row>();
  return results;
}

export async function viecHomNay(env: Env, mg: MoiGioi, soNgayToi: number) {
  const nay = homNay(), gio = bayGio();
  const ks = await khachCanNhac(env, mg, congNgay(nay, soNgayToi));
  const hen = await henDangCho(env, mg, "0", congNgay(nay, Math.max(soNgayToi, 1) + 1));
  const dong = (k: Row) => ({ ...hienKhach(k), ...(k.nhac_ngay < nay ? { tre_ngay: soNgay(k.nhac_ngay, nay) } : {}) });
  // Bản cắt ngắn để câu trả lời của AI không quá dài
  const cat = (a: Row[]) => a.slice(0, 40).map(dong);
  const canNhan = ks.filter((k) => k.nhac_ngay <= nay), sap = ks.filter((k) => k.nhac_ngay > nay);
  const dx = canNhan.filter((k) => k.nhom === "dan_xem"), dl = canNhan.filter((k) => k.nhom !== "dan_xem");
  return gon({
    bay_gio: gio,
    lich_hen_sap_toi: hen.filter((h) => h.luc >= gio).map(hienHen),
    lich_hen_da_qua_chua_ghi_ket_qua: hen.filter((h) => h.luc < gio).map(hienHen),
    khach_dan_xem_can_nhan_lai: { tong: dx.length, danh_sach: cat(dx) },
    khach_da_luu_can_hoi_lai: { tong: dl.length, danh_sach: cat(dl) },
    khach_sap_den_han: soNgayToi ? { tong: sap.length, danh_sach: cat(sap) } : undefined,
    loi_google: mg.g_loi,
  });
}

export async function tim(env: Env, mg: MoiGioi, d: Row) {
  const tk = (d.tu_khoa ?? "").trim();
  const tu = /^[+\d\s.\-()]{8,}$/.test(tk) ? [chuanSdt(tk)] : boDau(tk).split(/\s+/).filter(Boolean).slice(0, 8);
  const like = tu.map((t: string) => `%${t.replace(/[\\%_]/g, "\\$&")}%`);
  const gioiHan = d.gioi_han ?? 20;
  const kq: Row = {};
  if (d.loai !== "bds") {
    const w = ["k.mg_id=?"], b: any[] = [mg.id];
    for (const l of like) { w.push("k.tim LIKE ? ESCAPE '\\'"); b.push(l); }
    if (d.nhom) { w.push("k.nhom=?"); b.push(d.nhom); }
    if (d.trang_thai_khach) { w.push("k.trang_thai=?"); b.push(d.trang_thai_khach); }
    if (d.gia_tu) { w.push("COALESCE(k.gia_den,k.gia_tu)>=?"); b.push(d.gia_tu); }
    if (d.gia_den) { w.push("COALESCE(k.gia_tu,k.gia_den)<=?"); b.push(d.gia_den); }
    const { results } = await env.DB.prepare(`SELECT k.*, ${NHAC} nhac_ngay, COUNT(*) OVER() tong FROM khach k JOIN moi_gioi m ON m.id=k.mg_id WHERE ${w.join(" AND ")} ORDER BY k.sua_luc DESC, k.id DESC LIMIT ? OFFSET ?`).bind(...b, gioiHan, d.bo_qua ?? 0).all<Row>();
    kq.khach = { tong: results[0]?.tong ?? 0, danh_sach: results.map(hienKhach) };
  }
  if (d.loai !== "khach") {
    const w = ["mg_id=?"], b: any[] = [mg.id];
    for (const l of like) { w.push("tim LIKE ? ESCAPE '\\'"); b.push(l); }
    if (d.trang_thai_bds) { w.push("trang_thai=?"); b.push(d.trang_thai_bds); }
    if (d.gia_tu) { w.push("gia>=?"); b.push(d.gia_tu); }
    if (d.gia_den) { w.push("gia<=?"); b.push(d.gia_den); }
    const { results } = await env.DB.prepare(`SELECT *, COUNT(*) OVER() tong FROM bds WHERE ${w.join(" AND ")} ORDER BY sua_luc DESC, id DESC LIMIT ? OFFSET ?`).bind(...b, gioiHan, d.bo_qua ?? 0).all<Row>();
    kq.bds = { tong: results[0]?.tong ?? 0, danh_sach: results.map(hienBds) };
  }
  return kq;
}

export async function chiTiet(env: Env, mg: MoiGioi, loai: "khach" | "bds", id: number) {
  const [goc] = await kiemTraThuoc(env, mg, loai, [id]);
  const cot = loai === "khach" ? "khach_id" : "bds_id";
  const [hd, hen] = await env.DB.batch<Row>([
    env.DB.prepare(`SELECT a.*, k.ten, k.sdt, b.dia_chi FROM hoat_dong a LEFT JOIN khach k ON k.id=a.khach_id AND k.mg_id=a.mg_id LEFT JOIN bds b ON b.id=a.bds_id AND b.mg_id=a.mg_id
      WHERE a.mg_id=? AND a.${cot}=? ORDER BY a.ngay DESC, a.id DESC LIMIT 50`).bind(mg.id, id),
    env.DB.prepare(`${HEN} WHERE h.mg_id=? AND h.${cot}=? ORDER BY h.luc DESC LIMIT 20`).bind(mg.id, id),
  ]);
  if (loai === "khach") goc.nhac_ngay = goc.nhac_tay ?? congNgay(goc.lien_he_cuoi, goc.chu_ky ?? (goc.nhom === "dan_xem" ? mg.ck_dan_xem : mg.ck_luu));
  return {
    [loai]: loai === "khach" ? hienKhach(goc) : hienBds(goc),
    lich_su: hd.results.map((a) => gon({
      ngay: a.ngay, loai: a.loai, khach_id: a.khach_id, khach: loai === "bds" ? a.ten || a.sdt : null, bds_id: a.bds_id,
      dia_chi: loai === "khach" ? a.dia_chi : null, thien_chi: a.thien_chi, gia_tra: tienVN(a.gia_tra), noi_dung: a.noi_dung,
    })),
    lich_hen: hen.results.map(hienHen),
  };
}

export async function xoa(env: Env, mg: MoiGioi, loai: "khach" | "bds" | "lich_hen", id: number) {
  const r = await env.DB.prepare(`DELETE FROM ${loai} WHERE id=? AND mg_id=?`).bind(id, mg.id).run();
  if (!r.meta.changes) throw new LoiNguoiDung(`Không có ${loai} #${id}`);
  if (loai === "khach") await env.DB.batch([
    env.DB.prepare("DELETE FROM hoat_dong WHERE mg_id=? AND khach_id=?").bind(mg.id, id),
    env.DB.prepare("DELETE FROM lich_hen WHERE mg_id=? AND khach_id=?").bind(mg.id, id)]);
  if (loai === "bds") await env.DB.batch([
    env.DB.prepare("UPDATE hoat_dong SET bds_id=NULL WHERE mg_id=? AND bds_id=?").bind(mg.id, id),
    env.DB.prepare("UPDATE lich_hen SET bds_id=NULL WHERE mg_id=? AND bds_id=?").bind(mg.id, id)]);
  return { ket_qua: `đã xoá ${loai} #${id}` };
}

export async function caiDat(env: Env, mg: MoiGioi, d: Row) {
  const c = ["ck_dan_xem", "ck_luu", "gio_nhac"].filter((x) => d[x] !== undefined);
  if (c.length) {
    await env.DB.prepare(`UPDATE moi_gioi SET ${c.map((x) => x + "=?").join(",")} WHERE id=?`).bind(...c.map((x) => d[x]), mg.id).run();
    for (const x of c) (mg as Row)[x] = d[x];
  }
  return gon({
    tai_khoan: mg.email ?? mg.ten, nhac_khach_dan_xem_sau_ngay: mg.ck_dan_xem, nhac_khach_da_luu_sau_ngay: mg.ck_luu,
    gio_nhac_tren_lich: mg.gio_nhac,
    google: mg.g_token ? "đã nối" : "chưa nối (chỉ có khi đăng nhập bằng Google)",
    google_sheet: mg.g_sheet ? `https://docs.google.com/spreadsheets/d/${mg.g_sheet}/edit` : null, loi_google: mg.g_loi,
  });
}
