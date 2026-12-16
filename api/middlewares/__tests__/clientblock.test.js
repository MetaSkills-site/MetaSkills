import { jest } from "@jest/globals";
import clientblock, {
  getAllowedOrigins,
  setCorsHeaders,
} from "../clientblock.js";

const createMockRes = () => {
  const headers = {};
  const res = {
    locals: {},
    headersSent: false,
    setHeader: jest.fn((key, value) => {
      headers[key] = value;
    }),
    getHeader: (key) => headers[key],
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
  return res;
};

describe("CORS / clientblock Middleware", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = "production";
    delete process.env.CORS_ORIGIN;
    delete process.env.FRONTEND_URL;
  });

  afterEach(() => {
    for (const key of ["NODE_ENV", "CORS_ORIGIN", "FRONTEND_URL"]) {
      if (key in originalEnv) {
        process.env[key] = originalEnv[key];
      } else {
        delete process.env[key];
      }
    }
  });

  it("parses comma-separated CORS_ORIGIN values from env", () => {
    process.env.CORS_ORIGIN =
      " https://metaskills.site/ , https://metaskills.vercel.app , , invalid-url:://bad ";

    const allowed = getAllowedOrigins();

    expect(allowed.has("https://metaskills.site")).toBe(true);
    expect(allowed.has("https://metaskills.vercel.app")).toBe(true);
    expect(allowed.size).toBe(2);
  });

  it("ignores wildcard '*' in CORS_ORIGIN", () => {
    process.env.CORS_ORIGIN = "*,https://metaskills.site";

    const allowed = getAllowedOrigins();

    expect(allowed.has("https://metaskills.site")).toBe(true);
    expect(allowed.size).toBe(1);
  });

  it("includes http://localhost:5173 only in non-production", () => {
    process.env.NODE_ENV = "development";
    expect(getAllowedOrigins().has("http://localhost:5173")).toBe(true);

    process.env.NODE_ENV = "production";
    expect(getAllowedOrigins().has("http://localhost:5173")).toBe(false);
  });

  it("rejects previously hardcoded wildcard domains when not configured in env", () => {
    process.env.CORS_ORIGIN = "https://metaskills.site";

    for (const origin of [
      "https://evil.vercel.app",
      "https://evil.hf.space",
      "https://sub.metaskills.site",
    ]) {
      const req = { method: "GET", headers: { origin } };
      const res = createMockRes();
      const next = jest.fn();

      clientblock(req, res, next);

      expect(res.getHeader("Access-Control-Allow-Origin")).toBeUndefined();
      expect(res.getHeader("Access-Control-Allow-Credentials")).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("sets CORS headers and allows configured origins", () => {
    process.env.CORS_ORIGIN =
      "https://metaskills.site,https://metaskills.vercel.app";

    const req = {
      method: "GET",
      headers: { origin: "https://metaskills.vercel.app" },
    };
    const res = createMockRes();
    const next = jest.fn();

    clientblock(req, res, next);

    expect(res.getHeader("Access-Control-Allow-Origin")).toBe(
      "https://metaskills.vercel.app",
    );
    expect(res.getHeader("Access-Control-Allow-Credentials")).toBe("true");
    expect(next).toHaveBeenCalled();
  });

  it("supports FRONTEND_URL alongside CORS_ORIGIN", () => {
    process.env.FRONTEND_URL = "https://custom.metaskills.site/";
    const req = {
      method: "GET",
      headers: { origin: "https://custom.metaskills.site" },
    };
    const res = createMockRes();

    expect(setCorsHeaders(req, res)).toBe(true);
    expect(res.getHeader("Access-Control-Allow-Origin")).toBe(
      "https://custom.metaskills.site",
    );
  });

  it("handles OPTIONS preflight requests with 200 OK", () => {
    process.env.CORS_ORIGIN = "https://metaskills.site";
    const req = {
      method: "OPTIONS",
      headers: { origin: "https://metaskills.site" },
    };
    const res = createMockRes();
    const next = jest.fn();

    clientblock(req, res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("OK");
    expect(next).not.toHaveBeenCalled();
  });
});
