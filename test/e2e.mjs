// Chạy thử: node test/google-gia.mjs, wrangler dev --port 8799 --local-protocol https --test-scheduled, rồi node test/e2e.mjs
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const B = "https://localhost:8799", O = "https://bds.tubecreate.com", G = "http://127.0.0.1:9911";
const jar = () => { const m = new Map(); return async (u, o = {}) => {
  const r = await fetch(u.replace(O, B), { redirect: "manual", ...o, headers: { ...o.headers, cookie: [...m].map(([k, v]) => `${k}=${v}`).join("; ") } });
  for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split(/=(.*)/s); /max-age=0/i.test(c) ? m.delete(k) : m.set(k, v); } return r; }; };
const form = (o) => ({ method: "POST", body: new URLSearchParams(o), headers: { origin: O } });
const g = (p) => fetch(G + p).then((r) => r.json());
const cho = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const ok = (t) => console.log(`ok ${++n} ${t}`);

async function noi(cach, val) {
  const j = jar(), cb = "https://claude.ai/api/mcp/auth_callback";
  const c = await (await j(B + "/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude <b>", redirect_uris: [cb], token_endpoint_auth_method: "none" }) })).json();
  const v = randomBytes(32).toString("base64url");
  const au = B + "/authorize?" + new URLSearchParams({ response_type: "code", client_id: c.client_id, redirect_uri: cb, state: "s1", code_challenge: createHash("sha256").update(v).digest("base64url"), code_challenge_method: "S256", resource: O + "/mcp" });
  const pg = await j(au), html = await pg.text(); assert.equal(pg.status, 200, html);
  assert(!html.includes("Claude <b>")); const handle = /name="handle" value="([^"]+)"/.exec(html)[1];
  let r;
  if (cach === "ma") {
    r = await j(au, form({ handle, cach, ma: "SAI" })); assert.equal(r.status, 400); assert((await r.text()).includes("Mã không đúng"));
    r = await j(au, form({ handle, cach, ma: val }));
  } else {
    r = await j(au, form({ handle, cach })); assert.equal(r.status, 302, await r.text());
    const gu = new URL(r.headers.get("location")); assert.equal(gu.host, "accounts.google.com"); assert.equal(gu.searchParams.get("redirect_uri"), O + "/google/callback");
    // Người lạ cầm state nhưng khác trình duyệt thì phải bị chặn
    assert.equal((await jar()(B + `/google/callback?code=${val}&state=${gu.searchParams.get("state")}`)).status, 400);
    r = await j(B + `/google/callback?code=${val}&state=${encodeURIComponent(gu.searchParams.get("state"))}`);
  }
  assert.equal(r.status, 302, await r.text()); const back = new URL(r.headers.get("location")); assert.equal(back.host, "claude.ai"); assert.equal(back.searchParams.get("state"), "s1");
  const t = await (await fetch(B + "/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: cb, client_id: c.client_id, code_verifier: v, resource: O + "/mcp" }) })).json();
  assert(t.access_token && t.refresh_token, JSON.stringify(t));
  const rf = await (await fetch(B + "/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: c.client_id }) })).json(); assert(rf.access_token);
  const cl = new Client({ name: "t", version: "1" }); await cl.connect(new StreamableHTTPClientTransport(new URL(B + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + rf.access_token } } }));
  const f = async (name, a = {}) => { const r = await cl.callTool({ name, arguments: a }); const x = r.content[0].text; if (r.isError) throw new Error(x); return JSON.parse(x); };
  f.cl = cl; return f;
}
const nay = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), cong = (k) => new Date(Date.parse(nay) + k * 864e5).toISOString().slice(0, 10);

const ad = jar();
assert.equal((await ad(B + "/quan-tri", form({ viec: "vao", khoa: "x" }))).status, 401);
assert.equal((await ad(B + "/quan-tri", { ...form({ viec: "vao", khoa: "thu-admin" }), headers: { origin: "https://evil.com" } })).status, 403);
assert((await (await ad(B + "/quan-tri", form({ viec: "tao", ten: "X" }))).text()).includes("Phiên đã hết"));
assert.equal((await ad(B + "/quan-tri", form({ viec: "vao", khoa: "thu-admin" }))).status, 302);
const ma = /<code>([A-Z2-9-]{19})<\/code>/.exec(await (await ad(B + "/quan-tri", form({ viec: "tao", ten: "Hùng" }))).text())[1]; ok("quản trị tạo mã, chặn khoá sai và nguồn lạ");

const a = await noi("ma", ma.toLowerCase()); ok("đăng nhập bằng mã");
console.log("   công cụ:", (await a.cl.listTools()).tools.map((t) => t.name).join(", ")); assert(a.cl.getInstructions().includes("KHÔNG tư vấn"));
const lan = await a("luu_khach", { ten: "Chị Lan", sdt: "+84 903.123.456", yeu_cau: "Nhà 2 tầng hẻm xe hơi", khu_vuc: "Gò Vấp", gia_den: 3200 });
assert.equal(lan.khach.sdt, "0903123456"); assert.equal(lan.khach.nhac_ngay, cong(7)); assert.equal(lan.khach.ngan_sach, "đến 3,2 tỷ");
const l2 = await a("luu_khach", { ten: "Lan Gò Vấp", sdt: "0903 123 456" }); assert.equal(l2.khach.id, lan.khach.id); assert.equal(l2.gia_tri_cu_bi_thay.ten, "Chị Lan"); assert(l2.khach.yeu_cau); ok("lưu khách, chuẩn hoá SĐT, chống trùng, giữ ô cũ, nhắc sau 7 ngày");
const nha = await a("luu_bds", { dia_chi: "12/3 Lê Đức Thọ", chu_ten: "Anh Đạt", chu_sdt: "0912345678", gia: 3500, dien_tich: 60 });
assert((await a("luu_bds", { dia_chi: "99 Quang Trung", chu_sdt: "0912345678", gia: 5000 })).bds.id !== nha.bds.id); ok("một chủ nhiều căn");
for (const q of ["go vap", "LAN", "0903 123", "+84903123456", "hẻm", "3456"]) assert.equal((await a("tim", { tu_khoa: q, loai: "khach" })).khach.tong, 1, q);
assert.equal((await a("tim", { tu_khoa: "dat le duc" })).bds.tong, 1); assert.equal((await a("tim", { tu_khoa: "%" })).khach.tong, 0); assert.equal((await a("tim", { gia_den: 4000 })).bds.tong, 1); ok("tìm không dấu, theo số, theo giá");
const hen = await a("luu_lich_hen", { khach_id: lan.khach.id, bds_id: nha.bds.id, luc: cong(1) + "T09:30" }); assert.equal(hen.lich_hen.dia_diem, "12/3 Lê Đức Thọ");
assert.equal((await a("viec_hom_nay")).lich_hen_sap_toi.length, 1);
await a("luu_lich_hen", { id: hen.lich_hen.id, luc: cong(-1) + "T09:30" }); assert.equal((await a("viec_hom_nay")).lich_hen_da_qua_chua_ghi_ket_qua.length, 1);
let h = await a("ghi_hoat_dong", { khach_ids: [lan.khach.id], loai: "dan_xem", bds_id: nha.bds.id, thien_chi: "cao", lich_hen_id: hen.lich_hen.id, ngay: cong(-1) }); assert.equal(h.khach[0].nhom, "dan_xem"); ok("đặt/dời lịch hẹn, ghi dẫn xem");
await a("ghi_hoat_dong", { khach_ids: [lan.khach.id], loai: "tra_gia", bds_id: nha.bds.id, gia_tra: 3300 });
const ct = await a("xem_chi_tiet", { loai: "khach", id: lan.khach.id }); assert.equal(ct.lich_su[0].gia_tra, "3,3 tỷ"); assert.equal(ct.khach.nhac_ngay, cong(2)); assert.equal(ct.lich_hen[0].trang_thai, "xong"); ok("trả giá, lịch sử, nhắc sau 2 ngày");
const nh = await a("nhap_nhieu", { khach: [{ ten: "Tuấn", sdt: "0988000111", nhom: "dan_xem", lien_he_cuoi: cong(-5) }, { ten: "Mai", sdt: "0977000222", lien_he_cuoi: cong(-7) }, { ten: "Nam", sdt: "0966000333", lien_he_cuoi: cong(-6) }, { yeu_cau: "không tên" }] });
assert.equal(nh.da_luu.length, 3); assert.equal(nh.loi.length, 1);
let v = await a("viec_hom_nay", { so_ngay_toi: 1 }); assert.deepEqual(v.khach_dan_xem_can_nhan_lai.danh_sach.map((k) => [k.ten, k.tre_ngay]), [["Tuấn", 3]]); assert.deepEqual(v.khach_da_luu_can_hoi_lai.danh_sach.map((k) => k.ten), ["Mai"]); assert.deepEqual(v.khach_sap_den_han.danh_sach.map((k) => k.ten), ["Nam"]); ok("nhập loạt, danh sách nhắc đúng hai nhóm");
await a("ghi_hoat_dong", { khach_ids: nh.da_luu.map((k) => k.id), loai: "nhan_tin", nhac_lai_ngay: cong(10) }); v = await a("viec_hom_nay"); assert.equal(v.khach_dan_xem_can_nhan_lai.tong + v.khach_da_luu_can_hoi_lai.tong, 0);
await a("luu_khach", { id: nh.da_luu[0].id, nhac_tay: "" }); assert.equal((await a("xem_chi_tiet", { loai: "khach", id: nh.da_luu[0].id })).khach.nhac_ngay, cong(2)); ok("nhắn xong thì hết nhắc, hẹn ngày riêng, bỏ hẹn");
await assert.rejects(a("ghi_hoat_dong", { khach_ids: [lan.khach.id], loai: "nhan_tin", ngay: cong(1) })); await assert.rejects(a("luu_lich_hen", { khach_id: lan.khach.id, luc: "2027-02-30T09:00" })); ok("chặn ngày sai");

// ----- Google -----
await g("/_clr"); const b = await noi("google", "dung" + Date.now()); await assert.rejects(b("viec_hom_nay"), /chờ/); ok("Gmail mới phải chờ duyệt");
let tr = await (await ad(B + "/quan-tri")).text(); const idb = /name="id" value="(\d+)"><button class="phu" name="viec" value="duyet"/.exec(tr)[1];
await ad(B + "/quan-tri", form({ viec: "duyet", id: idb })); await cho(1500);
await assert.rejects(b("xem_chi_tiet", { loai: "khach", id: lan.khach.id })); await assert.rejects(b("luu_khach", { id: lan.khach.id, ten: "hack" })); await assert.rejects(b("xoa", { loai: "khach", id: lan.khach.id })); await assert.rejects(b("ghi_hoat_dong", { khach_ids: [lan.khach.id], loai: "ghi_chu" })); await assert.rejects(b("luu_lich_hen", { khach_id: lan.khach.id, luc: cong(1) + "T09:00" })); await assert.rejects(b("luu_lich_hen", { id: hen.lich_hen.id, trang_thai: "huy" }));
assert.equal((await b("tim")).khach.tong, 0); ok("hai môi giới không thấy, không sửa được dữ liệu của nhau");
const k1 = await b("luu_khach", { ten: "Cô Ba", sdt: "0903123456", nhom: "dan_xem", lien_he_cuoi: cong(-4) }); const h1 = await b("luu_lich_hen", { khach_id: k1.khach.id, luc: cong(1) + "T15:00", dia_diem: "Quận 7" }); await cho(2500);
let s = await g("/_st"); let cal = Object.values(s.cals).at(-1), sh = Object.values(s.sheets).at(-1); const idn = "nhac" + nay.replace(/-/g, ""), idh = "henbds" + h1.lich_hen.id;
assert(cal[idn].summary.includes("Cô Ba")); assert.equal(cal[idh].start.dateTime, cong(1) + "T15:00:00"); assert.deepEqual(cal[idh].reminders.overrides.map((x) => x.minutes), [60, 1440]);
assert(JSON.stringify(sh.last).includes('"stringValue":"0903123456"')); ok("Sheet giữ số 0 đầu, lịch có nhắc và lịch hẹn");
await g("/_clr"); await b("cai_dat"); await b("ghi_hoat_dong", { khach_ids: [k1.khach.id], loai: "nhan_tin" }); await b("luu_lich_hen", { id: h1.lich_hen.id, trang_thai: "huy" }); await cho(2500);
s = await g("/_st"); cal = Object.values(s.cals).at(-1); assert.equal(cal[idn].status, "cancelled"); assert.equal(cal[idh].status, "cancelled"); ok("nhắn xong / huỷ hẹn thì gỡ khỏi lịch");
await b("luu_lich_hen", { id: h1.lich_hen.id, trang_thai: "cho" }); await cho(2000); s = await g("/_st"); assert.equal(Object.values(s.cals).at(-1)[idh].status, "confirmed"); ok("mở lại hẹn đã huỷ");
await g("/_drop"); await b("luu_khach", { ten: "Sau khi xoá file", sdt: "0911222333", lien_he_cuoi: cong(-9) }); await cho(2500); s = await g("/_st"); assert.equal(Object.keys(s.sheets).length, 1); assert(Object.values(s.cals)[0][idh]); ok("khách lỡ xoá Sheet/lịch thì tự tạo lại");
await Promise.all(Array.from({ length: 6 }, (_, i) => b("luu_khach", { ten: "Song song " + i, sdt: "09220000" + 10 + i }))); await cho(4000); s = await g("/_st"); const cuoi = JSON.stringify(Object.values(s.sheets)[0].last); for (let i = 0; i < 6; i++) assert(cuoi.includes("Song song " + i), "thiếu " + i); ok("lưu dồn dập, Sheet vẫn đủ");
await b("luu_khach", { id: k1.khach.id, lien_he_cuoi: cong(-3) }).catch(() => {}); await cho(1500);
await g("/_clr"); const { execSync } = await import("node:child_process"); execSync(`npx wrangler d1 execute DB --local --command "UPDATE moi_gioi SET ngay_dong_bo='2020-01-01' WHERE id=${idb}"`, { stdio: "ignore" });
await fetch(B + "/__scheduled?cron=x"); await cho(2500); s = await g("/_st"); assert(s.calls.some((c) => c.includes("batchUpdate"))); const n1 = s.calls.length; await fetch(B + "/__scheduled?cron=x"); await cho(1000); assert.equal((await g("/_st")).calls.length, n1); ok("cron sáng đồng bộ mỗi người một lần");
await g("/_mode/revoked"); await b("luu_khach", { ten: "Khi mất quyền", sdt: "0933000111" }); await cho(1500); assert((await b("viec_hom_nay")).loi_google.includes("kết nối lại")); assert.equal((await b("tim", { tu_khoa: "mat quyen" })).khach.tong, 1); await g("/_mode/ok"); ok("mất quyền Google vẫn lưu và có báo");
await b("luu_khach", { id: k1.khach.id, lien_he_cuoi: nay }); await cho(1500); assert(!(await b("viec_hom_nay")).loi_google);
await ad(B + "/quan-tri", form({ viec: "khoa", id: idb })); await assert.rejects(b("tim"), /khoá/); await ad(B + "/quan-tri", form({ viec: "mo", id: idb })); await b("tim"); ok("khoá / mở có hiệu lực ngay");
await ad(B + "/quan-tri", form({ viec: "xoa", id: idb, xac_nhan: "sai" })); await b("tim"); await cho(1500); await g("/_clr"); await ad(B + "/quan-tri", form({ viec: "xoa", id: idb, xac_nhan: idb })); await assert.rejects(b("tim")); assert((await g("/_st")).calls.some((c) => c.includes("/revoke"))); assert.equal((await a("tim")).khach.tong, 4); ok("xoá tài khoản có xác nhận, thu hồi quyền, không đụng người khác");
await a("xoa", { loai: "khach", id: lan.khach.id }); assert.equal((await a("xem_chi_tiet", { loai: "bds", id: nha.bds.id })).lich_su.length, 0); ok("xoá khách sạch lịch sử");
console.log("ĐẠT TẤT CẢ"); process.exit(0);
