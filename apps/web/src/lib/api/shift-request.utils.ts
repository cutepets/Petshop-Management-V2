import type { ShiftListParams } from './shift.api';

const branchScopedHeaders = {
  'X-Use-Branch-Scope': 'true',
};

export function buildShiftListRequestConfig(
  params: ShiftListParams,
  options?: { omitBranchScope?: boolean },
) {
  return {
    params,
    ...(options?.omitBranchScope ? {} : { headers: branchScopedHeaders }),
  };
}
