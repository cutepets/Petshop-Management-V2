export function shouldShowGroomingKanbanColumn(
  status: string,
  visibleSessionCount: number,
  isLoading: boolean,
) {
  if (isLoading) return true;
  if ((status === 'BOOKED' || status === 'CANCELLED') && visibleSessionCount === 0) return false;
  return true;
}
