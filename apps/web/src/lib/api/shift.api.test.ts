const assert = require('node:assert/strict')
const { buildShiftListRequestConfig } = require('./shift-request.utils.ts')

assert.deepEqual(buildShiftListRequestConfig({ reviewStatus: 'ALL' }), {
  params: { reviewStatus: 'ALL' },
  headers: { 'X-Use-Branch-Scope': 'true' },
})

assert.deepEqual(
  buildShiftListRequestConfig({ reviewStatus: 'ALL' }, { omitBranchScope: true }),
  {
    params: { reviewStatus: 'ALL' },
  },
)
