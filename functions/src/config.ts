


const config = {
    ALCHEMY: {
        API_URL: process.env.APP_ALCHEMY_API_URL,
        API_KEY: process.env.APP_ALCHEMY_API_KEY,
        AUTH_TOKEN: process.env.APP_ALCHEMY_AUTH_TOKEN,
        ETHEREUM_WEBHOOK: process.env.APP_ALCHEMY_ETHEREUM_WEBHOOK,
    },
    RPC: {
        ETH_URL: process.env.APP_ALCHEMY_ETHEREUM_RPC_URL
    },
    COUPON: {
        CONTRACT: process.env.APP_COUPON_CONTRACT
    },
    ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    SECRET: {
        SEED_KEY: process.env.APP_SECRET_SEED_KEY,
    },
};

export default config;