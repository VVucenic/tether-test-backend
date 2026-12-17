import {Request, Response} from "express";
import {findUserByAddress} from "../../data/database/user";
import {crateCoupon} from "../../service/create-coupon";
import {getSupportedTokens} from "../../data/database/supported-tokens";

export async function retailerEthereumAddressHandler(req: Request, res: Response): Promise<void> {
  console.log("Received retailer address request:",);
  console.dir(req.body, {depth: null, colors: true});
  const activity = req.body.event.activity[0];
  const contract = activity.rawContract;
  if (!contract) {
    console.log("Unable to confirm contract");
    res.status(400).send();
    return;
  }

  const supportedTokens = await getSupportedTokens();
  const token = supportedTokens.find((token) => token.address === contract.address);
  if (!token) {
    console.log(`Token is not not supported by our coupon program: ${contract.address}`);
    res.status(400).send();
    return;
  }

  const fromAddress = `${activity.fromAddress}`;
  const txHash = activity.hash;
  const user = await findUserByAddress("ethereum", fromAddress);
  if (!user) {
    console.log("Payment not from our user");
    res.status(400).send();
    return;
  }
  const value = activity.value;
  if (!value) {
    console.log("Value of transaction was not defined");
    res.status(400).send();
    return;
  }
  const couponValue = value * (token.percentage / 100);
  console.log(`Creating coupon with value: ${couponValue}`);
  await crateCoupon(user.id, `${couponValue}`, txHash);
  res.status(200).send();
}
