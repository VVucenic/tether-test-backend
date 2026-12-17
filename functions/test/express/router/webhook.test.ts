// functions/test/router/retailer-router.test.ts
import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";

const mocks = vi.hoisted(() => ({
    retailerEthereumAddressHandler: vi.fn( async (req: any, res: any) => {
        res.status(200).json({ handler: "retailerEthereumAddress", body: req.body });
    }),
}));

vi.mock(import("../../../src/request-handler/retail/retailer-ether-address-trigger"), () => ({
    retailerEthereumAddressHandler: mocks.retailerEthereumAddressHandler,
}));

import router from "../../../src/express/router/webhook";

const buildApp = () => {
    const app = express();
    app.use(express.json());
    app.use(router);
    return app;
};

describe("retailer router", () => {
    it("POST /retailerEthereumAddress calls the handler with the body", async () => {
        const payload = { address: "0xabc" };

        const res = await request(buildApp())
            .post("/retailerEthereumAddress")
            .send(payload);

        expect(res.status).toBe(200);
        expect(res.body.handler).toBe("retailerEthereumAddress");
        expect(res.body.body).toEqual(payload);
        expect(mocks.retailerEthereumAddressHandler).toHaveBeenCalledTimes(1);
    });

    it("does not require authentication", async () => {
        // No Authorization header is sent, and the route still reaches the handler.
        const res = await request(buildApp()).post("/retailerEthereumAddress");

        expect(res.status).toBe(200);
    });

    it.each(["get", "put", "delete"] as const)(
        "returns 404 for %s on /retailerEthereumAddress",
        async (method) => {
            const res = await request(buildApp())[method]("/retailerEthereumAddress");

            expect(res.status).toBe(404);
        }
    );

    it("returns 404 for unknown paths", async () => {
        const res = await request(buildApp()).post("/nope");

        expect(res.status).toBe(404);
    });
});