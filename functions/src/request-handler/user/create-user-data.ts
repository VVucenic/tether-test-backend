import { Request, Response } from "express";
import { UserCreatedData } from "../../data/model/user-created-data";
import { storeUserData } from "../../data/database/user";

export async function createUserDataHandler(req: Request, res: Response): Promise<void> {
    const userData = req.body as UserCreatedData;
    const userId = res.locals.userId;

    try {
        await storeUserData(userId, userData);
        res.status(200).json({ message: "User data stored successfully" });
    } catch (error) {
        console.error("Error storing user data:", error);
        res.status(500).json({ message: "Internal server error" });
    }
}