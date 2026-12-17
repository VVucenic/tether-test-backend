// functions/test/express/request-handler/user/retailer-address.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";

vi.mock(import("../../../src/data/database/user"), () => ({
  findUserByAddress: vi.fn(),
}));
vi.mock(import("../../../src/service/create-coupon"), () => ({
  crateCoupon: vi.fn(),
}));
vi.mock(import("../../../src/data/database/supported-tokens"), () => ({
  getSupportedTokens: vi.fn(),
}));

import { findUserByAddress } from "../../../src/data/database/user";
import { crateCoupon } from "../../../src/service/create-coupon";
import { getSupportedTokens } from "../../../src/data/database/supported-tokens";
import { retailerEthereumAddressHandler } from "../../../src/request-handler/retail/retailer-ether-address-trigger";

const mockedFindUserByAddress = vi.mocked(findUserByAddress);
const mockedCrateCoupon = vi.mocked(crateCoupon);
const mockedGetSupportedTokens = vi.mocked(getSupportedTokens);

const TOKEN_ADDRESS = "0xtoken";
const FROM_ADDRESS = "0xfrom";
const TX_HASH = "0xhash";

const buildBody = (activityOverrides: Record<string, unknown> = {}) => ({
  event: {
    activity: [
      {
        fromAddress: FROM_ADDRESS,
        hash: TX_HASH,
        value: 100,
        rawContract: { address: TOKEN_ADDRESS },
        ...activityOverrides,
      },
    ],
  },
});

const createRes = () => {
  const res = { status: vi.fn(), send: vi.fn() };
  res.status.mockReturnValue(res);
  res.send.mockReturnValue(res);
  return res;
};

const asReq = (body: unknown) => ({ body }) as unknown as Request;
const asRes = (res: ReturnType<typeof createRes>) => res as unknown as Response;

describe("retailerEthereumAddressHandler", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "dir").mockImplementation(() => {});

    // Default: everything valid. Individual tests override one piece.
    mockedGetSupportedTokens.mockResolvedValue([
      { address: TOKEN_ADDRESS, percentage: 5 },
    ] as never);
    mockedFindUserByAddress.mockResolvedValue({ id: "user-1" } as never);
    mockedCrateCoupon.mockResolvedValue(undefined as never);
  });

  describe("happy path", () => {
    it("creates a coupon worth the token percentage of the value and returns 200", async () => {
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody({ value: 100 })), asRes(res));

      expect(mockedFindUserByAddress).toHaveBeenCalledWith("ethereum", FROM_ADDRESS);
      expect(mockedCrateCoupon).toHaveBeenCalledTimes(1);
      expect(mockedCrateCoupon).toHaveBeenCalledWith("user-1", "5", TX_HASH);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledTimes(1);
    });

    it("uses the percentage of the matching token", async () => {
      mockedGetSupportedTokens.mockResolvedValue([
        { address: "0xother", percentage: 50 },
        { address: TOKEN_ADDRESS, percentage: 10 },
      ] as never);
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody({ value: 200 })), asRes(res));

      expect(mockedCrateCoupon).toHaveBeenCalledWith("user-1", "20", TX_HASH);
    });

    it("only processes the first activity entry", async () => {
      const body = buildBody();
      body.event.activity.push({
        fromAddress: "0xsecond",
        hash: "0xhash2",
        value: 999,
        rawContract: { address: TOKEN_ADDRESS },
      });
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(body), asRes(res));

      expect(mockedCrateCoupon).toHaveBeenCalledTimes(1);
      expect(mockedCrateCoupon).toHaveBeenCalledWith("user-1", "5", TX_HASH);
    });
  });

  describe("rejections (400, no coupon)", () => {
    it("rejects when rawContract is missing", async () => {
      const res = createRes();

      await retailerEthereumAddressHandler(
        asReq(buildBody({ rawContract: undefined })),
        asRes(res)
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.send).toHaveBeenCalledTimes(1);
      expect(mockedGetSupportedTokens).not.toHaveBeenCalled();
      expect(mockedCrateCoupon).not.toHaveBeenCalled();
    });

    it("rejects when the token is not supported", async () => {
      mockedGetSupportedTokens.mockResolvedValue([
        { address: "0xother", percentage: 5 },
      ] as never);
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody()), asRes(res));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedFindUserByAddress).not.toHaveBeenCalled();
      expect(mockedCrateCoupon).not.toHaveBeenCalled();
    });

    it("rejects when no tokens are supported at all", async () => {
      mockedGetSupportedTokens.mockResolvedValue([] as never);
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody()), asRes(res));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedCrateCoupon).not.toHaveBeenCalled();
    });

    it("rejects when the sender is not one of our users", async () => {
      mockedFindUserByAddress.mockResolvedValue(null as never);
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody()), asRes(res));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedCrateCoupon).not.toHaveBeenCalled();
    });

    it.each([undefined, null, 0])("rejects when value is %s", async (value) => {
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody({ value })), asRes(res));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedCrateCoupon).not.toHaveBeenCalled();
    });

    it("sends exactly one response on every rejection path", async () => {
      mockedFindUserByAddress.mockResolvedValue(null as never);
      const res = createRes();

      await retailerEthereumAddressHandler(asReq(buildBody()), asRes(res));

      expect(res.status).toHaveBeenCalledTimes(1);
      expect(res.send).toHaveBeenCalledTimes(1);
    });
  });

  describe("current behavior worth knowing about", () => {
    it("matches token addresses case-sensitively", async () => {
      const res = createRes();

      await retailerEthereumAddressHandler(
        asReq(buildBody({ rawContract: { address: TOKEN_ADDRESS.toUpperCase() } })),
        asRes(res)
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedCrateCoupon).not.toHaveBeenCalled();
    });

    it("rejects (throws) on a malformed webhook body", async () => {
      const res = createRes();

      await expect(
        retailerEthereumAddressHandler(asReq({}), asRes(res))
      ).rejects.toThrow(TypeError);

      expect(res.send).not.toHaveBeenCalled();
    });

    it("rejects (throws) when the activity list is empty", async () => {
      const res = createRes();

      await expect(
        retailerEthereumAddressHandler(asReq({ event: { activity: [] } }), asRes(res))
      ).rejects.toThrow(TypeError);
    });

    it("propagates errors from coupon creation without responding", async () => {
      const error = new Error("db write failed");
      mockedCrateCoupon.mockRejectedValueOnce(error);
      const res = createRes();

      await expect(
        retailerEthereumAddressHandler(asReq(buildBody()), asRes(res))
      ).rejects.toBe(error);

      expect(res.send).not.toHaveBeenCalled();
    });
  });
});