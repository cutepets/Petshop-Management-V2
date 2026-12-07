type HotelStayPaymentStatusLike = 'UNPAID' | 'PARTIAL' | 'PAID' | 'COMPLETED';

const HALF_DAY_HOURS = 12;
const SHORT_STAY_FULL_DAY_THRESHOLD_HOURS = 3;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

export function getHotelStayPaymentStatus(stay: {
  paymentStatus?: HotelStayPaymentStatusLike | null;
  order?: {
    paymentStatus?: string | null;
  } | null;
}): HotelStayPaymentStatusLike | string | null | undefined {
  return stay.order?.paymentStatus ?? stay.paymentStatus;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_IN_MS);
}

function getChargeUnitsForSegment(start: Date, end: Date) {
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;

  const hours = diffMs / (1000 * 60 * 60);
  return hours <= HALF_DAY_HOURS ? 0.5 : 1;
}

function getChargeUnitsForShortStay(start: Date, end: Date) {
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;

  const hours = diffMs / (1000 * 60 * 60);
  return hours < SHORT_STAY_FULL_DAY_THRESHOLD_HOURS ? 0.5 : 1;
}

function calculateHotelChargeUnits(checkInValue?: string | null, checkOutValue?: string | null) {
  if (!checkInValue) return null;

  const start = new Date(checkInValue);
  const end = checkOutValue ? new Date(checkOutValue) : new Date();
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end.getTime() < start.getTime()
  ) {
    return null;
  }

  const totalDurationMs = end.getTime() - start.getTime();
  if (totalDurationMs < DAY_IN_MS) {
    return getChargeUnitsForShortStay(start, end);
  }

  let total = 0;
  let cursor = startOfDay(start);
  while (cursor < end) {
    const nextDay = addDays(cursor, 1);
    const segmentStart = start > cursor ? start : cursor;
    const segmentEnd = end < nextDay ? end : nextDay;
    total += getChargeUnitsForSegment(segmentStart, segmentEnd);
    cursor = nextDay;
  }

  return Math.round(total * 10) / 10;
}

function getActualCheckIn(stay: {
  status?: string | null;
  checkedInAt?: string | null;
  checkIn?: string | null;
}) {
  if (!stay || stay.status === 'BOOKED') return null;
  return stay.checkedInAt ?? stay.checkIn ?? null;
}

function getActualCheckOut(stay: {
  status?: string | null;
  checkOutActual?: string | null;
  checkOut?: string | null;
}) {
  if (!stay || stay.status !== 'CHECKED_OUT') return null;
  return stay.checkOutActual ?? stay.checkOut ?? null;
}

export function getHotelStayDisplayDays(stay: {
  status?: string | null;
  checkIn?: string | null;
  checkedInAt?: string | null;
  checkOut?: string | null;
  checkOutActual?: string | null;
  estimatedCheckOut?: string | null;
}) {
  const startValue = getActualCheckIn(stay) ?? stay.checkIn;
  const endValue =
    getActualCheckOut(stay) ??
    (stay.status === 'CHECKED_IN' ? null : (stay.estimatedCheckOut ?? stay.checkOut));
  return calculateHotelChargeUnits(startValue, endValue) ?? 1;
}
