export interface UserCreatedData {
    publicAddresses: UserAddressData[]
}

export interface UserAddressData {
    network: string,
    address: string
}
