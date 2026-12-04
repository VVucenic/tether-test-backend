import { Request, Response } from "express";

export async function retailerAddressHandler(req: Request, res: Response): Promise<void> {
    console.log("Received retailer address request:", req.body);
    res.status(200).send({ message: "Retailer address received successfully" });
}