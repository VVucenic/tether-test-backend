import config from "../../config";

export enum WebhookNetworks {
    ETHEREUM = "ethereum"
};

export function webhookId(network: WebhookNetworks) : string | undefined {
    switch(network) {
        case WebhookNetworks.ETHEREUM:
            return config.ALCHEMY.ETHEREUM_WEBHOOK;
        default:
            return;
    }
}