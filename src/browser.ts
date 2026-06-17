import { Browser, BrowserContext, Page, chromium } from "playwright";

export interface IHGSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  isLoggedIn: boolean;
}

const IHG_BASE_URL = "https://www.ihg.com";
const IHG_LOGIN_URL = `${IHG_BASE_URL}/hotels/us/en/reservation/roomsearch`;

let sessionCache: IHGSession | null = null;

export async function getBrowser(headless = true): Promise<IHGSession> {
  if (sessionCache && sessionCache.isLoggedIn) {
    try {
      // Check if session is still alive
      await sessionCache.page.title();
      return sessionCache;
    } catch {
      sessionCache = null;
    }
  }

  const browser = await chromium.launch({
    headless,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
    ],
  });

  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
    timezoneId: "America/New_York",
  });

  // Block unnecessary resources for speed
  await context.route("**/*.{png,jpg,jpeg,gif,svg,ico,woff,woff2,ttf}", (route) =>
    route.abort()
  );

  const page = await context.newPage();

  sessionCache = { browser, context, page, isLoggedIn: false };
  return sessionCache;
}

export async function closeBrowser(): Promise<void> {
  if (sessionCache) {
    await sessionCache.browser.close();
    sessionCache = null;
  }
}

export async function ihgLogin(email: string, password: string): Promise<{ success: boolean; message: string }> {
  const session = await getBrowser();
  const { page } = session;

  try {
    await page.goto(`${IHG_BASE_URL}/hotels/us/en/reservation/roomsearch`, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    // Accept cookies if prompted
    try {
      const cookieBtn = page.locator('[id*="accept"], [class*="accept-cookie"], button:has-text("Accept")').first();
      await cookieBtn.click({ timeout: 3000 });
    } catch {
      // No cookie banner
    }

    // Click sign in
    const signInLink = page.locator('[data-track="header-signin"], a:has-text("Sign In"), button:has-text("Sign In")').first();
    await signInLink.click({ timeout: 10000 });

    // Wait for login form
    await page.waitForSelector('input[type="email"], input[name="email"], #email', { timeout: 15000 });

    // Fill email
    const emailInput = page.locator('input[type="email"], input[name="email"], #email').first();
    await emailInput.fill(email);

    // Click continue/next if needed
    try {
      const nextBtn = page.locator('button:has-text("Continue"), button:has-text("Next")').first();
      await nextBtn.click({ timeout: 3000 });
      await page.waitForTimeout(1000);
    } catch {
      // Single-step form
    }

    // Fill password
    const passwordInput = page.locator('input[type="password"], input[name="password"], #password').first();
    await passwordInput.fill(password);

    // Submit
    const submitBtn = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Log In")').first();
    await submitBtn.click();

    // Wait for navigation
    await page.waitForLoadState("networkidle", { timeout: 20000 });

    // Check if logged in
    const isLoggedIn = await checkLoginStatus(page);
    session.isLoggedIn = isLoggedIn;

    if (isLoggedIn) {
      return { success: true, message: "Successfully logged in to IHG" };
    } else {
      return { success: false, message: "Login failed - please check credentials" };
    }
  } catch (error) {
    return { success: false, message: `Login error: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function checkLoginStatus(page: Page): Promise<boolean> {
  try {
    // Check for user profile indicators
    const profileIndicators = [
      '[data-track="header-my-account"]',
      '[class*="loggedIn"]',
      '[class*="user-name"]',
      'a:has-text("My Account")',
      'span:has-text("Points")',
    ];

    for (const selector of profileIndicators) {
      const el = page.locator(selector).first();
      if (await el.isVisible({ timeout: 2000 })) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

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

export async function searchHotels(params: {
  location: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  brand?: string;
}): Promise<HotelSearchResult[]> {
  const session = await getBrowser();
  const { page } = session;

  const searchUrl = buildSearchUrl(params);

  await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 30000 });

  // Accept cookies
  try {
    await page.locator('[id*="accept"], button:has-text("Accept All")').first().click({ timeout: 3000 });
  } catch {}

  // Wait for results
  try {
    await page.waitForSelector('[data-hotel-id], [class*="hotel-card"], [class*="hotelCard"]', {
      timeout: 20000,
    });
  } catch {
    // Try alternate selectors
  }

  await page.waitForTimeout(2000);

  const hotels = await page.evaluate(() => {
    const results: HotelSearchResult[] = [];
    const cards = document.querySelectorAll('[data-hotel-id], [class*="hotel-card"], [class*="property-card"]');

    cards.forEach((card) => {
      const hotelId =
        (card as HTMLElement).dataset.hotelId ||
        card.querySelector("[data-hotel-id]")?.getAttribute("data-hotel-id") ||
        "";

      const name =
        card.querySelector('[class*="hotel-name"], h2, h3')?.textContent?.trim() || "";

      const brand =
        card.querySelector('[class*="brand"], [class*="Brand"]')?.textContent?.trim() || "";

      const address =
        card.querySelector('[class*="address"], [class*="location"]')?.textContent?.trim() || "";

      const rateEl = card.querySelector('[class*="rate"], [class*="price"], [class*="Price"]');
      const rateText = rateEl?.textContent?.replace(/[^0-9.]/g, "") || "0";
      const lowestRate = parseFloat(rateText) || 0;

      const ratingEl = card.querySelector('[class*="star"], [class*="rating"]');
      const starRating = parseFloat(ratingEl?.getAttribute("data-rating") || "0");

      if (name) {
        results.push({
          hotelId,
          name,
          brand,
          address,
          city: "",
          country: "",
          starRating,
          reviewScore: 0,
          lowestRate,
          currency: "USD",
          imageUrl: card.querySelector("img")?.src || "",
          distance: card.querySelector('[class*="distance"]')?.textContent?.trim(),
        });
      }
    });

    return results;
  }) as HotelSearchResult[];

  return hotels;
}

function buildSearchUrl(params: {
  location: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  brand?: string;
}): string {
  const encoded = encodeURIComponent(params.location);
  const brandParam = params.brand ? `&brand=${encodeURIComponent(params.brand)}` : "";
  return `${IHG_BASE_URL}/hotels/us/en/find-hotels/hotel-search?query=${encoded}&checkin=${params.checkIn}&checkout=${params.checkOut}&adults=${params.guests}${brandParam}`;
}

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
  coordinates: { lat: number; lng: number };
  images: string[];
  policies: string[];
}

export async function getHotelDetails(hotelId: string): Promise<HotelDetails> {
  const session = await getBrowser();
  const { page } = session;

  const url = `${IHG_BASE_URL}/hotels/us/en/find-hotels/hotel-overview?hotelCode=${hotelId}`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

  await page.waitForTimeout(2000);

  const details = await page.evaluate((hId) => {
    const getText = (selector: string) =>
      document.querySelector(selector)?.textContent?.trim() || "";

    const amenities: string[] = [];
    document.querySelectorAll('[class*="amenity"], [class*="Amenity"] li').forEach((el) => {
      const text = el.textContent?.trim();
      if (text) amenities.push(text);
    });

    const images: string[] = [];
    document.querySelectorAll('[class*="gallery"] img, [class*="photo"] img').forEach((img) => {
      const src = (img as HTMLImageElement).src;
      if (src && !src.includes("placeholder")) images.push(src);
    });

    return {
      hotelId: hId,
      name: getText("h1, [class*='hotel-name']"),
      brand: getText('[class*="brand"], [class*="Brand"]'),
      address: getText('[class*="address"], [itemtype*="PostalAddress"]'),
      phone: getText('[class*="phone"], a[href^="tel:"]'),
      email: getText('[class*="email"], a[href^="mailto:"]'),
      description: getText('[class*="description"], [class*="overview"]'),
      amenities,
      checkInTime: getText('[class*="checkin"], [class*="check-in"]'),
      checkOutTime: getText('[class*="checkout"], [class*="check-out"]'),
      starRating: parseFloat(document.querySelector('[class*="star"]')?.getAttribute("data-rating") || "0"),
      reviewScore: parseFloat(getText('[class*="review-score"], [class*="reviewScore"]') || "0"),
      reviewCount: parseInt(getText('[class*="review-count"]').replace(/\D/g, "") || "0"),
      coordinates: { lat: 0, lng: 0 },
      images,
      policies: [],
    };
  }, hotelId);

  return details;
}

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

export async function getRoomRates(
  hotelId: string,
  checkIn: string,
  checkOut: string
): Promise<RoomRate[]> {
  const session = await getBrowser();
  const { page } = session;

  const url = `${IHG_BASE_URL}/hotels/us/en/find-hotels/rooms?hotelCode=${hotelId}&checkin=${checkIn}&checkout=${checkOut}&adults=1`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

  // Wait for room cards
  try {
    await page.waitForSelector('[class*="room-card"], [class*="roomCard"], [class*="rate-card"]', {
      timeout: 20000,
    });
  } catch {}

  await page.waitForTimeout(2000);

  const rates = await page.evaluate(() => {
    const results: RoomRate[] = [];
    const cards = document.querySelectorAll('[class*="room-card"], [class*="roomCard"], [class*="rate-card"]');

    cards.forEach((card, idx) => {
      const name = card.querySelector('h2, h3, [class*="room-name"]')?.textContent?.trim() || `Room ${idx + 1}`;
      const rateText = card.querySelector('[class*="price"], [class*="rate"], [class*="amount"]')?.textContent?.replace(/[^0-9.]/g, "") || "0";
      const rate = parseFloat(rateText) || 0;
      const ratePlanName = card.querySelector('[class*="rate-name"], [class*="rateName"]')?.textContent?.trim() || "Standard Rate";
      const isRefundable = !!card.querySelector('[class*="refundable"], [class*="flexible"]');
      const includesBreakfast = !!(card.textContent?.toLowerCase().includes("breakfast"));

      results.push({
        roomTypeCode: (card as HTMLElement).dataset.roomCode || `ROOM${idx}`,
        roomTypeName: name,
        ratePlanCode: (card as HTMLElement).dataset.rateCode || `RATE${idx}`,
        ratePlanName,
        currency: "USD",
        totalRate: rate,
        averageNightlyRate: rate,
        taxes: 0,
        isRefundable,
        includesBreakfast,
        pointsRequired: 0,
        pointsEarned: Math.floor(rate * 10),
        availability: 5,
        description: card.querySelector('[class*="description"]')?.textContent?.trim() || "",
      });
    });

    return results;
  });

  return rates;
}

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

export async function bookRoom(params: {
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
}): Promise<BookingResult> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    return { success: false, message: "Must be logged in to book a room. Use ihg_login first." };
  }

  try {
    // Navigate to room selection
    const url = `${IHG_BASE_URL}/hotels/us/en/find-hotels/rooms?hotelCode=${params.hotelId}&checkin=${params.checkIn}&checkout=${params.checkOut}&adults=1`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

    await page.waitForTimeout(2000);

    // Find and click the specific room type
    const roomCards = page.locator('[class*="room-card"], [class*="roomCard"]');
    const count = await roomCards.count();

    let booked = false;
    for (let i = 0; i < count; i++) {
      const card = roomCards.nth(i);
      const name = await card.locator('h2, h3, [class*="room-name"]').first().textContent();
      if (name?.toLowerCase().includes(params.roomType.toLowerCase())) {
        const bookBtn = card.locator('button:has-text("Book"), button:has-text("Select"), a:has-text("Book")').first();
        await bookBtn.click();
        booked = true;
        break;
      }
    }

    if (!booked) {
      // Click first available book button
      await page.locator('button:has-text("Book"), button:has-text("Select"), a:has-text("Book")').first().click({ timeout: 5000 });
    }

    // Fill guest info
    await page.waitForLoadState("networkidle", { timeout: 20000 });

    const fillIfExists = async (selector: string, value: string) => {
      try {
        const el = page.locator(selector).first();
        if (await el.isVisible({ timeout: 2000 })) {
          await el.fill(value);
        }
      } catch {}
    };

    await fillIfExists('[name="firstName"], #firstName, input[placeholder*="First"]', params.guestInfo.firstName);
    await fillIfExists('[name="lastName"], #lastName, input[placeholder*="Last"]', params.guestInfo.lastName);
    await fillIfExists('[name="email"], #email, input[type="email"]', params.guestInfo.email);
    await fillIfExists('[name="phone"], #phone, input[type="tel"]', params.guestInfo.phone);

    if (params.guestInfo.specialRequests) {
      await fillIfExists('[name="specialRequests"], #specialRequests, textarea', params.guestInfo.specialRequests);
    }

    if (params.guestInfo.cardNumber) {
      await fillIfExists('[name="cardNumber"], #cardNumber, input[placeholder*="Card Number"]', params.guestInfo.cardNumber);
      await fillIfExists('[name="cardExpiry"], #cardExpiry, input[placeholder*="Expiry"]', params.guestInfo.cardExpiry || "");
      await fillIfExists('[name="cvv"], #cvv, input[placeholder*="CVV"]', params.guestInfo.cardCvv || "");
    }

    // Submit booking
    await page.locator('button:has-text("Complete"), button:has-text("Confirm"), button[type="submit"]').first().click();
    await page.waitForLoadState("networkidle", { timeout: 30000 });

    // VERIFY-OR-FAIL-LOUD: only report success if a REAL confirmation number is
    // present on the page. Never fabricate a placeholder id.
    const confirmationText = await page
      .locator('[class*="confirmation"], [class*="Confirmation"]')
      .first()
      .textContent({ timeout: 10000 })
      .catch(() => null);
    const confirmationMatch = confirmationText?.match(/[A-Z0-9]{8,}/);

    if (!confirmationMatch) {
      return {
        success: false,
        message:
          "Could not confirm the booking completed — no confirmation number found on the page. The card may or may not have been charged; verify in your IHG account before retrying.",
      };
    }

    return {
      success: true,
      confirmationNumber: confirmationMatch[0],
      hotelName: "",
      checkIn: params.checkIn,
      checkOut: params.checkOut,
      roomType: params.roomType,
      totalCost: 0,
      currency: "USD",
      message: `Booking confirmed. Confirmation number: ${confirmationMatch[0]}`,
    };
  } catch (error) {
    return {
      success: false,
      message: `Booking failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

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

export async function getReservations(): Promise<Reservation[]> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    throw new Error("Must be logged in to view reservations. Use ihg_login first.");
  }

  await page.goto(`${IHG_BASE_URL}/hotels/us/en/my-reservations`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });

  await page.waitForTimeout(2000);

  try {
    await page.waitForSelector('[class*="reservation-card"], [class*="reservationCard"], [class*="booking-card"]', {
      timeout: 15000,
    });
  } catch {}

  const reservations = await page.evaluate(() => {
    const results: Reservation[] = [];
    const cards = document.querySelectorAll('[class*="reservation-card"], [class*="reservationCard"], [class*="booking-card"]');

    cards.forEach((card) => {
      const confirmation = card.querySelector('[class*="confirmation"], [class*="Confirmation"]')?.textContent?.trim() || "";
      const hotelName = card.querySelector('h2, h3, [class*="hotel-name"]')?.textContent?.trim() || "";
      const checkIn = card.querySelector('[class*="check-in"], [class*="checkin"]')?.textContent?.trim() || "";
      const checkOut = card.querySelector('[class*="check-out"], [class*="checkout"]')?.textContent?.trim() || "";
      const roomType = card.querySelector('[class*="room-type"], [class*="roomType"]')?.textContent?.trim() || "";
      const status = card.querySelector('[class*="status"], [class*="Status"]')?.textContent?.trim() || "Confirmed";
      const costText = card.querySelector('[class*="total"], [class*="price"]')?.textContent?.replace(/[^0-9.]/g, "") || "0";

      if (confirmation || hotelName) {
        results.push({
          confirmationNumber: confirmation,
          hotelName,
          hotelId: (card as HTMLElement).dataset.hotelId || "",
          checkIn,
          checkOut,
          roomType,
          status,
          totalCost: parseFloat(costText) || 0,
          currency: "USD",
          guests: 1,
        });
      }
    });

    return results;
  });

  return reservations;
}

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

export async function getReservationDetails(confirmationNumber: string): Promise<ReservationDetails> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    throw new Error("Must be logged in. Use ihg_login first.");
  }

  await page.goto(`${IHG_BASE_URL}/hotels/us/en/my-reservations/manage?confirmation=${confirmationNumber}`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });

  await page.waitForTimeout(2000);

  const details = await page.evaluate((confNum) => {
    const getText = (selector: string) =>
      document.querySelector(selector)?.textContent?.trim() || "";

    return {
      confirmationNumber: confNum,
      hotelName: getText('h1, [class*="hotel-name"]'),
      hotelId: "",
      checkIn: getText('[class*="check-in"], [class*="checkin"]'),
      checkOut: getText('[class*="check-out"], [class*="checkout"]'),
      roomType: getText('[class*="room-type"], [class*="roomType"]'),
      status: getText('[class*="status"]') || "Confirmed",
      totalCost: parseFloat(getText('[class*="total-cost"]').replace(/[^0-9.]/g, "") || "0"),
      currency: "USD",
      guests: 1,
      guestName: getText('[class*="guest-name"], [class*="guestName"]'),
      email: getText('[class*="email"]'),
      phone: getText('[class*="phone"]'),
      specialRequests: getText('[class*="special-requests"], [class*="specialRequests"]'),
      amenities: [],
      policies: [],
      modifiable: !!document.querySelector('button:has-text("Modify"), a:has-text("Modify")'),
      cancellable: !!document.querySelector('button:has-text("Cancel"), a:has-text("Cancel")'),
      cancellationDeadline: getText('[class*="cancellation-deadline"], [class*="cancellationDeadline"]'),
    };
  }, confirmationNumber);

  return details;
}

export async function cancelReservation(confirmationNumber: string): Promise<{ success: boolean; message: string }> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    return { success: false, message: "Must be logged in. Use ihg_login first." };
  }

  try {
    await page.goto(`${IHG_BASE_URL}/hotels/us/en/my-reservations/manage?confirmation=${confirmationNumber}`, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    await page.waitForTimeout(2000);

    // Click cancel
    await page.locator('button:has-text("Cancel Reservation"), button:has-text("Cancel Booking"), a:has-text("Cancel")').first().click({ timeout: 10000 });

    // Confirm cancellation dialog
    await page.waitForTimeout(1000);
    try {
      await page.locator('button:has-text("Confirm"), button:has-text("Yes, Cancel"), button:has-text("Proceed")').first().click({ timeout: 5000 });
    } catch {}

    await page.waitForLoadState("networkidle", { timeout: 20000 });

    // Check for success message
    const successVisible = await page.locator('[class*="success"], [class*="cancelled"], p:has-text("cancelled")').first().isVisible({ timeout: 5000 });

    return {
      success: successVisible,
      message: successVisible ? `Reservation ${confirmationNumber} successfully cancelled` : "Cancellation may have failed - please verify",
    };
  } catch (error) {
    return {
      success: false,
      message: `Cancellation error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function modifyReservation(
  confirmationNumber: string,
  changes: {
    checkIn?: string;
    checkOut?: string;
    guests?: number;
    roomType?: string;
    specialRequests?: string;
  }
): Promise<{ success: boolean; confirmationNumber?: string; message: string }> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    return { success: false, message: "Must be logged in. Use ihg_login first." };
  }

  try {
    await page.goto(`${IHG_BASE_URL}/hotels/us/en/my-reservations/manage?confirmation=${confirmationNumber}`, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    await page.waitForTimeout(2000);

    // Click modify
    await page.locator('button:has-text("Modify"), a:has-text("Modify"), button:has-text("Change")').first().click({ timeout: 10000 });

    await page.waitForLoadState("networkidle", { timeout: 20000 });

    const fillIfExists = async (selector: string, value: string) => {
      try {
        const el = page.locator(selector).first();
        if (await el.isVisible({ timeout: 2000 })) {
          await el.fill(value);
        }
      } catch {}
    };

    if (changes.checkIn) {
      await fillIfExists('[name="checkIn"], #checkIn, input[placeholder*="Check-in"]', changes.checkIn);
    }
    if (changes.checkOut) {
      await fillIfExists('[name="checkOut"], #checkOut, input[placeholder*="Check-out"]', changes.checkOut);
    }
    if (changes.specialRequests) {
      await fillIfExists('[name="specialRequests"], #specialRequests, textarea', changes.specialRequests);
    }

    // Submit changes
    await page.locator('button:has-text("Save"), button:has-text("Update"), button[type="submit"]').first().click({ timeout: 5000 });
    await page.waitForLoadState("networkidle", { timeout: 20000 });

    const successVisible = await page.locator('[class*="success"], p:has-text("updated"), p:has-text("modified")').first().isVisible({ timeout: 5000 });

    return {
      success: successVisible,
      confirmationNumber,
      message: successVisible ? "Reservation successfully modified" : "Modification may not have completed - please verify",
    };
  } catch (error) {
    return {
      success: false,
      message: `Modification error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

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

export async function getRewardsBalance(): Promise<RewardsBalance> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    throw new Error("Must be logged in. Use ihg_login first.");
  }

  await page.goto(`${IHG_BASE_URL}/hotels/us/en/my-account/rewards-overview`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });

  await page.waitForTimeout(2000);

  const balance = await page.evaluate(() => {
    const getText = (selector: string) =>
      document.querySelector(selector)?.textContent?.trim() || "";

    const pointsText = getText('[class*="points-balance"], [class*="pointsBalance"], [class*="points-total"]');
    const points = parseInt(pointsText.replace(/\D/g, "") || "0");

    return {
      memberNumber: getText('[class*="member-number"], [class*="memberNumber"]'),
      memberName: getText('[class*="member-name"], [class*="memberName"]'),
      tier: getText('[class*="tier"], [class*="Tier"], [class*="status-level"]') || "Club",
      pointsBalance: points,
      pointsExpiring: 0,
      expirationDate: getText('[class*="expir"]'),
      nightsToNextTier: parseInt(getText('[class*="nights-to"], [class*="nightsTo"]').replace(/\D/g, "") || "0"),
      pointsValue: Math.floor(points * 0.005),
    };
  });

  return balance;
}

export interface RewardsTransaction {
  date: string;
  description: string;
  type: "earned" | "redeemed" | "adjusted" | "expired";
  points: number;
  balance: number;
  hotelName?: string;
  confirmationNumber?: string;
}

export async function getRewardsHistory(): Promise<RewardsTransaction[]> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    throw new Error("Must be logged in. Use ihg_login first.");
  }

  await page.goto(`${IHG_BASE_URL}/hotels/us/en/my-account/rewards-activity`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });

  await page.waitForTimeout(2000);

  try {
    await page.waitForSelector('[class*="transaction"], [class*="activity-row"]', { timeout: 15000 });
  } catch {}

  const history = await page.evaluate(() => {
    const results: RewardsTransaction[] = [];
    const rows = document.querySelectorAll('[class*="transaction"], [class*="activity-row"], tr');

    rows.forEach((row) => {
      const date = row.querySelector('[class*="date"], td:first-child')?.textContent?.trim() || "";
      const description = row.querySelector('[class*="description"], td:nth-child(2)')?.textContent?.trim() || "";
      const pointsText = row.querySelector('[class*="points"], td:last-child')?.textContent?.trim() || "0";
      const points = parseInt(pointsText.replace(/[^0-9-]/g, "") || "0");

      if (date && (description || points)) {
        results.push({
          date,
          description,
          type: points < 0 ? "redeemed" : "earned",
          points: Math.abs(points),
          balance: 0,
          hotelName: row.querySelector('[class*="hotel"]')?.textContent?.trim(),
          confirmationNumber: row.querySelector('[class*="confirmation"]')?.textContent?.trim(),
        });
      }
    });

    return results;
  }) as RewardsTransaction[];

  return history;
}

export async function redeemPoints(params: {
  hotelId: string;
  checkIn: string;
  checkOut: string;
}): Promise<{ success: boolean; pointsRequired: number; message: string; availableRewards?: string[] }> {
  const session = await getBrowser();
  const { page } = session;

  if (!session.isLoggedIn) {
    return { success: false, pointsRequired: 0, message: "Must be logged in. Use ihg_login first." };
  }

  try {
    const url = `${IHG_BASE_URL}/hotels/us/en/find-hotels/rooms?hotelCode=${params.hotelId}&checkin=${params.checkIn}&checkout=${params.checkOut}&adults=1&rateType=points`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

    await page.waitForTimeout(2000);

    // Look for points redemption options
    const rewards = await page.evaluate(() => {
      const options: string[] = [];
      const cards = document.querySelectorAll('[class*="points-rate"], [class*="reward-rate"], [class*="free-night"]');
      cards.forEach((card) => {
        const text = card.textContent?.trim();
        if (text) options.push(text);
      });
      return options;
    });

    if (rewards.length === 0) {
      return {
        success: false,
        pointsRequired: 0,
        message: "No points redemption options available for these dates",
      };
    }

    // Extract points required from first option
    const pointsMatch = rewards[0].match(/(\d[\d,]+)\s*points/i);
    const pointsRequired = pointsMatch ? parseInt(pointsMatch[1].replace(/,/g, "")) : 0;

    return {
      success: true,
      pointsRequired,
      availableRewards: rewards,
      message: `Found ${rewards.length} redemption option(s). Navigate to the hotel page to complete redemption.`,
    };
  } catch (error) {
    return {
      success: false,
      pointsRequired: 0,
      message: `Points redemption check failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
