// functions/test/express/utils/auth.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextFunction, Request, Response } from "express";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getAuth: vi.fn(),
}));

vi.mock("firebase-admin/auth", () => ({ getAuth: mocks.getAuth }));

import { parseUserAuthentication } from "../../../src/express/utils/auth";

const makeReq = (authorization?: string) =>
  ({ headers: authorization === undefined ? {} : { authorization } }) as unknown as Request;

const makeRes = () => {
  const res = { locals: {} as Record<string, unknown>, status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

const run = async (authorization?: string) => {
  const res = makeRes();
  const next = vi.fn();
  await parseUserAuthentication(
    makeReq(authorization),
    res as unknown as Response,
    next as unknown as NextFunction
  );
  return { res, next };
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.verifyIdToken.mockReset();
  mocks.getAuth.mockReset();
  mocks.getAuth.mockReturnValue({ verifyIdToken: mocks.verifyIdToken });
  mocks.verifyIdToken.mockResolvedValue({ uid: "user-123" });
});

describe("parseUserAuthentication", () => {
  describe("valid token", () => {
    it("verifies the bearer token, stores the uid in res.locals and calls next", async () => {
      const { res, next } = await run("Bearer abc.def.ghi");

      expect(mocks.verifyIdToken).toHaveBeenCalledTimes(1);
      expect(mocks.verifyIdToken).toHaveBeenCalledWith("abc.def.ghi");
      expect(res.locals.userId).toBe("user-123");
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith();
    });

    it("does not send a response itself", async () => {
      const { res } = await run("Bearer abc");

      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it("uses the uid from the verified token, whatever it is", async () => {
      mocks.verifyIdToken.mockResolvedValue({ uid: "someone-else", email: "x@y.z" });

      const { res } = await run("Bearer abc");

      expect(res.locals.userId).toBe("someone-else");
    });

    it("verifies without the checkRevoked option", async () => {
      await run("Bearer abc");

      expect(mocks.verifyIdToken.mock.calls[0]).toHaveLength(1);
    });
  });

  describe("missing header", () => {
    it.each([
      ["absent", undefined],
      ["empty", ""],
    ])("returns 401 when the authorization header is %s", async (_name, header) => {
      const { res, next } = await run(header);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "No authorization header provided" });
      expect(next).not.toHaveBeenCalled();
      expect(mocks.getAuth).not.toHaveBeenCalled();
      expect(res.locals.userId).toBeUndefined();
    });
  });

  describe("invalid token", () => {
    it("returns 401 when verification rejects", async () => {
      mocks.verifyIdToken.mockRejectedValue(new Error("auth/id-token-expired"));

      const { res, next } = await run("Bearer expired");

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid authorization token" });
      expect(next).not.toHaveBeenCalled();
      expect(res.locals.userId).toBeUndefined();
    });

    it("does not reveal why verification failed", async () => {
      mocks.verifyIdToken.mockRejectedValue(new Error("secret internal detail"));

      const { res } = await run("Bearer bad");

      expect(JSON.stringify(res.json.mock.calls)).not.toContain("secret internal detail");
    });

    it("sends exactly one response", async () => {
      mocks.verifyIdToken.mockRejectedValue(new Error("nope"));

      const { res } = await run("Bearer bad");

      expect(res.status).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledTimes(1);
    });

    it("returns 401 when getAuth itself throws", async () => {
      mocks.getAuth.mockImplementation(() => {
        throw new Error("app not initialized");
      });

      const { res, next } = await run("Bearer abc");

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe("malformed header (current parsing behavior)", () => {
    beforeEach(() => {
      // The real verifyIdToken rejects for anything that is not a JWT.
      mocks.verifyIdToken.mockRejectedValue(new Error("Decoding Firebase ID token failed"));
    });

    it.each([
      ["no scheme", "abc.def.ghi"],
      ["a different scheme", "Basic abc"],
      ["a lowercase scheme", "bearer abc"],
    ])("passes undefined to verifyIdToken and returns 401 for %s", async (_name, header) => {
      const { res, next } = await run(header);

      expect(mocks.verifyIdToken).toHaveBeenCalledWith(undefined);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("passes an empty string to verifyIdToken for 'Bearer ' with no token", async () => {
      const { res } = await run("Bearer ");

      expect(mocks.verifyIdToken).toHaveBeenCalledWith("");
      expect(res.status).toHaveBeenCalledWith(401);
    });
  });

  describe("logging", () => {
    it("does not log the token", async () => {
      await run("Bearer super-secret-token");

      expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("super-secret-token");
    });
  });

  describe("errors thrown by next (current behavior)", () => {
    it("reports an error thrown by next() as an invalid token", async () => {
      const res = makeRes();
      const next = vi.fn(() => {
        throw new Error("downstream bug");
      });

      await parseUserAuthentication(
        makeReq("Bearer abc"),
        res as unknown as Response,
        next as unknown as NextFunction
      );

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid authorization token" });
    });
  });
});