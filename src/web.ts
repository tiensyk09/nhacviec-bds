import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import { type Env, type MoiGioi, b64url, bayGio, chuanBiDb, maHoa, sha256 } from "./db";
import { SCOPES, coGoogle, danhDauVaDongBo, doiToken, thuHoi } from "./google";

const e = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ngauNhien = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

function trang(tieuDe: string, than: string, status = 200, headers = new Headers()) {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "same-origin");
  headers.append("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  return new Response(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(tieuDe)}</title><style>
:root{color-scheme:light dark;--nen:light-dark(#f4f6f3,#151a17);--giay:light-dark(#fff,#1e2521);--chu:light-dark(#1b2620,#e8eee9);--mo:light-dark(#56635b,#a3b0a8);--ke:light-dark(#d9e0da,#35403a);--nhan:light-dark(#1c6b45,#6fcf9b);--tren:light-dark(#fff,#0f1a14)}
*{box-sizing:border-box}body{margin:0;background:var(--nen);color:var(--chu);font:17px/1.6 system-ui,sans-serif}
main{max-width:640px;margin:0 auto;padding:40px 20px 64px}main.rong{max-width:1040px}h1{font-size:28px;line-height:1.25;margin:0 0 12px}h2{font-size:19px;margin:32px 0 8px}
p,li{margin:0 0 10px}.mo{color:var(--mo);font-size:15px}.o{background:var(--giay);border:1px solid var(--ke);border-radius:12px;padding:20px;margin:20px 0}
button,.nut{display:inline-block;min-height:44px;padding:9px 18px;border:1px solid var(--nhan);border-radius:8px;background:var(--nhan);color:var(--tren);font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
button.phu{background:transparent;color:var(--nhan)}button.rong{width:100%}input{width:100%;min-height:46px;padding:9px 12px;border:1px solid var(--ke);border-radius:8px;background:var(--nen);color:var(--chu);font:inherit;margin:4px 0 12px}
code{background:var(--nen);border:1px solid var(--ke);border-radius:6px;padding:2px 6px;word-break:break-all}.loi{color:light-dark(#a32a1c,#ff9b8c)}a{color:var(--nhan)}
table{border-collapse:collapse;width:100%;font-size:15px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--ke);vertical-align:top}.cuon{overflow-x:auto}td form{display:inline-block;margin:0 4px 4px 0}td button{min-height:36px;padding:4px 10px;font-size:14px}
:focus-visible{outline:3px solid var(--nhan);outline-offset:2px}</style></head><body><main${tieuDe === "Quản trị" ? ' class="rong"' : ""}>${than}</main></body></html>`, { status, headers });
}

function chuyen(url: string, headers = new Headers()) { headers.set("location", url); headers.set("cache-control", "no-store"); return new Response(null, { status: 302, headers }); }

// ---------- Đăng nhập ----------
async function manDangNhap(env: Env, ar: AuthRequest, handle: string, headers: Headers, loi = "") {
  const c = await env.OAUTH_PROVIDER.describeConsent(ar);
  const gg = coGoogle(env);
  return trang("Đăng nhập", `<h1>Kết nối sổ khách với AI của bạn</h1>
<p><b>${e(c.clientName)}</b> sẽ đọc và ghi được khách, chủ nhà và lịch hẹn trong tài khoản của bạn. Đăng nhập xong bạn được đưa về <b>${e(c.redirectHost)}</b>.</p>
${c.redirectIsLoopback ? '<p class="loi">Ứng dụng này chạy trên chính máy bạn. Chỉ tiếp tục nếu bạn vừa tự bấm kết nối.</p>' : ""}
${loi ? `<p class="loi" role="alert">${e(loi)}</p>` : ""}
${gg ? `<form method="post" class="o"><input type="hidden" name="handle" value="${e(handle)}"><button class="rong" name="cach" value="google">Đăng nhập bằng Google</button>
<p class="mo" style="margin:14px 0 0">Google sẽ hỏi hai quyền, hãy tích cả hai: tạo một file Sheet để bạn mở xem trên điện thoại, và tạo lịch "Nhắc việc BĐS" để máy tự báo. Ứng dụng không đọc được file hay lịch khác của bạn.</p></form>` : ""}
<form method="post" class="o"><input type="hidden" name="handle" value="${e(handle)}"><label for="ma">${gg ? "Hoặc dùng mã truy cập" : "Mã truy cập"}</label><input id="ma" name="ma" autocomplete="off" autocapitalize="characters" required>
<button class="phu rong" name="cach" value="ma">Vào bằng mã</button><p class="mo" style="margin:14px 0 0">Vào bằng mã thì không có Google Sheet và lịch.</p></form>
<p class="mo"><a href="/chinh-sach">Chính sách quyền riêng tư</a></p>`, loi ? 400 : 200, headers);
}

const xongMcp = (env: Env, ar: AuthRequest, mg: MoiGioi) => env.OAUTH_PROVIDER.completeAuthorization({
  request: ar, userId: String(mg.id), metadata: {}, scope: ar.scope, props: { id: mg.id, phien: mg.phien }, revokeExistingGrants: false,
});
const chuanMa = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

async function authorize(req: Request, env: Env) {
  const ar = await env.OAUTH_PROVIDER.parseAuthRequest(req);
  if (req.method === "GET") {
    const c = await env.OAUTH_PROVIDER.beginConsent(ar);
    return manDangNhap(env, ar, c.handle, c.headers);
  }
  const f = await req.formData();
  const handle = String(f.get("handle") ?? "");
  if (f.get("cach") === "google" && coGoogle(env)) {
    const ok = await env.OAUTH_PROVIDER.approveConsent(req, handle);
    const verifier = ngauNhien(32);
    const tx = await env.OAUTH_PROVIDER.beginUpstream(ok.request, { data: { verifier }, headers: ok.headers });
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: new URL("/google/callback", req.url).href, response_type: "code", scope: SCOPES, state: tx.state,
      access_type: "offline", prompt: "consent select_account", code_challenge: challenge, code_challenge_method: "S256", hl: "vi",
    }).toString();
    return chuyen(u.href, tx.headers);
  }
  const mg = await env.DB.prepare("SELECT * FROM moi_gioi WHERE ma_hash=?").bind(await sha256(chuanMa(String(f.get("ma") ?? "")))).first<MoiGioi>();
  if (!mg || mg.trang_thai === "khoa") return manDangNhap(env, ar, handle, new Headers(), mg ? "Tài khoản này đang bị khoá. Hãy liên hệ người quản lý." : "Mã không đúng. Kiểm tra lại từng ký tự rồi thử lần nữa.");
  const ok = await env.OAUTH_PROVIDER.approveConsent(req, handle);
  return chuyen((await xongMcp(env, ok.request, mg)).redirectTo, ok.headers);
}

async function googleVe(req: Request, env: Env, ctx: ExecutionContext) {
  const q = new URL(req.url).searchParams;
  const { request: ar, data, headers } = await env.OAUTH_PROVIDER.finishUpstream<{ verifier: string }>(req);
  const code = q.get("code");
  if (!code) return trang("Chưa đăng nhập", "<h1>Bạn chưa cho phép Google</h1><p>Quay lại ứng dụng AI và bấm kết nối lần nữa khi sẵn sàng.</p>", 400, headers);
  const t = await doiToken(env, { grant_type: "authorization_code", code, redirect_uri: new URL("/google/callback", req.url).href, code_verifier: data.verifier });
  // id_token nhận thẳng từ Google qua HTTPS nên không cần kiểm chữ ký, chỉ cần kiểm đúng ứng dụng
  const doan = (t.id_token ?? "").split(".")[1] ?? "";
  const who = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(doan.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
  if (who.aud !== env.GOOGLE_CLIENT_ID || !who.sub || !who.email) throw new Error("id_token không hợp lệ");
  const mg = (await env.DB.prepare(`INSERT INTO moi_gioi(ten,email,google_sub,trang_thai,g_token,g_scope,tao_luc) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email, g_token=COALESCE(excluded.g_token,g_token), g_scope=excluded.g_scope, g_loi=NULL RETURNING *`)
    .bind(who.name ?? who.email, who.email, who.sub, env.TU_DUYET === "1" ? "hoat_dong" : "cho_duyet", t.refresh_token ? await maHoa(env, t.refresh_token) : null, t.scope ?? "", bayGio()).first<MoiGioi>())!;
  if (mg.trang_thai === "khoa") return trang("Bị khoá", "<h1>Tài khoản đang bị khoá</h1><p>Hãy liên hệ người quản lý.</p>", 403, headers);
  if (mg.trang_thai === "hoat_dong") ctx.waitUntil(danhDauVaDongBo(env, mg.id));
  return chuyen((await xongMcp(env, ar, mg)).redirectTo, headers);
}

// ---------- Quản trị ----------
async function hmac(env: Env, s: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(s))));
}
async function bang(a: string, b: string) { return (await sha256(a)) === (await sha256(b)); }
async function laAdmin(req: Request, env: Env) {
  const m = /(?:^|; )__Host-qt=(\d+)\.([\w-]+)/.exec(req.headers.get("cookie") ?? "");
  return !!m && Number(m[1]) > Date.now() && bang(m[2], await hmac(env, "qt" + m[1]));
}
const BANG_CHU = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 ký tự, bỏ I O 0 1
const taoMa = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => BANG_CHU[x & 31]).join("").replace(/(.{4})(?=.)/g, "$1-");

async function quanTri(req: Request, env: Env, ctx: ExecutionContext) {
  if (!env.ADMIN_KEY) return trang("Quản trị", "<h1>Chưa đặt ADMIN_KEY</h1>", 503);
  let baoMa = "";
  if (req.method === "POST") {
    if (req.headers.get("origin") !== new URL(req.url).origin) return new Response("Sai nguồn", { status: 403 });
    const f = await req.formData();
    const v = String(f.get("viec"));
    if (v === "vao") {
      if (!(await bang(String(f.get("khoa")), env.ADMIN_KEY))) return manVao("Khoá không đúng.");
      const han = String(Date.now() + 12 * 3600_000);
      return chuyen("/quan-tri", new Headers({ "set-cookie": `__Host-qt=${han}.${await hmac(env, "qt" + han)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=43200` }));
    }
    if (!(await laAdmin(req, env))) return manVao("Phiên đã hết, hãy vào lại.");
    const id = Number(f.get("id"));
    const dat = (c: string, ...b: unknown[]) => env.DB.prepare(`UPDATE moi_gioi SET ${c} WHERE id=?`).bind(...b, id).run();
    if (v === "tao" || v === "doi_ma") {
      const ma = taoMa(), h = await sha256(chuanMa(ma));
      const ten = String(f.get("ten") ?? "").trim().slice(0, 100);
      if (v === "tao" && ten) await env.DB.prepare("INSERT INTO moi_gioi(ten,ma_hash,tao_luc) VALUES(?,?,?)").bind(ten, h, bayGio()).run();
      if (v === "doi_ma") await dat("ma_hash=?, phien=phien+1", h);
      baoMa = `<div class="o"><p>Mã mới. Chép ngay vì trang này không hiện lại:</p><p><code>${ma}</code></p></div>`;
    }
    if (v === "duyet" || v === "mo") { await dat("trang_thai='hoat_dong'"); ctx.waitUntil(danhDauVaDongBo(env, id)); }
    if (v === "khoa") await dat("trang_thai='khoa'");
    if (v === "xoa") {
      const mg = await env.DB.prepare("SELECT * FROM moi_gioi WHERE id=?").bind(id).first<MoiGioi>();
      if (mg && String(f.get("xac_nhan")).trim() === String(id)) {
        await thuHoi(env, mg).catch((x) => console.error("thu hồi", id, x.message));
        await env.DB.batch([...["khach", "bds", "hoat_dong", "lich_hen", "g_su_kien"].map((b) => env.DB.prepare(`DELETE FROM ${b} WHERE mg_id=?`).bind(id)), env.DB.prepare("DELETE FROM moi_gioi WHERE id=?").bind(id)]);
      } else baoMa = '<p class="loi" role="alert">Chưa xoá: hãy gõ đúng số ID vào ô bên cạnh nút Xoá.</p>';
    }
    if (!baoMa) return chuyen("/quan-tri");
  } else if (!(await laAdmin(req, env))) return manVao();

  const { results } = await env.DB.prepare(`SELECT m.*, (SELECT COUNT(*) FROM khach WHERE mg_id=m.id) sk, (SELECT COUNT(*) FROM bds WHERE mg_id=m.id) sb FROM moi_gioi m ORDER BY m.trang_thai='cho_duyet' DESC, m.id DESC LIMIT 500`).all<MoiGioi & { sk: number; sb: number }>();
  const nut = (id: number, v: string, t: string) => `<form method="post"><input type="hidden" name="id" value="${id}"><button class="phu" name="viec" value="${v}">${t}</button></form>`;
  const TT = { hoat_dong: "Đang dùng", cho_duyet: "Chờ duyệt", khoa: "Đã khoá" };
  return trang("Quản trị", `<h1>Tài khoản môi giới</h1>${baoMa}
<form method="post" class="o"><label for="ten">Tạo tài khoản dùng mã (không cần Gmail)</label><input id="ten" name="ten" required maxlength="100" placeholder="Tên môi giới"><button name="viec" value="tao">Tạo mã truy cập</button></form>
<p class="mo">Địa chỉ gửi khách: <code>${e(new URL("/mcp", req.url).href)}</code> · Đăng nhập Google: ${coGoogle(env) ? "đã bật" : "chưa cài Client ID"}</p>
${results.length ? `<div class="cuon"><table><tr><th>ID</th><th>Tên</th><th>Trạng thái</th><th>Khách</th><th>BĐS</th><th>Google</th><th></th></tr>${results.map((m) => `<tr><td>${m.id}</td><td>${e(m.ten)}${m.email && m.email !== m.ten ? `<br><span class="mo">${e(m.email)}</span>` : ""}</td><td>${TT[m.trang_thai]}</td><td>${m.sk}</td><td>${m.sb}</td><td>${m.g_token ? (m.g_loi ? `<span class="loi">${e(m.g_loi)}</span>` : "Tốt") : "Không"}</td><td>${m.trang_thai === "cho_duyet" ? nut(m.id, "duyet", "Duyệt") : m.trang_thai === "khoa" ? nut(m.id, "mo", "Mở khoá") : nut(m.id, "khoa", "Khoá")}${m.google_sub ? "" : nut(m.id, "doi_ma", "Đổi mã")}<form method="post"><input type="hidden" name="id" value="${m.id}"><input name="xac_nhan" aria-label="Gõ ${m.id} để xoá" placeholder="Gõ ${m.id}" style="width:84px;min-height:36px;margin:0;padding:4px 8px;font-size:14px" required> <button class="phu" name="viec" value="xoa">Xoá</button></form></td></tr>`).join("")}</table></div>` : "<p>Chưa có ai. Gửi địa chỉ ở trên cho môi giới, họ đăng nhập xong sẽ hiện ở đây.</p>"}`);
}
const manVao = (loi = "") => trang("Đăng nhập quản trị", `<h1>Quản trị</h1>${loi ? `<p class="loi" role="alert">${loi}</p>` : ""}<form method="post" action="/quan-tri" class="o"><label for="khoa">Khoá quản trị</label><input id="khoa" name="khoa" type="password" autocomplete="current-password" required><button name="viec" value="vao">Vào</button></form>`, loi ? 401 : 200);

// ---------- Trang tĩnh ----------
const lienHe = (env: Env) => env.LIEN_HE ? `<a href="mailto:${e(env.LIEN_HE)}">${e(env.LIEN_HE)}</a>` : "người đã cấp tài khoản cho bạn";
const trangChu = (req: Request) => trang("Nhắc Việc BĐS", `<h1>Nhắc Việc BĐS</h1><p>Sổ khách và chủ nhà cho môi giới bất động sản, dùng ngay trong ứng dụng AI của bạn. Nói một câu là lưu, hỏi một câu là ra số điện thoại.</p>
<ul><li>Khách hay dẫn xem: nhắc nhắn lại sau 2 ngày.</li><li>Khách mới lưu thông tin: nhắc hỏi lại sau 7 ngày.</li><li>Đăng nhập Google thì có thêm file Sheet và lịch để điện thoại tự báo.</li></ul>
<h2>Kết nối</h2><p>Trong ứng dụng AI, thêm một connector tuỳ chỉnh (custom connector, MCP) với địa chỉ:</p><p><code>${e(new URL("/mcp", req.url).href)}</code></p><p>Sau đó đăng nhập bằng Google hoặc mã truy cập.</p>
<p class="mo"><a href="/chinh-sach">Quyền riêng tư</a> · <a href="/dieu-khoan">Điều khoản</a></p>`);
const chinhSach = (env: Env) => trang("Chính sách quyền riêng tư", `<h1>Chính sách quyền riêng tư</h1>
<h2>Dữ liệu được lưu</h2><p>Email và mã định danh Google của bạn; thông tin khách, chủ nhà, bất động sản, lịch hẹn và lịch sử liên hệ do bạn nhập.</p>
<h2>Quyền Google</h2><ul><li><b>drive.file</b>: tạo và cập nhật một file Google Sheet chứa bản sao dữ liệu của bạn. Ứng dụng không xem được file khác.</li><li><b>calendar.app.created</b>: tạo lịch "Nhắc việc BĐS" và ghi lịch hẹn, lời nhắc vào đó. Ứng dụng không xem được lịch khác.</li><li><b>email</b>: nhận ra tài khoản của bạn.</li></ul>
<p>Việc sử dụng dữ liệu nhận từ Google API tuân thủ <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, gồm cả yêu cầu Limited Use. Use of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.</p>
<h2>Chia sẻ</h2><p>Dữ liệu không được bán, không dùng cho quảng cáo và không dùng để huấn luyện AI. Dữ liệu được lưu trên Cloudflare. Ứng dụng AI mà bạn tự kết nối sẽ nhận được dữ liệu khi bạn hỏi, và xử lý theo chính sách riêng của ứng dụng đó.</p>
<h2>Bảo vệ và xoá</h2><p>Khoá truy cập Google được mã hoá. Bạn có thể gỡ quyền bất cứ lúc nào tại <a href="https://myaccount.google.com/connections">myaccount.google.com/connections</a>. Muốn xoá toàn bộ dữ liệu, liên hệ ${lienHe(env)}.</p>`);
const dieuKhoan = (env: Env) => trang("Điều khoản sử dụng", `<h1>Điều khoản sử dụng</h1><p>Dịch vụ giúp môi giới lưu thông tin và nhắc việc. Dịch vụ không tư vấn bất động sản, tài chính hay pháp lý.</p><p>Bạn chịu trách nhiệm có quyền lưu thông tin của khách và chủ nhà mà bạn nhập, và kiểm tra lại những gì AI đã ghi.</p><p>Tài khoản dùng sai mục đích có thể bị khoá. Liên hệ: ${lienHe(env)}.</p>`);

export const webHandler = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const p = new URL(req.url).pathname;
    try {
      if (p === "/") return trangChu(req);
      if (p === "/chinh-sach") return chinhSach(env);
      if (p === "/dieu-khoan") return dieuKhoan(env);
      await chuanBiDb(env);
      if (p === "/authorize") return await authorize(req, env);
      if (p === "/google/callback") return await googleVe(req, env, ctx);
      if (p === "/quan-tri") return await quanTri(req, env, ctx);
    } catch (x: any) {
      console.error(p, x.stack ?? x);
      return trang("Có lỗi", "<h1>Chưa đăng nhập được</h1><p>Phiên có thể đã hết hạn. Quay lại ứng dụng AI và bấm kết nối lần nữa.</p>", 400);
    }
    return trang("Không có trang này", '<h1>Không có trang này</h1><p><a href="/">Về trang chủ</a></p>', 404);
  },
};
