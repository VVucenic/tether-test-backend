import { Request, Response } from "express";
import { couponUsed, getUserCoupons } from "../../data/database/coupon";

export async function getUserCouponsHandler(req: Request, res: Response): Promise<void> {

    const userId = res.locals.userId;
    const coupons = await getUserCoupons(userId);

    res.status(200).send(coupons);
}

export async function couponSeen(req: Request, res: Response): Promise<void> {
    
    const userId = res.locals.userId;
    const coupon = await couponUsed(userId, req.body.coupon);

    res.status(200).send(coupon);
}