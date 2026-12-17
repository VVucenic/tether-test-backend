import express from "express";
import { retailerEthereumAddressHandler } from "../../request-handler/retail/retailer-ether-address-trigger";

const router = express.Router();

router.post(
  "/retailerEthereumAddress",
  retailerEthereumAddressHandler
);

export default router;
