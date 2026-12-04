import express from "express";
import { createUserDataHandler } from "../../request-handler/user/create-user-data";
import { parseUserAuthentication } from "../utils/auth";

const router = express.Router();

router.post(
    "/createUserData",
    parseUserAuthentication,
    createUserDataHandler
);

export default router;