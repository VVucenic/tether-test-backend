import express from "express";
import { retailerAddressHandler } from "../../request-handler/user/retailer-address";

const router = express.Router();

router.post(
    "/retailerAddress",
    retailerAddressHandler
);

export default router;