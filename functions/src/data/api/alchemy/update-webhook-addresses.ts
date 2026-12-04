
import { request } from "gaxios";
import config from '../../../config';

export async function updateWebhookAddresses(requestData: UpdateWebhookAddressesRequest): Promise<void> {
    console.log("requestData: ", requestData)
    if(!requestData.alchemyId) return;
    await request({
        url: `${config.ALCHEMY.API_URL}/update-webhook-addresses`,
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
            "X-Alchemy-Token": config.ALCHEMY.AUTH_TOKEN,
        },
        body: JSON.stringify({
            webhook_id: requestData.alchemyId,
            addresses_to_add: requestData.addAddresses,
            addresses_to_remove: requestData.removeAddresses,
        }),
    });
}

export type UpdateWebhookAddressesRequest = {
    alchemyId: string | undefined;
    addAddresses: string[];
    removeAddresses: string[];
};