import { Browser, BrowserContext, Page } from "playwright";
export interface IHGSession {
    browser: Browser;
    context: BrowserContext;
    page: Page;
    isLoggedIn: boolean;
}
export declare function getBrowser(headless?: boolean): Promise<IHGSession>;
export declare function closeBrowser(): Promise<void>;
export declare function ihgLogin(email: string, password: string): Promise<{
    success: boolean;
    message: string;
}>;
export interface HotelSearchResult {
    hotelId: string;
    name: string;
    brand: string;
    address: string;
    city: string;
    country: string;
    starRating: number;
    reviewScore: number;
    lowestRate: number;
    currency: string;
    imageUrl: string;
    distance?: string;
}
export declare function searchHotels(params: {
    location: string;
    checkIn: string;
    checkOut: string;
    guests: number;
    brand?: string;
}): Promise<HotelSearchResult[]>;
export interface HotelDetails {
    hotelId: string;
    name: string;
    brand: string;
    address: string;
    phone: string;
    email: string;
    description: string;
    amenities: string[];
    checkInTime: string;
    checkOutTime: string;
    starRating: number;
    reviewScore: number;
    reviewCount: number;
    coordinates: {
        lat: number;
        lng: number;
    };
    images: string[];
    policies: string[];
}
export declare function getHotelDetails(hotelId: string): Promise<HotelDetails>;
export interface RoomRate {
    roomTypeCode: string;
    roomTypeName: string;
    ratePlanCode: string;
    ratePlanName: string;
    currency: string;
    totalRate: number;
    averageNightlyRate: number;
    taxes: number;
    isRefundable: boolean;
    includesBreakfast: boolean;
    pointsRequired: number;
    pointsEarned: number;
    availability: number;
    description: string;
}
export declare function getRoomRates(hotelId: string, checkIn: string, checkOut: string): Promise<RoomRate[]>;
export interface BookingResult {
    success: boolean;
    confirmationNumber?: string;
    hotelName?: string;
    checkIn?: string;
    checkOut?: string;
    roomType?: string;
    totalCost?: number;
    currency?: string;
    message: string;
}
export declare function bookRoom(params: {
    hotelId: string;
    roomType: string;
    checkIn: string;
    checkOut: string;
    guestInfo: {
        firstName: string;
        lastName: string;
        email: string;
        phone: string;
        cardNumber?: string;
        cardExpiry?: string;
        cardCvv?: string;
        specialRequests?: string;
    };
}): Promise<BookingResult>;
export interface Reservation {
    confirmationNumber: string;
    hotelName: string;
    hotelId: string;
    checkIn: string;
    checkOut: string;
    roomType: string;
    status: string;
    totalCost: number;
    currency: string;
    guests: number;
}
export declare function getReservations(): Promise<Reservation[]>;
export interface ReservationDetails extends Reservation {
    guestName: string;
    email: string;
    phone: string;
    specialRequests: string;
    amenities: string[];
    policies: string[];
    modifiable: boolean;
    cancellable: boolean;
    cancellationDeadline: string;
}
export declare function getReservationDetails(confirmationNumber: string): Promise<ReservationDetails>;
export declare function cancelReservation(confirmationNumber: string): Promise<{
    success: boolean;
    message: string;
}>;
export declare function modifyReservation(confirmationNumber: string, changes: {
    checkIn?: string;
    checkOut?: string;
    guests?: number;
    roomType?: string;
    specialRequests?: string;
}): Promise<{
    success: boolean;
    confirmationNumber?: string;
    message: string;
}>;
export interface RewardsBalance {
    memberNumber: string;
    memberName: string;
    tier: string;
    pointsBalance: number;
    pointsExpiring: number;
    expirationDate: string;
    nightsToNextTier: number;
    pointsValue: number;
}
export declare function getRewardsBalance(): Promise<RewardsBalance>;
export interface RewardsTransaction {
    date: string;
    description: string;
    type: "earned" | "redeemed" | "adjusted" | "expired";
    points: number;
    balance: number;
    hotelName?: string;
    confirmationNumber?: string;
}
export declare function getRewardsHistory(): Promise<RewardsTransaction[]>;
export declare function redeemPoints(params: {
    hotelId: string;
    checkIn: string;
    checkOut: string;
}): Promise<{
    success: boolean;
    pointsRequired: number;
    message: string;
    availableRewards?: string[];
}>;
//# sourceMappingURL=browser.d.ts.map