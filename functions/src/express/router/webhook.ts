import express from "express";
import { retailerEthereumAddressHandler } from "../../request-handler/user/retailer-address";

const router = express.Router();

router.post(
    "/retailerEthereumAddress",
    retailerEthereumAddressHandler
);

export default router;