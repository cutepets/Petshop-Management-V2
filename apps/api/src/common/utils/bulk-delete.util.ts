import { BadRequestException, HttpException } from '@nestjs/common';

export interface BulkDeleteResult {
  success: true;
  deletedIds: string[];
  blocked: Array<{ id: string; reason: string }>;
}

const MAX_BULK_DELETE_IDS = 100;
const MAX_BULK_UPDATE_IDS = 100;

export function normalizeBulkDeleteIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) {
    throw new BadRequestException('ids phải là mang');
  }

  const normalized = [...new Set(ids.map((id) => String(id ?? '').trim()).filter(Boolean))];

  if (normalized.length === 0) {
    throw new BadRequestException('Vui long chon it nhat mot bản ghi');
  }

  if (normalized.length > MAX_BULK_DELETE_IDS) {
    throw new BadRequestException(`Chi được xoa toi da ${MAX_BULK_DELETE_IDS} bản ghi mỗi lần`);
  }

  return normalized;
}

export async function runBulkDelete(
  ids: string[],
  deleteOne: (id: string) => Promise<unknown>,
): Promise<BulkDeleteResult> {
  const deletedIds: string[] = [];
  const blocked: BulkDeleteResult['blocked'] = [];

  for (const id of ids) {
    try {
      await deleteOne(id);
      deletedIds.push(id);
    } catch (error: any) {
      const reason =
        error instanceof HttpException
          ? String(
              error.getResponse() && typeof error.getResponse() === 'object'
                ? ((error.getResponse() as any).message ?? error.message)
                : error.message,
            )
          : error?.message || 'Không the xoa bản ghi';
      blocked.push({ id, reason });
    }
  }

  return { success: true, deletedIds, blocked };
}

export function normalizeBulkUpdateIds(ids: unknown): string[] {
  const normalized = normalizeBulkDeleteIds(ids);

  if (normalized.length > MAX_BULK_UPDATE_IDS) {
    throw new BadRequestException(
      `Chỉ được cập nhật tối đa ${MAX_BULK_UPDATE_IDS} bản ghi mỗi lần`,
    );
  }

  return normalized;
}

export function sanitizeBulkUpdatePayload<T extends Record<string, unknown>>(
  updates: unknown,
  allowedKeys: readonly string[],
): Partial<T> {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    throw new BadRequestException('updates phải là object');
  }

  const payload: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      payload[key] = (updates as Record<string, unknown>)[key];
    }
  }

  if (Object.keys(payload).length === 0) {
    throw new BadRequestException('Vui long chon it nhat mot truong cần cập nhật');
  }

  return payload as Partial<T>;
}
