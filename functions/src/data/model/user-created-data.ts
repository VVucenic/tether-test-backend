export interface UserCreatedData {
    encryptedSeed?: string;
    publicAddresses: UserAddressData[]
}

export interface UserAddressData {
    network: string,
    address: string
}
