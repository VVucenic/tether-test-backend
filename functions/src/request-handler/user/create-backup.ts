import { Request, Response } from "express";
import { UserBackupData } from "../../data/model/user-backup";
import { storeBackupData } from "../../data/database/user";

export async function createUserBackupHandler(
  req: Request, 
  res: Response
): Promise<void> {
  const userData = req.body as UserBackupData;
  const userId = res.locals.userId;

  try {
    await storeBackupData(userId, userData);
    res.status(200).json({ message: "User data stored successfully" });
  } catch (error) {
    console.error("Error storing user data:", error);
    res.status(500).json({ message: "Internal server error" });
  }
}