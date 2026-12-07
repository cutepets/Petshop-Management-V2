type HotelCheckInPetAssignment = {
  petId: string;
  slotIndex: number;
  estimatedCheckOut?: string;
  accessories?: string;
  notes?: string;
};

type HotelCheckInConfirmation = {
  checkedInAt: string;
  depositAmount: number;
  paymentMethod?: string;
  paymentAccountId?: string;
  paymentAccountLabel?: string;
  petAssignments: HotelCheckInPetAssignment[];
};

type OrderItemLike = {
  type?: string;
  petId?: string;
  hotelDetails?: {
    petId?: string;
    checkOutDate?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export function buildHotelCheckInAssignmentMap(confirmation?: HotelCheckInConfirmation | null) {
  return new Map(
    (confirmation?.petAssignments ?? []).map(
      (assignment) => [assignment.petId, assignment] as const,
    ),
  );
}

export function applyHotelCheckInConfirmationToItems<T extends OrderItemLike>(
  items: T[],
  confirmation?: HotelCheckInConfirmation | null,
) {
  if (!confirmation) return items;

  const assignmentMap = buildHotelCheckInAssignmentMap(confirmation);
  const checkedInAt = confirmation.checkedInAt;
  const checkedInDate = new Date(checkedInAt);

  return items.map((item) => {
    if (item.type !== 'hotel' && !item.hotelDetails) return item;
    const petId = item.hotelDetails?.petId ?? item.petId;
    if (!petId) return item;

    const assignment = assignmentMap.get(petId);
    if (!assignment) return item;

    const fallbackCheckOutDate = !Number.isNaN(checkedInDate.getTime())
      ? new Date(
          checkedInDate.getTime() +
            Math.max(1, Number(item.quantity ?? 1) || 1) * 24 * 60 * 60 * 1000,
        ).toISOString()
      : undefined;
    const checkInDate =
      (item.hotelDetails?.checkInDate as string | undefined) ??
      item.hotelDetails?.checkIn ??
      checkedInAt;
    const checkOutDate =
      assignment.estimatedCheckOut ??
      item.hotelDetails?.checkOutDate ??
      (item.hotelDetails?.checkOut as string | undefined) ??
      fallbackCheckOutDate;

    return {
      ...item,
      hotelDetails: {
        ...item.hotelDetails,
        petId,
        checkIn: checkInDate,
        checkInDate,
        checkOut: checkOutDate,
        checkOutDate,
        checkInNow: true,
        checkedInAt: confirmation.checkedInAt,
        slotIndex: assignment.slotIndex,
        ...(assignment.estimatedCheckOut
          ? { estimatedCheckOut: assignment.estimatedCheckOut }
          : {}),
        accessories: assignment.accessories,
        notes: assignment.notes,
      },
    };
  });
}

export function getPrimaryHotelPetId(
  items: OrderItemLike[],
  confirmation?: HotelCheckInConfirmation | null,
) {
  const firstAssignedPetId = confirmation?.petAssignments?.[0]?.petId;
  if (firstAssignedPetId) return firstAssignedPetId;

  return (
    items.find((item) => item.hotelDetails?.petId)?.hotelDetails?.petId ??
    items.find((item) => item.petId)?.petId ??
    undefined
  );
}

export function splitDepositAcrossTargets(totalAmount: number, targetCount: number) {
  const safeAmount = Math.max(0, Math.round(Number(totalAmount) || 0));
  const safeTargetCount = Math.max(0, Math.floor(Number(targetCount) || 0));
  if (safeAmount <= 0 || safeTargetCount <= 0) return [];

  const baseAmount = Math.floor(safeAmount / safeTargetCount);
  let remainder = safeAmount - baseAmount * safeTargetCount;

  return Array.from({ length: safeTargetCount }, () => {
    const nextAmount = baseAmount + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return nextAmount;
  });
}
