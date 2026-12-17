// functions/test/express/request-handler/retail/update-beckup.test.ts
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

import { updateRetailHandler } from "../../../src/request-handler/retail/update-retail"; // <- adjust filename

type Doc = Record<string, unknown> | undefined;
type Address = { network: string; address: string };

const snap = (data: Doc) => ({ data: () => data });
const withAddresses = (list: (Address | null)[] | null | undefined) => ({ publicAddresses: list });

const makeEvent = (before: Doc, after: Doc) =>
  ({
    params: { retailorId: "retailer-1" },
    data: { before: snap(before), after: snap(after) },
  }) as never;

const sentRequests = () => mocks.updateWebhookAddresses.mock.calls.map((c) => c[0]);
const requestFor = (alchemyId: string) => sentRequests().find((r) => r.alchemyId === alchemyId);

const ETH = (address: string): Address => ({ network: "ethereum", address });
const POLY = (address: string): Address => ({ network: "polygon", address });

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.webhookId.mockImplementation((hookId: string) => `alchemy-${hookId}`);
  mocks.updateWebhookAddresses.mockReset();
  mocks.updateWebhookAddresses.mockResolvedValue(undefined);
});

describe("updateRetailHandler", () => {
  describe("early exits", () => {
    it("does nothing when the event has no data", async () => {
      await updateRetailHandler({ params: { retailorId: "r" }, data: undefined } as never);

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });

    it.each([
      ["has no data", undefined],
      ["has no publicAddresses", {}],
      ["has null publicAddresses", withAddresses(null)],
    ])("does nothing when the updated document %s", async (_name, after) => {
      await updateRetailHandler(makeEvent(withAddresses([ETH("0xold")]), after));

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });

    it("currently never unsubscribes old addresses when the publicAddresses field is deleted", async () => {
      await updateRetailHandler(makeEvent(withAddresses([ETH("0xold")]), {}));

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });
  });

  describe("diffing before and after", () => {
    it("adds new addresses and removes dropped ones on the same network", async () => {
      await updateRetailHandler(
        makeEvent(withAddresses([ETH("0xold"), ETH("0xkeep")]), withAddresses([ETH("0xkeep"), ETH("0xnew")]))
      );

      expect(requestFor("alchemy-ethereum")).toEqual({
        alchemyId: "alchemy-ethereum",
        addAddresses: ["0xnew"],
        removeAddresses: ["0xold"],
      });
    });

    it("does not touch addresses that are unchanged", async () => {
      await updateRetailHandler(
        makeEvent(withAddresses([ETH("0xkeep"), POLY("0xkeep2")]), withAddresses([ETH("0xkeep"), POLY("0xkeep2")]))
      );

      for (const request of sentRequests()) {
        expect(request.addAddresses).toEqual([]);
        expect(request.removeAddresses).toEqual([]);
      }
    });

    it("only adds when there were no addresses before (before has no data)", async () => {
      await updateRetailHandler(makeEvent(undefined, withAddresses([ETH("0xaaa"), POLY("0xbbb")])));

      expect(requestFor("alchemy-ethereum")).toMatchObject({ addAddresses: ["0xaaa"], removeAddresses: [] });
      expect(requestFor("alchemy-polygon")).toMatchObject({ addAddresses: ["0xbbb"], removeAddresses: [] });
    });

    it("treats null publicAddresses before as empty", async () => {
      await updateRetailHandler(makeEvent(withAddresses(null), withAddresses([ETH("0xaaa")])));

      expect(requestFor("alchemy-ethereum")).toMatchObject({ addAddresses: ["0xaaa"] });
    });

    it("only removes when the new list is empty", async () => {
      await updateRetailHandler(makeEvent(withAddresses([ETH("0xaaa"), POLY("0xbbb")]), withAddresses([])));

      expect(requestFor("alchemy-ethereum")).toMatchObject({ addAddresses: [], removeAddresses: ["0xaaa"] });
      expect(requestFor("alchemy-polygon")).toMatchObject({ addAddresses: [], removeAddresses: ["0xbbb"] });
    });

    it("handles changes on several networks at once", async () => {
      await updateRetailHandler(
        makeEvent(
          withAddresses([ETH("0xeth-old"), POLY("0xpoly-keep")]),
          withAddresses([POLY("0xpoly-keep"), POLY("0xpoly-new"), ETH("0xeth-new")])
        )
      );

      expect(requestFor("alchemy-ethereum")).toMatchObject({
        addAddresses: ["0xeth-new"],
        removeAddresses: ["0xeth-old"],
      });
      expect(requestFor("alchemy-polygon")).toMatchObject({
        addAddresses: ["0xpoly-new"],
        removeAddresses: [],
      });
    });

    it("moves an address that changed network: removed from the old, added to the new", async () => {
      await updateRetailHandler(makeEvent(withAddresses([ETH("0xsame")]), withAddresses([POLY("0xsame")])));

      expect(requestFor("alchemy-ethereum")).toMatchObject({ addAddresses: [], removeAddresses: ["0xsame"] });
      expect(requestFor("alchemy-polygon")).toMatchObject({ addAddresses: ["0xsame"], removeAddresses: [] });
    });

    it("currently compares addresses case-sensitively, so a case change is a remove plus an add", async () => {
      await updateRetailHandler(makeEvent(withAddresses([ETH("0xAbC")]), withAddresses([ETH("0xabc")])));

      expect(requestFor("alchemy-ethereum")).toMatchObject({
        addAddresses: ["0xabc"],
        removeAddresses: ["0xAbC"],
      });
    });

    it("ignores added and removed addresses on networks that have no webhook", async () => {
      await updateRetailHandler(
        makeEvent(
          withAddresses([{ network: "solana", address: "0xold" }]),
          withAddresses([{ network: "solana", address: "0xnew" }])
        )
      );

      expect(sentRequests().flatMap((r) => [...r.addAddresses, ...r.removeAddresses])).toEqual([]);
    });
  });

  describe("calls to Alchemy", () => {
    it("resolves the alchemy webhook id from each hook id", async () => {
      await updateRetailHandler(makeEvent(withAddresses([]), withAddresses([ETH("0xaaa")])));

      expect(mocks.webhookId).toHaveBeenCalledWith("ethereum");
      expect(mocks.webhookId).toHaveBeenCalledWith("polygon");
    });

    it("sends one request per configured network, in order", async () => {
      await updateRetailHandler(makeEvent(withAddresses([]), withAddresses([POLY("0xbbb")])));

      expect(sentRequests().map((r) => r.alchemyId)).toEqual(["alchemy-ethereum", "alchemy-polygon"]);
    });

    it("currently calls Alchemy for every network even when nothing changed", async () => {
      await updateRetailHandler(makeEvent(withAddresses([ETH("0xaaa")]), withAddresses([ETH("0xaaa")])));

      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(2);
    });

    it("waits for each request to finish before sending the next", async () => {
      let finishFirst!: () => void;
      mocks.updateWebhookAddresses.mockImplementationOnce(
        () => new Promise<void>((resolve) => (finishFirst = resolve))
      );

      const done = updateRetailHandler(makeEvent(withAddresses([]), withAddresses([ETH("0xaaa")])));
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
        updateRetailHandler(makeEvent(withAddresses([]), withAddresses([ETH("0xaaa"), POLY("0xbbb")])))
      ).rejects.toBe(error);

      expect(mocks.updateWebhookAddresses).toHaveBeenCalledTimes(1);
    });

    it("rejects when an address entry is null", async () => {
      await expect(
        updateRetailHandler(makeEvent(withAddresses([]), withAddresses([null])))
      ).rejects.toThrow(TypeError);

      expect(mocks.updateWebhookAddresses).not.toHaveBeenCalled();
    });
  });
});