import express from "express";
import {createUserDataHandler} from "../../request-handler/user/create-user-data";
import {parseUserAuthentication} from "../utils/auth";
import {couponSeen, getUserCouponsHandler} from "../../request-handler/user/user-coupons";
import { createUserBackupHandler } from "../../request-handler/user/create-backup";

const router = express.Router();

router.post(
  "/createUserData",
  parseUserAuthentication,
  createUserDataHandler
);

router.post(
  "/createBackup",
  parseUserAuthentication,
  createUserBackupHandler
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
