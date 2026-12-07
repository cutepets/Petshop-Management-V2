import { BadRequestException } from '@nestjs/common';

export type GroupedHotelEntry = {
  item: any;
  orderItem: { id: string; hotelStayId?: string | null };
  existingStayId?: string | null;
};

export function normalizeHotelLineType(value?: string | null): 'REGULAR' | 'HOLIDAY' {
  return value === 'HOLIDAY' ? 'HOLIDAY' : 'REGULAR';
}

export function parseOptionalHotelDate(value?: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parseHotelDateOrThrow(value: string | null | undefined, field: string): Date {
  const parsed = parseOptionalHotelDate(value);
  if (!parsed) {
    throw new BadRequestException(`${field} is invalid or missing.`);
  }
  return parsed;
}

function isHotelExtraEntry(entry: GroupedHotelEntry) {
  const details = entry.item.hotelDetails;
  return details?.serviceRole === 'EXTRA' || details?.pricingSnapshot?.serviceRole === 'EXTRA';
}

export function buildGroupedHotelStayPlan(entries: GroupedHotelEntry[]) {
  const sortedGroupItems = [...entries].sort((left, right) => {
    const roleRank = Number(isHotelExtraEntry(left)) - Number(isHotelExtraEntry(right));
    if (roleRank !== 0) return roleRank;

    const leftIndex = left.item.hotelDetails?.chargeLineIndex;
    const rightIndex = right.item.hotelDetails?.chargeLineIndex;
    return (leftIndex ?? 0) - (rightIndex ?? 0);
  });
  const mainGroupItems = sortedGroupItems.filter((entry) => !isHotelExtraEntry(entry));
  const extraGroupItems = sortedGroupItems.filter(isHotelExtraEntry);
  const first = mainGroupItems[0];
  if (!first?.item.hotelDetails) {
    throw new BadRequestException('Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính.');
  }

  const firstDetails = first.item.hotelDetails;
  const checkInDate = parseHotelDateOrThrow(firstDetails.checkInDate, 'hotel.checkInDate');
  const estimatedCheckOutDate = parseOptionalHotelDate(firstDetails.estimatedCheckOut);
  const checkOutDate =
    estimatedCheckOutDate ?? parseHotelDateOrThrow(firstDetails.checkOutDate, 'hotel.checkOutDate');
  const totalPrice = sortedGroupItems.reduce(
    (sum, entry) =>
      sum + entry.item.unitPrice * entry.item.quantity - (entry.item.discountItem ?? 0),
    0,
  );
  const totalDays = mainGroupItems.reduce(
    (sum, entry) =>
      sum + Number(entry.item.hotelDetails?.chargeQuantityDays ?? entry.item.quantity ?? 0),
    0,
  );
  const chargeLineTypes = mainGroupItems.map((entry) =>
    normalizeHotelLineType(
      entry.item.hotelDetails?.chargeDayType ?? entry.item.hotelDetails?.lineType,
    ),
  );
  const displayLineType =
    chargeLineTypes.length > 0 && chargeLineTypes.every((lineType) => lineType === 'HOLIDAY')
      ? 'HOLIDAY'
      : 'REGULAR';
  const toPriceLine = (entry: GroupedHotelEntry, index: number) => {
    const details = entry.item.hotelDetails;
    const isExtraLine = isHotelExtraEntry(entry);
    const quantityDays = Number(
      isExtraLine
        ? (entry.item.quantity ?? 0)
        : (details.chargeQuantityDays ?? entry.item.quantity ?? 0),
    );
    const unitPrice = Number(details.chargeUnitPrice ?? entry.item.unitPrice ?? 0);
    const subtotal = Number(
      isExtraLine
        ? entry.item.unitPrice * entry.item.quantity - (entry.item.discountItem ?? 0)
        : (details.chargeSubtotal ??
            entry.item.unitPrice * entry.item.quantity - (entry.item.discountItem ?? 0)),
    );

    return {
      label: details.chargeLineLabel ?? entry.item.description,
      dayType: normalizeHotelLineType(details.chargeDayType ?? details.lineType),
      quantityDays,
      unitPrice,
      subtotal,
      sortOrder: details.chargeLineIndex ?? index,
      weightBandId: details.chargeWeightBandId || null,
      pricingSnapshot: {
        source: 'POS_HOTEL_CHARGE_LINE',
        bookingGroupKey: details.bookingGroupKey ?? null,
        weightBandLabel: details.chargeWeightBandLabel ?? null,
        orderItemId: entry.orderItem.id,
      },
    };
  };
  const chargeLines = mainGroupItems.map(toPriceLine);
  const extraServices = extraGroupItems.map(toPriceLine);
  const pricingSnapshot = {
    source: 'POS_HOTEL_CHARGE_LINES',
    bookingGroupKey: firstDetails.bookingGroupKey ?? null,
    chargeLines: chargeLines.map((line) => ({
      label: line.label,
      dayType: line.dayType,
      quantityDays: line.quantityDays,
      unitPrice: line.unitPrice,
      subtotal: line.subtotal,
      weightBandId: line.weightBandId,
    })),
    extraServices: extraServices.map((line) => ({
      label: line.label,
      dayType: line.dayType,
      quantityDays: line.quantityDays,
      unitPrice: line.unitPrice,
      subtotal: line.subtotal,
      weightBandId: line.weightBandId,
    })),
  };
  const breakdownSnapshot = {
    totalDays,
    totalPrice,
    chargeLines: pricingSnapshot.chargeLines,
    extraServices: pricingSnapshot.extraServices,
  };

  return {
    sortedGroupItems,
    first,
    firstDetails,
    checkInDate,
    checkOutDate,
    estimatedCheckOutDate,
    totalPrice,
    totalDays,
    displayLineType,
    chargeLines,
    pricingSnapshot,
    breakdownSnapshot,
  };
}
