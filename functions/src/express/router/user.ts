import express from "express";
import { createUserDataHandler } from "../../request-handler/user/create-user-data";
import { parseUserAuthentication } from "../utils/auth";
import { couponSeen, getUserCouponsHandler } from "../../request-handler/user/user-coupons";

const router = express.Router();

router.post(
    "/createUserData",
    parseUserAuthentication,
    createUserDataHandler
);

router.get(
    "/coupons",
    parseUserAuthentication,
    getUserCouponsHandler,
);

router.put(
    "/coupon",
    parseUserAuthentication,
    couponSeen,
);

export default router;