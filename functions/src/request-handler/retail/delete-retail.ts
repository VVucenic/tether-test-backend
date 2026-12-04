import type { FirestoreEvent, QueryDocumentSnapshot } from "firebase-functions/firestore";
import { UserAddressData } from "../../data/model/user-created-data";
import { updateWebhookAddresses, UpdateWebhookAddressesRequest } from "../../data/api/alchemy/update-webhook-addresses";
import { webhookId, WebhookNetworks } from "../../data/utility/webhook-networks";

export async function deleteRetailHandler(
    event: FirestoreEvent<QueryDocumentSnapshot | undefined, { retailorId: string }>,
): Promise<void> {

    const retailerAddresses: UserAddressData[] = event.data?.data()?.publicAddresses;
    console.log("Removing items", retailerAddresses);

    if (!retailerAddresses) return;

    const webhooks = new Map<string, UpdateWebhookAddressesRequest>(Object.keys(WebhookNetworks).map((network: string) => {
        const hookId = WebhookNetworks[network as keyof typeof WebhookNetworks];
        const alchemyId = webhookId(hookId)
        return [
            hookId,
            {
                alchemyId,
                addAddresses: [],
                removeAddresses: []
            }
        ];
    }));

    if(!webhooks) return;
    for (let index = 0; index < retailerAddresses.length; index++) {
        const element = retailerAddresses[index];
        webhooks.get(element.network)?.removeAddresses.push(element.address);
    }
    console.log("webhooks", webhooks);
    for (const key of webhooks.keys()) {
        console.log("key", key)
        await updateWebhookAddresses(webhooks.get(key)!);
    }
}