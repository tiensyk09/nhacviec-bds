import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { type Env, chuanBiDb } from "./db";
import { cronSang } from "./google";
import { mcpHandler } from "./mcp";
import { webHandler } from "./web";

// Cloudflare chỉ chuyển tới đây các tên miền khai trong wrangler.jsonc, nên lấy địa chỉ từ yêu cầu là an toàn
const kho = new Map<string, OAuthProvider<Env>>();
function oauth(origin: string) {
  let o = kho.get(origin);
  if (!o) kho.set(origin, (o = tao(origin)));
  return o;
}
const tao = (origin: string) => new OAuthProvider<Env>({
  resourceMetadata: { resource: origin + "/mcp", resource_name: "Nhắc Việc BĐS" },
  apiRoute: "/mcp",
  apiHandler: mcpHandler as any,
  defaultHandler: webHandler as any,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
  // Khách kết nối một lần rồi dùng mãi; chỉ hết hạn khi bỏ không 180 ngày
  clientRegistrationTTL: undefined,
  refreshTokenTTL: 180 * 86400,
  refreshTokenIdleTTL: 180 * 86400,
});

export default {
  fetch: (req, env, ctx) => oauth(new URL(req.url).origin).fetch(req, env, ctx),
  async scheduled(_e, env, _ctx) {
    await chuanBiDb(env);
    await cronSang(env);
  },
} satisfies ExportedHandler<Env>;
