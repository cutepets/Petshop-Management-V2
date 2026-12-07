export function canCancelHotelStayInDialog({
  status,
  canUpdate,
}: {
  status?: string | null;
  canUpdate: boolean;
}) {
  return Boolean(canUpdate && status && !['CHECKED_OUT', 'CANCELLED'].includes(status));
}

export function buildHotelStayCancelNotes(reason: string, existingNotes?: string | null) {
  const cancelReason = reason.trim();
  const previousNotes = (existingNotes ?? '').trim();
  return cancelReason
    ? [`Lý do hủy: ${cancelReason}`, previousNotes].filter(Boolean).join('\n\n')
    : previousNotes;
}
