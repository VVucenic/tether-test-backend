import type { Change, FirestoreEvent, QueryDocumentSnapshot } from "firebase-functions/firestore";
import { UserAddressData } from "../../data/model/user-created-data";
import { updateWebhookAddresses, UpdateWebhookAddressesRequest } from "../../data/api/alchemy/update-webhook-addresses";
import { webhookId, WebhookNetworks } from "../../data/utility/webhook-networks";

export async function updateRetailHandler(
    event: FirestoreEvent<Change<QueryDocumentSnapshot> | undefined, { retailorId: string }>,
): Promise<void> {

    const publicAddressesBefore: UserAddressData[] = event.data?.before?.data()?.publicAddresses ?? [];
    const publicAddressesAfter: UserAddressData[] = event.data?.after?.data()?.publicAddresses;

    console.log("before", publicAddressesBefore);
    console.log("after", publicAddressesAfter);
    if (!publicAddressesAfter) return;
    const added = publicAddressesAfter.filter((item: UserAddressData) => !publicAddressesBefore.some(old => old.address === item.address && old.network === item.network));
    const removed = publicAddressesBefore.filter((item: UserAddressData) => !publicAddressesAfter.some(after => after.address === item.address && after.network === item.network));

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
    for (let index = 0; index < added.length; index++) {
        const element = added[index];
        webhooks.get(element.network)?.addAddresses.push(element.address);
    }
    for (let index = 0; index < removed.length; index++) {
        const element = removed[index];
        webhooks.get(element.network)?.removeAddresses.push(element.address);
    }
    console.log("webhooks", webhooks);
    for (const key of webhooks.keys()) {
        console.log("key", key)
        await updateWebhookAddresses(webhooks.get(key)!);
    }
}