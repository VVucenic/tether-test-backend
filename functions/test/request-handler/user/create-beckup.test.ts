// functions/test/express/request-handler/user/create-backup.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";

vi.mock(import("../../../src/data/database/user"), () => ({
  storeBackupData: vi.fn(),
}));

import { storeBackupData } from "../../../src/data/database/user";
import { createUserBackupHandler } from "../../../src/request-handler/user/create-backup";

const mockedStoreBackupData = vi.mocked(storeBackupData);

const createRes = (userId: string | undefined = "user-123") => {
  const res = {
    locals: { userId },
    status: vi.fn(),
    json: vi.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

const asReq = (body: unknown) => ({ body }) as unknown as Request;
const asRes = (res: ReturnType<typeof createRes>) => res as unknown as Response;

describe("createUserBackupHandler", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("stores the backup under the authenticated user id and returns 200", async () => {
    const body = { encryptedSeed: "abc", version: 1 };
    const res = createRes("user-123");
    mockedStoreBackupData.mockResolvedValueOnce(undefined as never);

    await createUserBackupHandler(asReq(body), asRes(res));

    expect(mockedStoreBackupData).toHaveBeenCalledTimes(1);
    expect(mockedStoreBackupData).toHaveBeenCalledWith("user-123", body);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      message: "User data stored successfully",
    });
  });

  it("returns 500 when storing fails", async () => {
    const res = createRes();
    mockedStoreBackupData.mockRejectedValueOnce(new Error("firestore down"));

    await createUserBackupHandler(asReq({ encryptedSeed: "abc" }), asRes(res));

    expect(res.status).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ message: "Internal server error" });
  });

  it("does not leak the error message in the 500 response", async () => {
    const res = createRes();
    mockedStoreBackupData.mockRejectedValueOnce(new Error("secret internal detail"));

    await createUserBackupHandler(asReq({}), asRes(res));

    expect(JSON.stringify(res.json.mock.calls)).not.toContain("secret internal detail");
  });

  it("logs the error when storing fails", async () => {
    const res = createRes();
    const error = new Error("boom");
    mockedStoreBackupData.mockRejectedValueOnce(error);

    await createUserBackupHandler(asReq({}), asRes(res));

    expect(console.error).toHaveBeenCalledWith(
      "Error storing user data:",
      error
    );
  });

  it("does not send a success response when storing fails", async () => {
    const res = createRes();
    mockedStoreBackupData.mockRejectedValueOnce(new Error("boom"));

    await createUserBackupHandler(asReq({}), asRes(res));

    expect(res.status).not.toHaveBeenCalledWith(200);
  });
});