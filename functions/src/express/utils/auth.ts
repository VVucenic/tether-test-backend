import { NextFunction, Request, Response } from "express";
import { getAuth } from "firebase-admin/auth";


export async function parseUserAuthentication(req: Request, res: Response, next: NextFunction) {
    console.log("parseUserAuthentication called");
    const authHeader = req.headers.authorization;
    if (!authHeader) {
        res.status(401).json({ error: "No authorization header provided" });
        return;
    }
    const idToken = authHeader.split("Bearer ")[1];

    try {
        const decodedToken = await getAuth().verifyIdToken(idToken);
        res.locals.userId =  decodedToken.uid;
        next();
    } catch (error) {
        res.status(401).json({ error: "Invalid authorization token" });
    }
}