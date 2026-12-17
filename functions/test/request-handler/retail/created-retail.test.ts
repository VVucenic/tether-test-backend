// functions/test/express/request-handler/retail/create-beckup.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  // Keys differ from values on purpose: the handler iterates the keys but
  // matches addresses against the values (the hook ids).
  WebhookNetworks: { ETH_MAINNET: "ethereum", POLYGON_MAINNET: "polygon" },
  webhookId: vi.fn(),
  updateWebhookAddresses: vi.fn(),
}));

vi.mock(import("../../../src/data/utility/webhook-networks"), () => ({
  WebhookNetworks: mocks.WebhookNetworks as never,
  webhookId: mocks.webhookId,
}));
vi.mock(import("../../../src/data/api/alchemy/update-webhook-addresses"), () => ({
  updateWebhookAddresses: mocks.updateWebhookAddresses,
}));

import { createdRetailHandler } from "../../../src/request-handler/retail/created-retail"; // <- adjust filename

const makeEvent = (data?: Record<string, unknown>) =>
  ({
    params: { retailorId: "retailer-1" },
    data: data === undefined ? undefined : { data: () => data },
  }) as never;

const sentRequests = () => mocks.updateWebhookAddresses.mock.calls.map((c) => c[0]);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.webhookId.mockImplementation((hookId: string) => `alchemy-${hookId}`);
  mocks.updateWebhookAddresses.mockReset();
  mocks.updateWebhookAddresses.mockResolvedValue(undefined);
});

describe("createdRetailHandler", () => {
  describe("early exits", () => {
    it("does nothing when the event has no snapshot", async () => {
      await createdRetailHandler(makeEvent(undefined));

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });

    it.each([
      ["missing", {}],
      ["undefined", { publicAddresses: undefined }],
      ["null", { publicAddresses: null }],
    ])("does nothing when publicAddresses is %s", async (_name, data) => {
      await createdRetailHandler(makeEvent(data));

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });
  });

  describe("grouping addresses by network", () => {
    it("adds each address to the webhook of its network", async () => {
      await createdRetailHandler(
        makeEvent({
          publicAddresses: [
            { network: "ethereum", address: "0xaaa" },
            { network: "polygon", address: "0xbbb" },
            { network: "ethereum", address: "0xccc" },
          ],
        })
      );

      expect(sentRequests()).toEqual([
        { alchemyId: "alchemy-ethereum", addAddresses: ["0xaaa", "0xccc"], removeAddresses: [] },
        { alchemyId: "alchemy-polygon", addAddresses: ["0xbbb"], removeAddresses: [] },
      ]);
    });

    it("resolves the alchemy webhook id from each hook id", async () => {
      await createdRetailHandler(
        makeEvent({ publicAddresses: [{ network: "ethereum", address: "0xaaa" }] })
      );

      expect(mocks.webhookId).toHaveBeenCalledWith("ethereum");
      expect(mocks.webhookId).toHaveBeenCalledWith("polygon");
    });

    it("never removes addresses", async () => {
      await createdRetailHandler(
        makeEvent({ publicAddresses: [{ network: "ethereum", address: "0xaaa" }] })
      );

      for (const request of sentRequests()) {
        expect(request.removeAddresses).toEqual([]);
      }
    });

    it("ignores addresses on networks that have no webhook", async () => {
      await createdRetailHandler(
        makeEvent({
          publicAddresses: [
            { network: "solana", address: "0xzzz" },
            { network: "ethereum", address: "0xaaa" },
          ],
        })
      );

      const allAdded = sentRequests().flatMap((r) => r.addAddresses);
      expect(allAdded).toEqual(["0xaaa"]);
    });

    it("matches networks by hook id (the enum value), not by the enum key", async () => {
      await createdRetailHandler(
        makeEvent({ publicAddresses: [{ network: "ETH_MAINNET", address: "0xaaa" }] })
      );

      expect(sentRequests().flatMap((r) => r.addAddresses)).toEqual([]);
    });
  });

  describe("calls to Alchemy", () => {
    it("sends one request per configured network, in order", async () => {
      await createdRetailHandler(
        makeEvent({ publicAddresses: [{ network: "polygon", address: "0xbbb" }] })
      );

      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(2);
      expect(sentRequests().map((r) => r.alchemyId)).toEqual([
        "alchemy-ethereum",
        "alchemy-polygon",
      ]);
    });

    it("currently also calls Alchemy for networks with no addresses", async () => {
      await createdRetailHandler(
        makeEvent({ publicAddresses: [{ network: "polygon", address: "0xbbb" }] })
      );

      expect(sentRequests()[0]).toEqual({
        alchemyId: "alchemy-ethereum",
        addAddresses: [],
        removeAddresses: [],
      });
    });

    it("currently calls Alchemy for every network even when the list is empty", async () => {
      await createdRetailHandler(makeEvent({ publicAddresses: [] }));

      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(2);
    });

    it("waits for each request to finish before sending the next", async () => {
      let finishFirst!: () => void;
      mocks.updateWebhookAddresses.mockImplementationOnce(
        () => new Promise<void>((resolve) => (finishFirst = resolve))
      );

      const done = createdRetailHandler(
        makeEvent({ publicAddresses: [{ network: "ethereum", address: "0xaaa" }] })
      );
      await vi.waitFor(() => expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(1));
      await Promise.resolve();
      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(1);

      finishFirst();
      await done;

      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(2);
    });
  });

  describe("failures", () => {
    it("rejects and skips the remaining networks when an update fails", async () => {
      const error = new Error("alchemy 500");
      mocks.updateWebhookAddresses.mockRejectedValueOnce(error);

      await expect(
        createdRetailHandler(
          makeEvent({
            publicAddresses: [
              { network: "ethereum", address: "0xaaa" },
              { network: "polygon", address: "0xbbb" },
            ],
          })
        )
      ).rejects.toBe(error);

      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(1);
    });

    it("rejects when an address entry is null", async () => {
      await expect(
        createdRetailHandler(makeEvent({ publicAddresses: [null] }))
      ).rejects.toThrow(TypeError);

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });
  });
});