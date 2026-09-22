import { BadRequestException } from '@nestjs/common'
import { decryptSecret, encryptSecret } from '../../../common/utils/secret-box.util.js'
import type {
  BackupCatalogEntry,
  BackupDataBlockCatalogEntry,
  BackupModuleId,
} from './backup.types.js'

type BackupDbClient = Record<string, any>
export type BackupScope = { workspaceId: string }

type BackupModelSpec = {
  dataset: string
  delegate: string
  where?: Record<string, unknown>
  exportTransform?: (record: any) => any
  restoreTransform?: (record: any) => any
}

type BackupModuleExportResult = {
  datasets: Record<string, unknown[]>
  recordCounts: Record<string, number>
  containsSecrets: boolean
}

export interface BackupModuleDefinition {
  moduleId: BackupModuleId
  label: string
  moduleVersion: number
  dependencies: BackupModuleId[]
  keepsFileRefs: boolean
  supportedImportVersions: number[]
  export(db: BackupDbClient, scope?: BackupScope): Promise<BackupModuleExportResult>
  clearForRestore(db: BackupDbClient, scope?: BackupScope): Promise<void>
  restore(db: BackupDbClient, moduleVersion: number, datasets: Record<string, unknown[]>): Promise<void>
}

function getDelegate(db: BackupDbClient, delegate: string) {
  const target = db[delegate]
  if (!target) {
    throw new BadRequestException(`Không tìm thấy delegate Prisma cho ${delegate}`)
  }
  return target
}

function cloneRecord<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function createPrismaBackedModule(config: {
  moduleId: BackupModuleId
  label: string
  moduleVersion: number
  dependencies: BackupModuleId[]
  keepsFileRefs?: boolean
  models: BackupModelSpec[]
}) {
  const tenantWhere = (delegate: string, scope?: BackupScope) => {
    if (!scope) return undefined

    const workspace = { workspaceId: scope.workspaceId }
    const directWorkspaceDelegates = new Set([
      'bankTransferAccount',
      'cashbookCategory',
      'customer',
      'customerGroup',
      'moduleConfig',
      'paymentMethod',
      'paymentWebhookSecret',
      'priceBook',
      'printTemplate',
      'product',
      'service',
      'supplier',
      'systemConfig',
      'storedAsset',
      'category',
      'brand',
      'unit',
      'pet',
    ])
    const branchDelegates = new Set([
      'branch',
      'order',
      'groomingSession',
      'hotelStay',
      'stockReceipt',
      'stockReceiptReceive',
      'supplierPayment',
      'supplierReturn',
      'supplierReturnRefund',
      'stockTransaction',
      'branchStock',
      'transaction',
      'servicePrepayment',
      'paymentIntent',
      'shiftSession',
      'cashVaultEntry',
      'equipmentLocationPreset',
      'equipment',
      'stockCountSession',
      'staffSchedule',
      'attendanceRecord',
      'leaveRequest',
      'payrollPeriod',
      'productSalesDaily',
      'promotionRedemption',
      'hotelPriceRule',
    ])
    const relationScopes: Record<string, Record<string, unknown>> = {
      petWeightLog: { pet: workspace },
      petVaccination: { pet: workspace },
      petHealthNote: { pet: workspace },
      petTimeline: { pet: workspace },
      productVariant: { product: workspace },
      serviceVariant: { service: workspace },
      serviceWeightBand: { service: workspace },
      orderItem: { order: { branch: workspace } },
      orderPayment: { order: { branch: workspace } },
      orderTimeline: { order: { branch: workspace } },
      orderReturnRequest: { order: { branch: workspace } },
      orderReturnItem: { orderReturnRequest: { order: { branch: workspace } } },
      groomingTimeline: { session: { branch: workspace } },
      hotelStayTimeline: { stay: { branch: workspace } },
      hotelStayHealthLog: { stay: { branch: workspace } },
      hotelStayChargeLine: { hotelStay: { branch: workspace } },
      hotelStayAdjustment: { hotelStay: { branch: workspace } },
      stockReceiptItem: { receipt: { branch: workspace } },
      stockReceiptReceiveItem: { receive: { branch: workspace } },
      supplierPaymentAllocation: { payment: { branch: workspace } },
      supplierReturnItem: { supplierReturn: { branch: workspace } },
      storedAssetReference: { asset: workspace },
      customerPointHistory: { customer: workspace },
    }

    if (directWorkspaceDelegates.has(delegate)) return workspace
    if (branchDelegates.has(delegate)) return { branch: workspace }
    if (relationScopes[delegate]) return relationScopes[delegate]

    throw new BadRequestException(
      `Backup module chua co tenant scope cho dataset ${delegate}`,
    )
  }

  const scopedArgs = (model: BackupModelSpec, scope?: BackupScope) => {
    const where = tenantWhere(model.delegate, scope)
    if (!model.where && !where) return undefined
    if (!where) return { where: model.where }
    if (!model.where) return { where }
    return { where: { AND: [model.where, where] } }
  }

  const definition: BackupModuleDefinition = {
    moduleId: config.moduleId,
    label: config.label,
    moduleVersion: config.moduleVersion,
    dependencies: config.dependencies,
    keepsFileRefs: config.keepsFileRefs ?? false,
    supportedImportVersions: [config.moduleVersion],
    async export(db, scope) {
      const datasets: Record<string, unknown[]> = {}
      const recordCounts: Record<string, number> = {}
      let containsSecrets = false

      for (const model of config.models) {
        const delegate = getDelegate(db, model.delegate)
        const records = await delegate.findMany(scopedArgs(model, scope))
        const normalized = records.map((record: any) => {
          const transformed = model.exportTransform
            ? model.exportTransform(record)
            : cloneRecord(record)

          if (
            transformed &&
            (transformed.googleAuthClientSecret ||
              transformed.googleDriveServiceAccountJson)
          ) {
            containsSecrets = true
          }

          return transformed
        })

        datasets[model.dataset] = normalized
        recordCounts[model.dataset] = normalized.length
      }

      return {
        datasets,
        recordCounts,
        containsSecrets,
      }
    },
    async clearForRestore(db, scope) {
      for (const model of [...config.models].reverse()) {
        const delegate = getDelegate(db, model.delegate)
        await delegate.deleteMany(scopedArgs(model, scope))
      }
    },
    async restore(db, moduleVersion, datasets) {
      if (!definition.supportedImportVersions.includes(moduleVersion)) {
        throw new BadRequestException(
          `Module ${config.moduleId} version ${moduleVersion} không được hỗ trợ`,
        )
      }

      for (const model of config.models) {
        const delegate = getDelegate(db, model.delegate)
        const rawRecords = Array.isArray(datasets[model.dataset])
          ? (datasets[model.dataset] as any[])
          : []

        if (rawRecords.length === 0) {
          continue
        }

        const data = rawRecords.map((record) =>
          model.restoreTransform ? model.restoreTransform(record) : cloneRecord(record),
        )

        await delegate.createMany({ data })
      }
    },
  }

  return definition
}

function exportSystemConfig(record: any) {
  const cloned = cloneRecord(record)
  const googleAuthClientSecret = cloned.googleAuthClientSecretEnc
    ? decryptSecret(cloned.googleAuthClientSecretEnc)
    : null
  const googleDriveServiceAccountJson = cloned.googleDriveServiceAccountEnc
    ? decryptSecret(cloned.googleDriveServiceAccountEnc)
    : null
  const googleDriveOAuthRefreshToken = cloned.googleDriveOAuthRefreshTokenEnc
    ? decryptSecret(cloned.googleDriveOAuthRefreshTokenEnc)
    : null

  delete cloned.googleAuthClientSecretEnc
  delete cloned.googleDriveServiceAccountEnc
  delete cloned.googleDriveOAuthRefreshTokenEnc

  return {
    ...cloned,
    googleAuthClientSecret,
    googleDriveServiceAccountJson,
    googleDriveOAuthRefreshToken,
  }
}

function restoreSystemConfig(record: any) {
  const cloned = cloneRecord(record)
  const googleAuthClientSecret = cloned.googleAuthClientSecret ?? null
  const googleDriveServiceAccountJson = cloned.googleDriveServiceAccountJson ?? null
  const googleDriveOAuthRefreshToken = cloned.googleDriveOAuthRefreshToken ?? null

  delete cloned.googleAuthClientSecret
  delete cloned.googleDriveServiceAccountJson
  delete cloned.googleDriveOAuthRefreshToken

  return {
    ...cloned,
    googleAuthClientSecretEnc: googleAuthClientSecret
      ? encryptSecret(String(googleAuthClientSecret))
      : null,
    googleDriveServiceAccountEnc: googleDriveServiceAccountJson
      ? encryptSecret(String(googleDriveServiceAccountJson))
      : null,
    googleDriveOAuthRefreshTokenEnc: googleDriveOAuthRefreshToken
      ? encryptSecret(String(googleDriveOAuthRefreshToken))
      : null,
  }
}

const registry = [
  createPrismaBackedModule({
    moduleId: 'core.settings',
    label: 'Cấu hình hệ thống',
    moduleVersion: 1,
    dependencies: [],
    keepsFileRefs: true,
    models: [
      {
        dataset: 'systemConfig',
        delegate: 'systemConfig',
        exportTransform: exportSystemConfig,
        restoreTransform: restoreSystemConfig,
      },
      { dataset: 'printTemplate', delegate: 'printTemplate' },
      { dataset: 'moduleConfig', delegate: 'moduleConfig' },
      {
        dataset: 'storedAsset',
        delegate: 'storedAsset',
        where: {
          category: {
            not: 'backup',
          },
        },
      },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'finance.configuration',
    label: 'Cấu hình tài chính',
    moduleVersion: 1,
    dependencies: [],
    keepsFileRefs: false,
    models: [
      { dataset: 'cashbookCategory', delegate: 'cashbookCategory' },
      { dataset: 'bankTransferAccount', delegate: 'bankTransferAccount' },
      { dataset: 'paymentMethod', delegate: 'paymentMethod', where: { isSystem: false } },
      { dataset: 'paymentWebhookSecret', delegate: 'paymentWebhookSecret' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'core.organization',
    label: 'Tổ chức và người dùng',
    moduleVersion: 1,
    dependencies: [],
    keepsFileRefs: true,
    models: [
      { dataset: 'branch', delegate: 'branch' },
      { dataset: 'role', delegate: 'role' },
      { dataset: 'user', delegate: 'user' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'crm.contacts',
    label: 'Khách hàng và đối tượng',
    moduleVersion: 1,
    dependencies: ['core.organization'],
    keepsFileRefs: true,
    models: [
      { dataset: 'customerGroup', delegate: 'customerGroup' },
      { dataset: 'customer', delegate: 'customer' },
      { dataset: 'pet', delegate: 'pet' },
      { dataset: 'petWeightLog', delegate: 'petWeightLog' },
      { dataset: 'petVaccination', delegate: 'petVaccination' },
      { dataset: 'petHealthNote', delegate: 'petHealthNote' },
      { dataset: 'petTimeline', delegate: 'petTimeline' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'catalog.items',
    label: 'Danh mục và dịch vụ',
    moduleVersion: 1,
    dependencies: [],
    keepsFileRefs: true,
    models: [
      { dataset: 'category', delegate: 'category' },
      { dataset: 'brand', delegate: 'brand' },
      { dataset: 'unit', delegate: 'unit' },
      { dataset: 'priceBook', delegate: 'priceBook' },
      { dataset: 'service', delegate: 'service' },
      { dataset: 'serviceVariant', delegate: 'serviceVariant' },
      { dataset: 'serviceWeightBand', delegate: 'serviceWeightBand' },
      { dataset: 'hotelRateTable', delegate: 'hotelRateTable' },
      { dataset: 'cage', delegate: 'cage' },
      { dataset: 'hotelPriceRule', delegate: 'hotelPriceRule' },
      { dataset: 'spaPriceRule', delegate: 'spaPriceRule' },
      { dataset: 'holidayCalendarDate', delegate: 'holidayCalendarDate' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'inventory.stock',
    label: 'Tồn kho và nhập xuất',
    moduleVersion: 1,
    dependencies: ['core.organization', 'catalog.items'],
    keepsFileRefs: true,
    models: [
      { dataset: 'supplier', delegate: 'supplier' },
      { dataset: 'product', delegate: 'product' },
      { dataset: 'productVariant', delegate: 'productVariant' },
      { dataset: 'branchStock', delegate: 'branchStock' },
      { dataset: 'stockReceipt', delegate: 'stockReceipt' },
      { dataset: 'stockReceiptItem', delegate: 'stockReceiptItem' },
      { dataset: 'stockReceiptReceive', delegate: 'stockReceiptReceive' },
      { dataset: 'stockReceiptReceiveItem', delegate: 'stockReceiptReceiveItem' },
      { dataset: 'supplierPayment', delegate: 'supplierPayment' },
      { dataset: 'supplierPaymentAllocation', delegate: 'supplierPaymentAllocation' },
      { dataset: 'supplierReturn', delegate: 'supplierReturn' },
      { dataset: 'supplierReturnItem', delegate: 'supplierReturnItem' },
      { dataset: 'supplierReturnRefund', delegate: 'supplierReturnRefund' },
      { dataset: 'stockTransaction', delegate: 'stockTransaction' },
      { dataset: 'productSalesDaily', delegate: 'productSalesDaily' },
      { dataset: 'stockCountSession', delegate: 'stockCountSession' },
      { dataset: 'stockCountShiftSession', delegate: 'stockCountShiftSession' },
      { dataset: 'stockCountItem', delegate: 'stockCountItem' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'operations.commerce',
    label: 'Vận hành giao dịch',
    moduleVersion: 1,
    dependencies: [
      'finance.configuration',
      'core.organization',
      'crm.contacts',
      'catalog.items',
    ],
    keepsFileRefs: true,
    models: [
      { dataset: 'order', delegate: 'order' },
      { dataset: 'groomingSession', delegate: 'groomingSession' },
      { dataset: 'hotelStay', delegate: 'hotelStay' },
      { dataset: 'shiftSession', delegate: 'shiftSession' },
      { dataset: 'paymentIntent', delegate: 'paymentIntent' },
      { dataset: 'bankTransaction', delegate: 'bankTransaction' },
      { dataset: 'paymentWebhookEvent', delegate: 'paymentWebhookEvent' },
      { dataset: 'orderItem', delegate: 'orderItem' },
      { dataset: 'orderPayment', delegate: 'orderPayment' },
      { dataset: 'orderTimeline', delegate: 'orderTimeline' },
      { dataset: 'groomingTimeline', delegate: 'groomingTimeline' },
      { dataset: 'hotelStayTimeline', delegate: 'hotelStayTimeline' },
      { dataset: 'hotelStayHealthLog', delegate: 'hotelStayHealthLog' },
      { dataset: 'hotelStayChargeLine', delegate: 'hotelStayChargeLine' },
      { dataset: 'hotelStayAdjustment', delegate: 'hotelStayAdjustment' },
      { dataset: 'orderReturnRequest', delegate: 'orderReturnRequest' },
      { dataset: 'orderReturnItem', delegate: 'orderReturnItem' },
      { dataset: 'transaction', delegate: 'transaction' },
      { dataset: 'cashVaultEntry', delegate: 'cashVaultEntry' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'hr.workforce',
    label: 'Nhân sự và công lương',
    moduleVersion: 1,
    dependencies: ['core.organization'],
    keepsFileRefs: true,
    models: [
      { dataset: 'staffSchedule', delegate: 'staffSchedule' },
      { dataset: 'leaveRequest', delegate: 'leaveRequest' },
      { dataset: 'attendanceRecord', delegate: 'attendanceRecord' },
      { dataset: 'payrollPeriod', delegate: 'payrollPeriod' },
      { dataset: 'payrollSlip', delegate: 'payrollSlip' },
      { dataset: 'payrollLineItem', delegate: 'payrollLineItem' },
      { dataset: 'faceEmbedding', delegate: 'faceEmbedding' },
      { dataset: 'employeeDocument', delegate: 'employeeDocument' },
    ],
  }),
  createPrismaBackedModule({
    moduleId: 'assets.equipment',
    label: 'Tài sản và thiết bị',
    moduleVersion: 1,
    dependencies: ['core.organization'],
    keepsFileRefs: true,
    models: [
      { dataset: 'equipmentCategory', delegate: 'equipmentCategory' },
      { dataset: 'equipmentLocationPreset', delegate: 'equipmentLocationPreset' },
      { dataset: 'equipment', delegate: 'equipment' },
      { dataset: 'equipmentHistory', delegate: 'equipmentHistory' },
    ],
  }),
] satisfies BackupModuleDefinition[]

const dataBlocks = [
  {
    blockId: 'configuration',
    label: 'Cấu hình hệ thống và cấu hình ở các mục',
    description:
      'Cấu hình hệ thống, mẫu in, cấu hình module, thanh toán, thu chi, danh mục, dịch vụ, bảng giá, lồng/phòng và quy tắc giá.',
    moduleIds: ['core.settings', 'finance.configuration', 'catalog.items'],
  },
  {
    blockId: 'staff_equipment',
    label: 'Nhân viên, chấm công, bảng lương, thưởng phạt, trang thiết bị',
    description:
      'Chi nhánh, vai trò, tài khoản, lịch làm, nghỉ phép, chấm công, bảng lương, dòng thưởng phạt và trang thiết bị.',
    moduleIds: ['core.organization', 'hr.workforce', 'assets.equipment'],
  },
  {
    blockId: 'customers_pets',
    label: 'Khách hàng, thú cưng, điểm',
    description:
      'Nhóm khách hàng, hồ sơ khách hàng, thú cưng, lịch sử cân nặng, tiêm phòng, ghi chú sức khỏe, timeline và điểm theo ranh giới dữ liệu hiện có.',
    moduleIds: ['crm.contacts'],
  },
  {
    blockId: 'operations',
    label: 'Đơn hàng, thu chi, grooming, hotel',
    description:
      'Đơn hàng, thanh toán, thu chi, giao dịch ngân hàng, grooming, hotel, trả hàng, timeline và két tiền.',
    moduleIds: ['operations.commerce'],
  },
] satisfies BackupDataBlockCatalogEntry[]

const registryMap = new Map(registry.map((entry) => [entry.moduleId, entry]))

const reverseDependencyMap = registry.reduce<Record<string, BackupModuleId[]>>((acc, entry) => {
  acc[entry.moduleId] = []
  return acc
}, {})

for (const entry of registry) {
  for (const dependency of entry.dependencies) {
    reverseDependencyMap[dependency] = [
      ...(reverseDependencyMap[dependency] ?? []),
      entry.moduleId,
    ]
  }
}

export function getBackupModuleRegistry() {
  return registry
}

export function getBackupModuleDefinition(moduleId: string) {
  return registryMap.get(moduleId as BackupModuleId) ?? null
}

export function getBackupCatalogEntries(): BackupCatalogEntry[] {
  return registry.map((entry) => ({
    moduleId: entry.moduleId,
    label: entry.label,
    moduleVersion: entry.moduleVersion,
    dependencies: [...entry.dependencies],
    requiredBy: [...(reverseDependencyMap[entry.moduleId] ?? [])],
    keepsFileRefs: entry.keepsFileRefs,
    supportedImportVersions: [...entry.supportedImportVersions],
  }))
}

export function getBackupDataBlockCatalogEntries(): BackupDataBlockCatalogEntry[] {
  return dataBlocks.map((entry) => ({
    blockId: entry.blockId,
    label: entry.label,
    description: entry.description,
    moduleIds: [...entry.moduleIds],
  }))
}

export function getReverseDependencies(moduleId: string) {
  return [...(reverseDependencyMap[moduleId] ?? [])]
}
