// Cài đặt lần đầu và cập nhật về sau. Chạy lại nhiều lần không mất dữ liệu.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const [a, b] = process.versions.node.split(".").map(Number);
if (a < 22 || (a === 22 && b < 19)) dung(`Cần Node.js 22.19 trở lên (máy đang có ${process.versions.node}). Tải bản LTS tại https://nodejs.org`);
const WR = "node_modules/wrangler/bin/wrangler.js";
if (!existsSync(WR)) dung("Chưa có thư viện. Hãy chạy: npm install");
function dung(m) { console.error("\n[DỪNG] " + m); process.exit(1); }
const chay = (args) => spawnSync(process.execPath, [WR, ...args], { stdio: "inherit" }).status === 0;
const lay = (args, input) => spawnSync(process.execPath, [WR, ...args], { input, encoding: "utf8", stdio: [input ? "pipe" : "inherit", "pipe", "pipe"] });

console.log("\n1/3  Đăng nhập Cloudflare");
const ai = lay(["whoami"]);
if (ai.status !== 0 || /not authenticated/i.test(ai.stdout + ai.stderr)) { if (!chay(["login"])) dung("Chưa đăng nhập được Cloudflare."); }
else console.log("     Đã đăng nhập sẵn.");

console.log("\n2/3  Đưa lên Cloudflare (tự tạo cơ sở dữ liệu ở lần đầu)");
if (!chay(["deploy"])) dung("Deploy chưa được. Xem dòng lỗi ở trên.");

console.log("\n3/3  Khoá bí mật");
const ds = lay(["secret", "list", "--format", "json"]);
if (ds.status !== 0) dung("Không đọc được danh sách khoá:\n" + ds.stderr);
const co = new Set(JSON.parse(ds.stdout.slice(ds.stdout.indexOf("["))).map((x) => x.name));
const moi = {};
let admin = "";
// KHOA_MA_HOA không bao giờ được thay: đổi là mọi khách phải đăng nhập Google lại
if (!co.has("KHOA_MA_HOA")) moi.KHOA_MA_HOA = randomBytes(32).toString("base64url");
if (!co.has("ADMIN_KEY")) moi.ADMIN_KEY = admin = randomBytes(24).toString("base64url");
const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log("     Dán thông tin lấy từ Google Console. Để trống rồi Enter nếu chưa có hoặc muốn giữ như cũ.");
const id = (await rl.question("     Client ID: ")).trim();
const sec = id ? (await rl.question("     Client Secret: ")).trim() : "";
rl.close();
if (id && !/\.apps\.googleusercontent\.com$/.test(id)) dung("Client ID phải kết thúc bằng .apps.googleusercontent.com. Hãy chạy lại và dán đúng.");
if (id && !sec) dung("Thiếu Client Secret. Hãy chạy lại.");
if (id) Object.assign(moi, { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: sec });
if (admin) writeFileSync("KHOA-QUAN-TRI.txt", `Khoá vào trang /quan-tri:\r\n${admin}\r\n\r\nCất vào trình quản lý mật khẩu rồi xoá file này. Không gửi cho ai.\r\n`);
if (Object.keys(moi).length) {
  const r = lay(["secret", "bulk"], JSON.stringify(moi));
  if (r.status !== 0) dung("Chưa lưu được khoá:\n" + r.stdout + r.stderr);
}
console.log("\nXONG. Mở trang /quan-tri trên địa chỉ của bạn." + (admin ? " Khoá quản trị nằm trong file KHOA-QUAN-TRI.txt." : ""));
