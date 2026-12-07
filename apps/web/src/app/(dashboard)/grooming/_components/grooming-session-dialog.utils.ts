const GROOMING_CANCEL_PERMISSIONS = [
  'grooming.update',
  'grooming.start',
  'grooming.complete',
  'grooming.cancel',
];

export function canCancelGroomingSessionInDialog({
  isEditing,
  status,
  permissions,
}: {
  isEditing: boolean;
  status?: string | null;
  permissions: string[];
}) {
  if (!isEditing || status === 'CANCELLED') return false;
  return GROOMING_CANCEL_PERMISSIONS.some((permission) => permissions.includes(permission));
}
