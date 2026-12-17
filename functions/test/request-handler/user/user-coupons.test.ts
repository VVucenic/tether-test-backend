// functions/test/express/request-handler/user/user-coupons.test.ts
import { describe, it, expect, vi } from "vitest";
import type { Request, Response } from "express";

vi.mock(import("../../../src/data/database/coupon"), () => ({
  getUserCoupons: vi.fn(),
  couponUsed: vi.fn(),
}));

import {
  getUserCoupons,
  couponUsed,
} from "../../../src/data/database/coupon";
import {
  getUserCouponsHandler,
  couponSeen,
} from "../../../src/request-handler/user/user-coupons";

const mockedGetUserCoupons = vi.mocked(getUserCoupons);
const mockedCouponUsed = vi.mocked(couponUsed);

const createRes = (userId: string | undefined = "user-123") => {
  const res = {
    locals: { userId },
    status: vi.fn(),
    send: vi.fn(),
  };
  res.status.mockReturnValue(res);
  res.send.mockReturnValue(res);
  return res;
};

const asReq = (body?: unknown) => ({ body }) as unknown as Request;
const asRes = (res: ReturnType<typeof createRes>) => res as unknown as Response;

describe("getUserCouponsHandler", () => {
  it("fetches coupons for the authenticated user and returns them with 200", async () => {
    const coupons = [{ id: "c1" }, { id: "c2" }];
    const res = createRes("user-123");
    mockedGetUserCoupons.mockResolvedValueOnce(coupons as never);

    await getUserCouponsHandler(asReq(), asRes(res));

    expect(mockedGetUserCoupons).toHaveBeenCalledWith("user-123");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith(coupons);
  });

  it("returns an empty list when the user has no coupons", async () => {
    const res = createRes();
    mockedGetUserCoupons.mockResolvedValueOnce([] as never);

    await getUserCouponsHandler(asReq(), asRes(res));

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith([]);
  });

  it("rejects and sends no response when the database call fails", async () => {
    const res = createRes();
    const error = new Error("firestore down");
    mockedGetUserCoupons.mockRejectedValueOnce(error);

    await expect(getUserCouponsHandler(asReq(), asRes(res))).rejects.toBe(error);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.send).not.toHaveBeenCalled();
  });
});

describe("couponSeen", () => {
  it("marks the coupon from the body as used for the authenticated user", async () => {
    const result = { id: "c1", used: true };
    const res = createRes("user-123");
    mockedCouponUsed.mockResolvedValueOnce(result as never);

    await couponSeen(asReq({ coupon: "c1" }), asRes(res));

    expect(mockedCouponUsed).toHaveBeenCalledWith("user-123", "c1");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith(result);
  });

  it("rejects and sends no response when the database call fails", async () => {
    const res = createRes();
    const error = new Error("firestore down");
    mockedCouponUsed.mockRejectedValueOnce(error);

    await expect(
      couponSeen(asReq({ coupon: "c1" }), asRes(res))
    ).rejects.toBe(error);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.send).not.toHaveBeenCalled();
  });

  it("rejects when the request has no body", async () => {
    const res = createRes();

    await expect(couponSeen(asReq(undefined), asRes(res))).rejects.toThrow(TypeError);

    expect(mockedCouponUsed).not.toHaveBeenCalled();
    expect(res.send).not.toHaveBeenCalled();
  });

  it("passes undefined to the database when the body has no coupon field", async () => {
    const res = createRes("user-123");
    mockedCouponUsed.mockResolvedValueOnce(undefined as never);

    await couponSeen(asReq({}), asRes(res));

    expect(mockedCouponUsed).toHaveBeenCalledWith("user-123", undefined);
  });
});