import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import {
  ROOMS_NOT_ON_MESSAGE, createRoom, roomErrorMessage, roomFromRow, setRoomActive, sortRooms, updateRoom,
} from "@/lib/api/units";
import { friendlyError } from "@/lib/errors";
import {
  amenityLabel, canEditRooms, draftFromRoom, emptyDraft, guessFloor, inputFromDraft, isDirty, parseRate,
  rateReadback, validateDraft, validateQuickRows, type QuickRow,
} from "@/features/rooms/room-form";

beforeEach(() => rpc.mockReset());

const draft = (over = {}) => ({ ...emptyDraft("Standard Room"), name: "Room 103", rate: "450", ...over });
const others = [{ id: "a", name: "Room 201" }];

describe("room form validation", () => {
  it("accepts a complete room", () => {
    expect(validateDraft(draft(), others)).toEqual({});
  });

  it("asks for a name, a kind and a rate in plain words", () => {
    const e = validateDraft(draft({ name: " ", type: "", rate: "" }), others);
    expect(e.name).toMatch(/name/i);
    expect(e.type).toMatch(/kind of room/i);
    expect(e.rate).toMatch(/costs/i);
  });

  it("refuses a name already used, ignoring capitals and spaces, but not the room being edited", () => {
    expect(validateDraft(draft({ name: "  room 201 " }), others).name).toMatch(/already a room/i);
    expect(validateDraft(draft({ name: "Room 201" }), others, "a")).toEqual({});
  });

  it("refuses a rate of 0, words, or an absurd amount", () => {
    expect(validateDraft(draft({ rate: "0" }), others).rate).toMatch(/more than 0/);
    expect(validateDraft(draft({ rate: "four fifty" }), others).rate).toMatch(/numbers/);
    expect(validateDraft(draft({ rate: "999999" }), others).rate).toMatch(/too high/);
  });

  it("keeps sleeps between 1 and 20 and the floor between -5 and 100", () => {
    expect(validateDraft(draft({ capacity: 0 }), others).capacity).toBeTruthy();
    expect(validateDraft(draft({ capacity: 21 }), others).capacity).toBeTruthy();
    expect(validateDraft(draft({ capacity: 20, floor: -5 }), others)).toEqual({});
    expect(validateDraft(draft({ floor: 101 }), others).floor).toBeTruthy();
  });

  it("limits the description length", () => {
    expect(validateDraft(draft({ description: "x".repeat(1001) }), others).description).toBeTruthy();
  });
});

describe("parseRate", () => {
  it("reads cedis the way people type them", () => {
    expect(parseRate("450")).toBe(450);
    expect(parseRate("450.5")).toBe(450.5);
    expect(parseRate("GH₵ 1,250")).toBe(1250);
    expect(parseRate("12.345")).toBeNull();
    expect(parseRate("-5")).toBeNull();
    expect(parseRate("")).toBeNull();
  });
});

describe("rate read-back", () => {
  it("reads the change back with both amounts", () => {
    expect(rateReadback("Room 103", 450, 500)).toBe("Room 103 rate GH₵ 450 → GH₵ 500 from tonight's audit. Save?");
  });
  it("says nothing when the rate did not change", () => {
    expect(rateReadback("Room 103", 450, 450)).toBeNull();
    expect(rateReadback("Room 103", 450, null)).toBeNull();
  });
  it("copes with a room that had no rate", () => {
    expect(rateReadback("Room 103", null, 300)).toMatch(/not set → GH₵ 300/);
  });
});

describe("unsaved changes", () => {
  const room = roomFromRow({ id: "1", name: "Room 201", type: "Deluxe Room", rate: "480", floor: 2, capacity: 2, beds: "1 double bed", description: "Nice", amenities: ["wifi"], active: true });
  it("is clean until something changes", () => {
    expect(isDirty(draftFromRoom(room), draftFromRoom(room))).toBe(false);
    expect(isDirty({ ...draftFromRoom(room), description: "Nicer" }, draftFromRoom(room))).toBe(true);
  });
  it("ignores spaces at the ends and the order amenities were tapped", () => {
    const a = { ...draftFromRoom(room), name: "Room 201 ", amenities: ["wifi", "ac"] };
    const b = { ...draftFromRoom(room), amenities: ["ac", "wifi"] };
    expect(isDirty(a, { ...b, amenities: ["ac", "wifi"] })).toBe(false);
  });
  it("sends trimmed, sorted values to the server", () => {
    expect(inputFromDraft({ ...draft(), name: " Room 9 ", amenities: ["wifi", "ac"] })).toMatchObject({ name: "Room 9", rate: 450, amenities: ["ac", "wifi"] });
  });
});

describe("quick add rows", () => {
  const row = (key: string, name: string, type: string, rate: string): QuickRow => ({ key, name, type, rate });
  it("skips empty rows and passes good ones", () => {
    expect(validateQuickRows([row("1", "Room 101", "Standard", "350"), row("2", "", "Standard", "")], others)).toEqual({});
  });
  it("catches a missing rate, a repeat on the screen and a room that exists", () => {
    const e = validateQuickRows(
      [row("1", "Room 101", "Standard", ""), row("2", "room 101", "Standard", "350"), row("3", "Room 201", "Standard", "350")],
      others,
    );
    expect(e["1"]?.rate).toBeTruthy();
    expect(e["2"]?.name).toMatch(/twice/);
    expect(e["3"]?.name).toMatch(/already exists/);
  });
  it("guesses the floor from the room number", () => {
    expect(guessFloor("Room 201")).toBe(2);
    expect(guessFloor("Room 12")).toBeNull();
    expect(guessFloor("Apartment A")).toBeNull();
  });
});

describe("rooms api", () => {
  it("create_unit gets the form as named arguments", async () => {
    rpc.mockResolvedValue({ data: { unit_id: "u1" }, error: null });
    await createRoom({ name: " Room 9 ", type: "Standard Room", rate: 350, floor: 1, capacity: 2, beds: "", description: "", amenities: ["wifi"] });
    expect(rpc).toHaveBeenCalledWith("create_unit", {
      p_name: "Room 9", p_type: "Standard Room", p_rate: 350, p_floor: 1, p_capacity: 2, p_beds: null, p_description: null, p_amenities: ["wifi"],
    });
  });

  it("update_unit and set_unit_active use the room id", async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    await updateRoom("u1", { name: "R", type: "T", rate: 1, floor: 1, capacity: 1, beds: "b", description: "d", amenities: [] });
    expect(rpc).toHaveBeenLastCalledWith("update_unit", expect.objectContaining({ p_id: "u1", p_beds: "b", p_description: "d" }));
    await setRoomActive("u1", false, " Renovation ");
    expect(rpc).toHaveBeenLastCalledWith("set_unit_active", { p_id: "u1", p_active: false, p_reason: "Renovation" });
  });

  it("says adding rooms is not switched on yet when the function is missing", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    const err = await createRoom({ name: "R", type: "T", rate: 1, floor: 1, capacity: 1, beds: "", description: "", amenities: [] }).catch((e) => e);
    expect(roomErrorMessage(err, friendlyError)).toBe(ROOMS_NOT_ON_MESSAGE);
    expect(ROOMS_NOT_ON_MESSAGE).toMatch(/not switched on yet/);
  });

  it("shows the database's own plain sentence for a rule it enforces", () => {
    const err = { code: "P0001", message: 'There is already a room called "Room 9". Use a different name' };
    expect(roomErrorMessage(err, friendlyError)).toBe(err.message);
  });

  it("lists in-use rooms first, in the owner's order, and treats a missing column as in use", () => {
    const rooms = sortRooms([
      roomFromRow({ id: "c", name: "Room 10", sort_order: 3, active: false }),
      roomFromRow({ id: "b", name: "Room 2", sort_order: 2 }),
      roomFromRow({ id: "a", name: "Room 1", sort_order: 1 }),
    ]);
    expect(rooms.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(rooms[0]?.active).toBe(true);
  });
});

describe("who can edit rooms", () => {
  it("is the owner and managers only", () => {
    expect(canEditRooms(["Owner"])).toBe(true);
    expect(canEditRooms(["Reception", "Manager"])).toBe(true);
    expect(canEditRooms(["Reception"])).toBe(false);
    expect(canEditRooms(["Housekeeping", "Finance/Admin"])).toBe(false);
  });
  it("shows a readable name for any amenity key", () => {
    expect(amenityLabel("hot_water")).toBe("Hot water");
    expect(amenityLabel("rooftop_bar")).toBe("Rooftop bar");
  });
});
