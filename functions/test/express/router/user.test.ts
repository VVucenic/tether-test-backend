import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mocks = vi.hoisted(() => {
  const calls: string[] = [];
  const handler = (name: string, status = 200) =>
    vi.fn((req: any, res: any) => {
      calls.push(name);
      res.status(status).json({ handler: name, body: req.body });
    });

  return {
    calls,
    parseUserAuthentication: vi.fn((_req: any, _res: any, next: any) => {
      calls.push("auth");
      next();
    }),
    createUserDataHandler: handler("createUserData"),
    createUserBackupHandler: handler("createBackup"),
    getUserCouponsHandler: handler("getCoupons"),
    couponSeen: handler("couponSeen"),
  };
});

vi.mock("../../../src/express/utils/auth", () => ({
  parseUserAuthentication: mocks.parseUserAuthentication,
}));
vi.mock("../../../src/request-handler/user/create-user-data", () => ({
  createUserDataHandler: mocks.createUserDataHandler,
}));
vi.mock("../../../src/request-handler/user/create-backup", () => ({
  createUserBackupHandler: mocks.createUserBackupHandler,
}));
vi.mock("../../../src/request-handler/user/user-coupons", () => ({
  getUserCouponsHandler: mocks.getUserCouponsHandler,
  couponSeen: mocks.couponSeen,
}));

import router from "../../../src/express/router/user"; 

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use(router);
  return app;
};

describe("user router", () => {
  beforeEach(() => {
    mocks.calls.length = 0;
  });

  const routes = [
    { method: "post", path: "/createUserData", handler: "createUserData", fn: mocks.createUserDataHandler },
    { method: "post", path: "/createBackup", handler: "createBackup", fn: mocks.createUserBackupHandler },
    { method: "get", path: "/coupons", handler: "getCoupons", fn: mocks.getUserCouponsHandler },
    { method: "put", path: "/coupon", handler: "couponSeen", fn: mocks.couponSeen },
  ] as const;

  describe.each(routes)("$method $path", ({ method, path, handler, fn }) => {
    it("runs authentication before the handler", async () => {
      const res = await request(buildApp())[method](path);

      expect(res.status).toBe(200);
      expect(res.body.handler).toBe(handler);
      expect(mocks.calls).toEqual(["auth", handler]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("does not call the handler when authentication rejects", async () => {
      mocks.parseUserAuthentication.mockImplementationOnce((_req, res) => {
        res.status(401).json({ error: "unauthorized" });
      });

      const res = await request(buildApp())[method](path);

      expect(res.status).toBe(401);
      expect(fn).not.toHaveBeenCalled();
    });
  });

  it("passes the JSON body through to the handler", async () => {
    const payload = { couponId: "abc123" };

    const res = await request(buildApp()).put("/coupon").send(payload);

    expect(res.body.body).toEqual(payload);
  });

  it("returns 404 for unregistered methods on existing paths", async () => {
    const app = buildApp();

    expect((await request(app).get("/createUserData")).status).toBe(404);
    expect((await request(app).post("/coupons")).status).toBe(404);
    expect((await request(app).delete("/coupon")).status).toBe(404);
    expect(mocks.parseUserAuthentication).not.toHaveBeenCalled();
  });

  it("returns 404 for unknown paths", async () => {
    const res = await request(buildApp()).get("/nope");

    expect(res.status).toBe(404);
  });
});