
import type { FirestoreEvent, QueryDocumentSnapshot } from "firebase-functions/firestore";
import { webhookId, WebhookNetworks } from "../../data/utility/webhook-networks";
import { updateWebhookAddresses, UpdateWebhookAddressesRequest } from "../../data/api/alchemy/update-webhook-addresses";

export async function createdRetailHandler(
    event: FirestoreEvent<QueryDocumentSnapshot | undefined, { retailorId: string }>,
): Promise<void> {
    const snapshot = event.data;
    if (!snapshot) return;

    const data = snapshot.data();
    if (!data.publicAddresses) return;
    console.log("public addresses: ", data.publicAddresses);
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
    for (let index = 0; index < data.publicAddresses.length; index++) {
        const element = data.publicAddresses[index];
        webhooks.get(element.network)?.addAddresses.push(element.address);
    }
    console.log("webhooks", webhooks)
    for (const key of webhooks.keys()) {
        console.log("key", key)
        await updateWebhookAddresses(webhooks.get(key)!);
    }
}