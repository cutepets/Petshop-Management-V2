const DEFAULT_SLOT_COUNT = 24;

export function findFirstEmptyHotelSlot(
  stays: Array<{ slotIndex?: number | null }> | undefined,
  slotCount = DEFAULT_SLOT_COUNT,
) {
  const occupied = new Set(
    (stays ?? [])
      .map((stay) => stay.slotIndex)
      .filter(
        (slotIndex): slotIndex is number => Number.isInteger(slotIndex) && Number(slotIndex) >= 0,
      ),
  );

  for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
    if (!occupied.has(slotIndex)) return slotIndex;
  }

  return null;
}
