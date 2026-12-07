export function getSuggestedHotelPrepaymentAmount(params: {
  cartTotalHotelLike: number;
  hotelPetCount: number;
}) {
  const hotelCartTotal = Math.max(0, Number(params.cartTotalHotelLike) || 0);
  const hotelPetCount = Math.max(0, Math.floor(Number(params.hotelPetCount) || 0));

  return Math.max(200_000 * Math.max(1, hotelPetCount), hotelCartTotal);
}

export function buildSuggestedHotelSlotAssignments(
  pets: Array<{ petId: string }>,
  stays: Array<{ slotIndex?: number | null }> | undefined,
  slotCount = 24,
) {
  const occupied = new Set(
    (stays ?? [])
      .map((stay) => stay.slotIndex)
      .filter(
        (slotIndex): slotIndex is number => Number.isInteger(slotIndex) && Number(slotIndex) >= 0,
      ),
  );

  return pets.map((pet) => {
    let nextSlotIndex: number | null = null;
    for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
      if (!occupied.has(slotIndex)) {
        nextSlotIndex = slotIndex;
        occupied.add(slotIndex);
        break;
      }
    }

    return {
      petId: pet.petId,
      slotIndex: nextSlotIndex,
    };
  });
}

export function hasHotelCheckInDraftReady(
  draft:
    | {
        petId?: string;
        checkInNow?: boolean;
        slotIndex?: number | null;
      }
    | undefined,
) {
  return Boolean(
    draft?.petId &&
      draft?.checkInNow === true &&
      draft?.slotIndex !== undefined &&
      draft?.slotIndex !== null,
  );
}
