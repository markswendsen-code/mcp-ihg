#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const zod_1 = require("zod");
const browser_js_1 = require("./browser.js");
// ─── Tool Definitions ─────────────────────────────────────────────────────────
const TOOLS = [
    {
        name: "ihg_login",
        description: "Log in to your IHG One Rewards account. Required before using most other tools. Maintains a browser session for subsequent calls.",
        inputSchema: {
            type: "object",
            properties: {
                email: { type: "string", description: "Your IHG account email address" },
                password: { type: "string", description: "Your IHG account password" },
            },
            required: ["email", "password"],
        },
    },
    {
        name: "ihg_search_hotels",
        description: "Search for IHG hotels by location, dates, and guest count. Supports all IHG brands (Holiday Inn, InterContinental, Kimpton, Crowne Plaza, etc.).",
        inputSchema: {
            type: "object",
            properties: {
                location: {
                    type: "string",
                    description: "City, airport code, address, or landmark (e.g. 'New York, NY', 'LAX', 'Times Square')",
                },
                check_in: {
                    type: "string",
                    description: "Check-in date in YYYY-MM-DD format",
                },
                check_out: {
                    type: "string",
                    description: "Check-out date in YYYY-MM-DD format",
                },
                guests: {
                    type: "number",
                    description: "Number of adult guests (default: 1)",
                    default: 1,
                },
                brand: {
                    type: "string",
                    description: "Filter by IHG brand (optional). Options: 'InterContinental', 'Kimpton', 'Hotel Indigo', 'Crowne Plaza', 'voco', 'Holiday Inn', 'Holiday Inn Express', 'Candlewood Suites', 'Staybridge Suites', 'avid', 'Even Hotels'",
                },
            },
            required: ["location", "check_in", "check_out"],
        },
    },
    {
        name: "ihg_get_hotel_details",
        description: "Get detailed information about a specific IHG hotel including amenities, policies, contact info, and photos.",
        inputSchema: {
            type: "object",
            properties: {
                hotel_id: {
                    type: "string",
                    description: "The IHG hotel code (e.g. 'NYCDO', 'LAXCA')",
                },
            },
            required: ["hotel_id"],
        },
    },
    {
        name: "ihg_get_room_rates",
        description: "Get available room types and rates for a hotel on specific dates, including points options.",
        inputSchema: {
            type: "object",
            properties: {
                hotel_id: {
                    type: "string",
                    description: "The IHG hotel code",
                },
                check_in: {
                    type: "string",
                    description: "Check-in date in YYYY-MM-DD format",
                },
                check_out: {
                    type: "string",
                    description: "Check-out date in YYYY-MM-DD format",
                },
            },
            required: ["hotel_id", "check_in", "check_out"],
        },
    },
    {
        name: "ihg_book_room",
        description: "Book a hotel room at an IHG property. Requires login. Will complete the full booking flow.",
        inputSchema: {
            type: "object",
            properties: {
                hotel_id: { type: "string", description: "IHG hotel code" },
                room_type: {
                    type: "string",
                    description: "Room type name or code from ihg_get_room_rates",
                },
                check_in: { type: "string", description: "Check-in date YYYY-MM-DD" },
                check_out: { type: "string", description: "Check-out date YYYY-MM-DD" },
                guest_info: {
                    type: "object",
                    description: "Guest and payment information",
                    properties: {
                        firstName: { type: "string" },
                        lastName: { type: "string" },
                        email: { type: "string" },
                        phone: { type: "string" },
                        cardNumber: { type: "string", description: "Credit card number (optional if using saved card)" },
                        cardExpiry: { type: "string", description: "Card expiry MM/YY" },
                        cardCvv: { type: "string", description: "Card CVV" },
                        specialRequests: { type: "string", description: "Any special requests" },
                    },
                    required: ["firstName", "lastName", "email", "phone"],
                },
                confirm: {
                    type: "boolean",
                    description: "If false (default), returns a preview and does NOT book or charge. If true, completes the booking and charges the card.",
                    default: false,
                },
            },
            required: ["hotel_id", "room_type", "check_in", "check_out", "guest_info"],
        },
    },
    {
        name: "ihg_get_reservations",
        description: "Get all upcoming and recent reservations for the logged-in IHG account.",
        inputSchema: {
            type: "object",
            properties: {},
            required: [],
        },
    },
    {
        name: "ihg_get_reservation_details",
        description: "Get full details for a specific IHG reservation by confirmation number.",
        inputSchema: {
            type: "object",
            properties: {
                confirmation_number: {
                    type: "string",
                    description: "IHG confirmation number (e.g. '12345678')",
                },
            },
            required: ["confirmation_number"],
        },
    },
    {
        name: "ihg_cancel_reservation",
        description: "Cancel an IHG hotel reservation. Requires login. Check cancellation policy before cancelling.",
        inputSchema: {
            type: "object",
            properties: {
                confirmation_number: {
                    type: "string",
                    description: "IHG confirmation number to cancel",
                },
                confirm: {
                    type: "boolean",
                    description: "If false (default), returns a preview and does NOT cancel. If true, cancels the reservation (subject to cancellation policy).",
                    default: false,
                },
            },
            required: ["confirmation_number"],
        },
    },
    {
        name: "ihg_modify_reservation",
        description: "Modify an existing IHG reservation (dates, guests, special requests, room type).",
        inputSchema: {
            type: "object",
            properties: {
                confirmation_number: {
                    type: "string",
                    description: "IHG confirmation number to modify",
                },
                changes: {
                    type: "object",
                    description: "Fields to change",
                    properties: {
                        check_in: { type: "string", description: "New check-in date YYYY-MM-DD" },
                        check_out: { type: "string", description: "New check-out date YYYY-MM-DD" },
                        guests: { type: "number", description: "New number of guests" },
                        room_type: { type: "string", description: "New room type" },
                        special_requests: { type: "string", description: "Updated special requests" },
                    },
                },
                confirm: {
                    type: "boolean",
                    description: "If false (default), returns a preview and does NOT modify. If true, applies the changes (may change the rate/charge).",
                    default: false,
                },
            },
            required: ["confirmation_number", "changes"],
        },
    },
    {
        name: "ihg_get_rewards_balance",
        description: "Get IHG One Rewards points balance, tier status, and account summary for the logged-in user.",
        inputSchema: {
            type: "object",
            properties: {},
            required: [],
        },
    },
    {
        name: "ihg_get_rewards_history",
        description: "Get IHG One Rewards points transaction history (earnings and redemptions).",
        inputSchema: {
            type: "object",
            properties: {},
            required: [],
        },
    },
    {
        name: "ihg_redeem_points",
        description: "Check points redemption options for a hotel stay and initiate a points booking.",
        inputSchema: {
            type: "object",
            properties: {
                hotel_id: { type: "string", description: "IHG hotel code" },
                check_in: { type: "string", description: "Check-in date YYYY-MM-DD" },
                check_out: { type: "string", description: "Check-out date YYYY-MM-DD" },
            },
            required: ["hotel_id", "check_in", "check_out"],
        },
    },
];
// ─── Zod Schemas ──────────────────────────────────────────────────────────────
const LoginSchema = zod_1.z.object({ email: zod_1.z.string(), password: zod_1.z.string() });
const SearchSchema = zod_1.z.object({
    location: zod_1.z.string(),
    check_in: zod_1.z.string(),
    check_out: zod_1.z.string(),
    guests: zod_1.z.number().optional().default(1),
    brand: zod_1.z.string().optional(),
});
const HotelIdSchema = zod_1.z.object({ hotel_id: zod_1.z.string() });
const RoomRatesSchema = zod_1.z.object({
    hotel_id: zod_1.z.string(),
    check_in: zod_1.z.string(),
    check_out: zod_1.z.string(),
});
const BookRoomSchema = zod_1.z.object({
    hotel_id: zod_1.z.string(),
    room_type: zod_1.z.string(),
    check_in: zod_1.z.string(),
    check_out: zod_1.z.string(),
    guest_info: zod_1.z.object({
        firstName: zod_1.z.string(),
        lastName: zod_1.z.string(),
        email: zod_1.z.string(),
        phone: zod_1.z.string(),
        cardNumber: zod_1.z.string().optional(),
        cardExpiry: zod_1.z.string().optional(),
        cardCvv: zod_1.z.string().optional(),
        specialRequests: zod_1.z.string().optional(),
    }),
    confirm: zod_1.z.boolean().optional().default(false),
});
const ConfirmationSchema = zod_1.z.object({ confirmation_number: zod_1.z.string() });
const CancelSchema = zod_1.z.object({
    confirmation_number: zod_1.z.string(),
    confirm: zod_1.z.boolean().optional().default(false),
});
const ModifySchema = zod_1.z.object({
    confirmation_number: zod_1.z.string(),
    changes: zod_1.z.object({
        check_in: zod_1.z.string().optional(),
        check_out: zod_1.z.string().optional(),
        guests: zod_1.z.number().optional(),
        room_type: zod_1.z.string().optional(),
        special_requests: zod_1.z.string().optional(),
    }),
    confirm: zod_1.z.boolean().optional().default(false),
});
const RedeemSchema = zod_1.z.object({
    hotel_id: zod_1.z.string(),
    check_in: zod_1.z.string(),
    check_out: zod_1.z.string(),
});
// ─── MCP Server ───────────────────────────────────────────────────────────────
const server = new index_js_1.Server({ name: "@striderlabs/mcp-ihg", version: "1.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => ({ tools: TOOLS }));
server.setRequestHandler(types_js_1.CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
        switch (name) {
            case "ihg_login": {
                const { email, password } = LoginSchema.parse(args);
                const result = await (0, browser_js_1.ihgLogin)(email, password);
                return {
                    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                };
            }
            case "ihg_search_hotels": {
                const { location, check_in, check_out, guests, brand } = SearchSchema.parse(args);
                const hotels = await (0, browser_js_1.searchHotels)({
                    location,
                    checkIn: check_in,
                    checkOut: check_out,
                    guests: guests ?? 1,
                    brand,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({ count: hotels.length, hotels }, null, 2),
                        },
                    ],
                };
            }
            case "ihg_get_hotel_details": {
                const { hotel_id } = HotelIdSchema.parse(args);
                const details = await (0, browser_js_1.getHotelDetails)(hotel_id);
                return {
                    content: [{ type: "text", text: JSON.stringify(details, null, 2) }],
                };
            }
            case "ihg_get_room_rates": {
                const { hotel_id, check_in, check_out } = RoomRatesSchema.parse(args);
                const rates = await (0, browser_js_1.getRoomRates)(hotel_id, check_in, check_out);
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({ count: rates.length, rates }, null, 2),
                        },
                    ],
                };
            }
            case "ihg_book_room": {
                const { hotel_id, room_type, check_in, check_out, guest_info, confirm } = BookRoomSchema.parse(args);
                if (!confirm) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: JSON.stringify({
                                    preview: true,
                                    executed: false,
                                    action: "book_room",
                                    hotel_id,
                                    room_type,
                                    check_in,
                                    check_out,
                                    guest: `${guest_info.firstName} ${guest_info.lastName}`,
                                    message: `PREVIEW ONLY — no booking made, no card charged. This will BOOK ${room_type} at ${hotel_id} (${check_in} → ${check_out}) and may charge the card. Re-call ihg_book_room with confirm:true to execute.`,
                                }, null, 2),
                            },
                        ],
                    };
                }
                const result = await (0, browser_js_1.bookRoom)({
                    hotelId: hotel_id,
                    roomType: room_type,
                    checkIn: check_in,
                    checkOut: check_out,
                    guestInfo: guest_info,
                });
                return {
                    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                };
            }
            case "ihg_get_reservations": {
                const reservations = await (0, browser_js_1.getReservations)();
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({ count: reservations.length, reservations }, null, 2),
                        },
                    ],
                };
            }
            case "ihg_get_reservation_details": {
                const { confirmation_number } = ConfirmationSchema.parse(args);
                const details = await (0, browser_js_1.getReservationDetails)(confirmation_number);
                return {
                    content: [{ type: "text", text: JSON.stringify(details, null, 2) }],
                };
            }
            case "ihg_cancel_reservation": {
                const { confirmation_number, confirm } = CancelSchema.parse(args);
                if (!confirm) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: JSON.stringify({
                                    preview: true,
                                    executed: false,
                                    action: "cancel_reservation",
                                    confirmation_number,
                                    message: `PREVIEW ONLY — reservation not cancelled. This will CANCEL reservation ${confirmation_number} (subject to cancellation policy; may forfeit a deposit). Re-call ihg_cancel_reservation with confirm:true to execute.`,
                                }, null, 2),
                            },
                        ],
                    };
                }
                const result = await (0, browser_js_1.cancelReservation)(confirmation_number);
                return {
                    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                };
            }
            case "ihg_modify_reservation": {
                const { confirmation_number, changes, confirm } = ModifySchema.parse(args);
                if (!confirm) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: JSON.stringify({
                                    preview: true,
                                    executed: false,
                                    action: "modify_reservation",
                                    confirmation_number,
                                    changes,
                                    message: `PREVIEW ONLY — reservation not modified. This will MODIFY reservation ${confirmation_number} (may change the rate/charge). Re-call ihg_modify_reservation with confirm:true to execute.`,
                                }, null, 2),
                            },
                        ],
                    };
                }
                const result = await (0, browser_js_1.modifyReservation)(confirmation_number, {
                    checkIn: changes.check_in,
                    checkOut: changes.check_out,
                    guests: changes.guests,
                    roomType: changes.room_type,
                    specialRequests: changes.special_requests,
                });
                return {
                    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                };
            }
            case "ihg_get_rewards_balance": {
                const balance = await (0, browser_js_1.getRewardsBalance)();
                return {
                    content: [{ type: "text", text: JSON.stringify(balance, null, 2) }],
                };
            }
            case "ihg_get_rewards_history": {
                const history = await (0, browser_js_1.getRewardsHistory)();
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({ count: history.length, transactions: history }, null, 2),
                        },
                    ],
                };
            }
            case "ihg_redeem_points": {
                const { hotel_id, check_in, check_out } = RedeemSchema.parse(args);
                const result = await (0, browser_js_1.redeemPoints)({
                    hotelId: hotel_id,
                    checkIn: check_in,
                    checkOut: check_out,
                });
                return {
                    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                };
            }
            default:
                return {
                    content: [{ type: "text", text: `Unknown tool: ${name}` }],
                    isError: true,
                };
        }
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
            content: [{ type: "text", text: `Error: ${message}` }],
            isError: true,
        };
    }
});
// ─── Graceful Shutdown ────────────────────────────────────────────────────────
process.on("SIGINT", async () => {
    await (0, browser_js_1.closeBrowser)();
    process.exit(0);
});
process.on("SIGTERM", async () => {
    await (0, browser_js_1.closeBrowser)();
    process.exit(0);
});
// ─── Start Server ─────────────────────────────────────────────────────────────
async function main() {
    const transport = new stdio_js_1.StdioServerTransport();
    await server.connect(transport);
    console.error("IHG MCP Server running on stdio");
}
main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
});
//# sourceMappingURL=index.js.map