// functions/test/data/api/alchemy/update-webhook-addresses.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  config: {
    ALCHEMY: {
      API_URL: "https://alchemy.example/api",
      AUTH_TOKEN: "secret-alchemy-token",
    },
  },
}));

vi.mock("gaxios", () => ({ request: mocks.request }));
vi.mock(import("../../../../src/config"), () => ({
  default: mocks.config as never,
}));

import { updateWebhookAddresses } from "../../../../src/data/api/alchemy/update-webhook-addresses";

const sentOptions = () => mocks.request.mock.calls[0][0];
const sentBody = () => JSON.parse(sentOptions().body);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.request.mockReset();
  mocks.request.mockResolvedValue({ status: 200, data: {} });
  mocks.config.ALCHEMY.API_URL = "https://alchemy.example/api";
  mocks.config.ALCHEMY.AUTH_TOKEN = "secret-alchemy-token";
});

describe("updateWebhookAddresses", () => {
  describe("request", () => {
    it("PATCHes the update-webhook-addresses endpoint with the auth token", async () => {
      await updateWebhookAddresses({
        alchemyId: "wh_123",
        addAddresses: ["0xaaa"],
        removeAddresses: ["0xbbb"],
      });

      expect(mocks.request).toHaveBeenCalledTimes(1);
      expect(sentOptions().url).toBe("https://alchemy.example/api/update-webhook-addresses");
      expect(sentOptions().method).toBe("PATCH");
      expect(sentOptions().headers).toEqual({
        "Content-Type": "application/json",
        "X-Alchemy-Token": "secret-alchemy-token",
      });
    });

    it("sends the webhook id and address lists in Alchemy's snake_case format", async () => {
      await updateWebhookAddresses({
        alchemyId: "wh_123",
        addAddresses: ["0xaaa", "0xccc"],
        removeAddresses: ["0xbbb"],
      });

      expect(sentBody()).toEqual({
        webhook_id: "wh_123",
        addresses_to_add: ["0xaaa", "0xccc"],
        addresses_to_remove: ["0xbbb"],
      });
    });

    it("sends a JSON string body", async () => {
      await updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: [], removeAddresses: [] });

      expect(typeof sentOptions().body).toBe("string");
    });

    it("reads the URL and token from config at call time", async () => {
      mocks.config.ALCHEMY.API_URL = "https://other.example";
      mocks.config.ALCHEMY.AUTH_TOKEN = "rotated-token";

      await updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: [], removeAddresses: [] });

      expect(sentOptions().url).toBe("https://other.example/update-webhook-addresses");
      expect(sentOptions().headers["X-Alchemy-Token"]).toBe("rotated-token");
    });

    it("currently sends the request even when both lists are empty", async () => {
      await updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: [], removeAddresses: [] });

      expect(mocks.request).toHaveBeenCalledTimes(1);
      expect(sentBody()).toMatchObject({ addresses_to_add: [], addresses_to_remove: [] });
    });

    it("resolves with undefined", async () => {
      await expect(
        updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: ["0xaaa"], removeAddresses: [] })
      ).resolves.toBeUndefined();
    });
  });

  describe("missing webhook id", () => {
    it.each([
      ["undefined", undefined],
      ["an empty string", ""],
    ])("silently does nothing when alchemyId is %s", async (_name, alchemyId) => {
      await updateWebhookAddresses({ alchemyId, addAddresses: ["0xaaa"], removeAddresses: [] });

      expect(mocks.request).not.toHaveBeenCalled();
    });
  });

  describe("failures", () => {
    it("propagates request errors (gaxios rejects on non-2xx responses)", async () => {
      const error = Object.assign(new Error("Request failed with status code 401"), { status: 401 });
      mocks.request.mockRejectedValueOnce(error);

      await expect(
        updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: ["0xaaa"], removeAddresses: [] })
      ).rejects.toBe(error);
    });

    it("propagates network errors", async () => {
      mocks.request.mockRejectedValueOnce(new Error("ECONNRESET"));

      await expect(
        updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: [], removeAddresses: ["0xbbb"] })
      ).rejects.toThrow("ECONNRESET");
    });
  });

  describe("logging", () => {
    it("does not log the Alchemy auth token", async () => {
      await updateWebhookAddresses({ alchemyId: "wh_123", addAddresses: ["0xaaa"], removeAddresses: [] });

      expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("secret-alchemy-token");
    });
  });
});