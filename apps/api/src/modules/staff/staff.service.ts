import { Injectable, ConflictException, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common'
import * as bcrypt from 'bcryptjs'
import { DatabaseService } from '../../database/database.service.js'
import type { AuthUser } from '@petshop/shared'
import { type DocumentType, EmploymentType, StaffStatus } from '@petshop/database'
import {
  DOCUMENT_UPLOAD_EXTENSIONS,
  DOCUMENT_UPLOAD_MIME_TYPES,
  validateUploadedFile,
} from '../../common/utils/upload.util.js'
import { normalizeBulkDeleteIds, runBulkDelete } from '../../common/utils/bulk-delete.util.js'

const ROOT_SYSTEM_USERNAME = 'superadmin'

export interface CreateStaffDto {
  username: string
  password?: string
  fullName: string
  role?: string
  phone?: string
  email?: string
  branchId?: string
  authorizedBranchIds?: string[]

  gender?: string
  dob?: string
  identityCode?: string
  emergencyContactTitle?: string
  emergencyContactPhone?: string
  shiftStart?: string
  shiftEnd?: string
  baseSalary?: number
  spaCommissionRate?: number
  salaryBankName?: string
  salaryBankAccount?: string
  employmentType?: string
  joinDate?: string
}

export interface UpdateStaffDto {
  fullName?: string
  role?: string
  status?: string
  phone?: string
  email?: string
  branchId?: string
  authorizedBranchIds?: string[]

  gender?: string
  dob?: string
  identityCode?: string
  emergencyContactTitle?: string
  emergencyContactPhone?: string
  shiftStart?: string
  shiftEnd?: string
  baseSalary?: number
  spaCommissionRate?: number
  salaryBankName?: string
  salaryBankAccount?: string
  employmentType?: string
  joinDate?: string
  password?: string
  avatar?: string
}

export interface UpdateSelfStaffDto {
  avatar?: string
  password?: string
  salaryBankName?: string
  salaryBankAccount?: string
}

export interface BulkUpdateStaffDto {
  branchId?: string | null
  shiftStart?: string | null
  shiftEnd?: string | null
  baseSalary?: number | null
  employmentType?: string
}

@Injectable()
export class StaffService {
  constructor(private readonly db: DatabaseService) { }

  private workspaceUserScope(workspaceId?: string | null) {
    return workspaceId
      ? { workspaceMemberships: { some: { workspaceId, status: 'ACTIVE' } } }
      : {}
  }

  private async assertWorkspaceBranches(workspaceId: string | null | undefined, branchIds: Array<string | null | undefined>) {
    if (!workspaceId) return
    const ids = [...new Set(branchIds.filter((id): id is string => Boolean(id)))]
    if (!ids.length) return

    const branches = await (this.db as any).branch.findMany({
      where: { id: { in: ids }, workspaceId },
      select: { id: true },
    })
    if (branches.length !== ids.length) {
      throw new ForbiddenException('Chi nhánh phải thuộc workspace đang hoạt động')
    }
  }

  async findAll(workspaceId?: string | null) {
    return this.db.user.findMany({
      where: { username: { not: ROOT_SYSTEM_USERNAME }, ...this.workspaceUserScope(workspaceId) },
      select: {
        id: true, username: true, fullName: true,
        role: true, status: true, phone: true, email: true, avatar: true, createdAt: true,
        gender: true, dob: true, identityCode: true, emergencyContactTitle: true, emergencyContactPhone: true,
        employmentType: true, joinDate: true, shiftStart: true, shiftEnd: true, baseSalary: true, spaCommissionRate: true,
        salaryBankName: true, salaryBankAccount: true, branchId: true,
        branch: { select: { id: true, name: true } },
        authorizedBranches: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
  }

  async findById(idOrUsername: string, workspaceId?: string | null) {
    const user = await this.db.user.findFirst({
      where: {
        OR: [{ id: idOrUsername }, { username: idOrUsername }],
        ...this.workspaceUserScope(workspaceId),
      },
      select: {
        id: true, username: true, fullName: true,
        role: true, status: true, phone: true, email: true, avatar: true,
        branchId: true, branch: { select: { id: true, name: true } }, joinDate: true, createdAt: true,
        gender: true, dob: true, identityCode: true, emergencyContactTitle: true, emergencyContactPhone: true,
        shiftStart: true, shiftEnd: true, baseSalary: true, spaCommissionRate: true,
        salaryBankName: true, salaryBankAccount: true, employmentType: true,
        authorizedBranches: { select: { id: true, name: true } },
      },
    })
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên')
    return user
  }

  async create(dto: CreateStaffDto, workspaceId?: string | null) {
    const exists = await this.db.user.findFirst({
      where: {
        OR: [
          { username: dto.username },
          ...(dto.phone ? [{ phone: dto.phone }] : [])
        ],
      },
    })
    if (exists) {
      if (dto.phone && exists.phone === dto.phone) {
        throw new ConflictException('Số điện thoại đã được sử dụng bởi người khác')
      }
      throw new ConflictException('Username hoặc số điện thoại đã tồn tại')
    }

    await this.assertAssignableRole(dto.role, dto.username)
    await this.assertWorkspaceBranches(workspaceId, [dto.branchId, ...(dto.authorizedBranchIds ?? [])])

    const passwordToHash = dto.password || 'Abcd@123'
    const passwordHash = await bcrypt.hash(passwordToHash, 12)

    const created = await this.db.user.create({
      data: {
        username: dto.username,
        passwordHash,
        fullName: dto.fullName,
        roleId: dto.role || null,
        phone: dto.phone || null,
        email: dto.email || null,
        branchId: dto.branchId || null,
        ...(dto.authorizedBranchIds && {
          authorizedBranches: { connect: dto.authorizedBranchIds.map(id => ({ id })) },
        }),

        gender: dto.gender || null,
        dob: dto.dob ? new Date(dto.dob) : null,
        identityCode: dto.identityCode || null,
        emergencyContactTitle: dto.emergencyContactTitle || null,
        emergencyContactPhone: dto.emergencyContactPhone || null,
        shiftStart: dto.shiftStart || null,
        shiftEnd: dto.shiftEnd || null,
        baseSalary: dto.baseSalary ? Number(dto.baseSalary) : null,
        spaCommissionRate: dto.spaCommissionRate ? Number(dto.spaCommissionRate) : null,
        salaryBankName: dto.salaryBankName || null,
        salaryBankAccount: dto.salaryBankAccount || null,
        employmentType: (dto.employmentType as EmploymentType) || EmploymentType.FULL_TIME,
        joinDate: dto.joinDate ? new Date(dto.joinDate) : null,
      },
      select: {
        id: true, username: true, fullName: true,
        role: true, status: true, createdAt: true, branchId: true,
        authorizedBranches: { select: { id: true, name: true } },
      },
    })

    if (workspaceId && (this.db as any).workspaceMembership) {
      await (this.db as any).workspaceMembership.create({
        data: {
          workspaceId,
          userId: created.id,
          roleId: dto.role || null,
          status: 'ACTIVE',
          isOwner: false,
        },
      })
    }

    return created
  }

  async update(id: string, dto: UpdateStaffDto, workspaceId?: string | null) {
    const user = await this.findById(id, workspaceId)

    if (dto.phone) {
      const exists = await this.db.user.findFirst({
        where: { phone: dto.phone, id: { not: id } },
      })
      if (exists) throw new ConflictException('Số điện thoại đã được sử dụng bởi người khác')
    }

    if ('role' in dto) {
      await this.assertAssignableRole(dto.role, user.username)
    }
    await this.assertWorkspaceBranches(workspaceId, [dto.branchId, ...(dto.authorizedBranchIds ?? [])])

    let passwordHash
    if (dto.password) {
      passwordHash = await bcrypt.hash(dto.password, 12)
    }

    const updated = await this.db.user.update({
      where: { id },
      data: {
        ...(passwordHash && { passwordHash }),
        ...('fullName' in dto && dto.fullName !== undefined && { fullName: dto.fullName }),
        ...('role' in dto && { roleId: dto.role || null }),
        ...('status' in dto && dto.status !== undefined && { status: dto.status as StaffStatus }),
        ...('phone' in dto && { phone: dto.phone || null }),
        ...('email' in dto && { email: dto.email || null }),
        ...('branchId' in dto && { branchId: dto.branchId || null }),
        ...('avatar' in dto && { avatar: dto.avatar || null }),
        ...('authorizedBranchIds' in dto && {
          authorizedBranches: {
            set: (dto.authorizedBranchIds ?? []).map(bid => ({ id: bid })),
          },
        }),

        ...('gender' in dto && { gender: dto.gender || null }),
        ...('dob' in dto && { dob: dto.dob ? new Date(dto.dob) : null }),
        ...('identityCode' in dto && { identityCode: dto.identityCode || null }),
        ...('emergencyContactTitle' in dto && { emergencyContactTitle: dto.emergencyContactTitle || null }),
        ...('emergencyContactPhone' in dto && { emergencyContactPhone: dto.emergencyContactPhone || null }),
        ...('shiftStart' in dto && { shiftStart: dto.shiftStart || null }),
        ...('shiftEnd' in dto && { shiftEnd: dto.shiftEnd || null }),
        ...('baseSalary' in dto && { baseSalary: dto.baseSalary ? Number(dto.baseSalary) : null }),
        ...('spaCommissionRate' in dto && { spaCommissionRate: dto.spaCommissionRate ? Number(dto.spaCommissionRate) : null }),
        ...('salaryBankName' in dto && { salaryBankName: dto.salaryBankName || null }),
        ...('salaryBankAccount' in dto && { salaryBankAccount: dto.salaryBankAccount || null }),
        ...('employmentType' in dto && { employmentType: dto.employmentType as EmploymentType }),
        ...('joinDate' in dto && { joinDate: dto.joinDate ? new Date(dto.joinDate) : null }),
      },
      select: {
        id: true, username: true, fullName: true,
        role: true, status: true, phone: true, email: true, branchId: true,
        authorizedBranches: { select: { id: true, name: true } },
      },
    })

    if (workspaceId && (this.db as any).workspaceMembership && ('role' in dto)) {
      await (this.db as any).workspaceMembership.updateMany({
        where: { workspaceId, userId: id, status: 'ACTIVE' },
        data: { roleId: dto.role || null },
      })
    }

    return updated
  }

  async updateSelf(id: string, dto: UpdateSelfStaffDto) {
    let passwordHash
    if (dto.password) {
      passwordHash = await bcrypt.hash(dto.password, 12)
    }

    return this.db.user.update({
      where: { id },
      data: {
        ...(passwordHash && { passwordHash }),
        ...('avatar' in dto && { avatar: dto.avatar || null }),
        ...('salaryBankName' in dto && { salaryBankName: dto.salaryBankName || null }),
        ...('salaryBankAccount' in dto && { salaryBankAccount: dto.salaryBankAccount || null }),
      },
      select: {
        id: true, username: true, fullName: true,
        role: true, status: true, phone: true, email: true, avatar: true,
        branchId: true, branch: { select: { id: true, name: true } },
        salaryBankName: true, salaryBankAccount: true,
        authorizedBranches: { select: { id: true, name: true } },
      },
    })
  }

  async deactivate(id: string) {
    await this.findById(id) // Ensure exists
    return this.db.user.update({
      where: { id },
      data: { status: StaffStatus.RESIGNED },
      select: { id: true, username: true, status: true }
    })
  }

  async bulkDeactivate(ids: unknown) {
    const normalizedIds = normalizeBulkDeleteIds(ids)
    return runBulkDelete(normalizedIds, (id) => this.deactivate(id))
  }

  async hardDelete(id: string, workspaceId?: string | null) {
    return this.db.$transaction(async (tx) => {
      const user = await this.findByIdWithClient(tx, id, workspaceId)

      if (user.username === 'superadmin') {
        throw new ConflictException('Không the xoa tài khoản Super Admin goc')
      }

      await tx.user.update({
        where: { id },
        data: {
          authorizedBranches: { set: [] },
          assignedGroomingSessions: { set: [] },
        },
      })

      await Promise.all([
        tx.order.updateMany({ where: { staffId: id }, data: { staffId: null } as any }),
        tx.order.updateMany({ where: { approvedBy: id }, data: { approvedBy: null } }),
        tx.order.updateMany({ where: { stockExportedBy: id }, data: { stockExportedBy: null } }),
        tx.order.updateMany({ where: { settledBy: id }, data: { settledBy: null } }),
        tx.groomingSession.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.hotelStay.updateMany({ where: { createdById: id }, data: { createdById: null } }),
        tx.stockReceiptReceive.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.supplierPayment.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.supplierReturn.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.supplierReturnRefund.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.transaction.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.stockTransaction.updateMany({ where: { staffId: id }, data: { staffId: null } }),
        tx.cashVaultEntry.updateMany({ where: { performedById: id }, data: { performedById: null } }),
        tx.activityLog.updateMany({ where: { userId: id }, data: { userId: null } }),
        tx.orderTimeline.updateMany({ where: { performedBy: id }, data: { performedBy: null } as any }),
        tx.groomingTimeline.updateMany({ where: { performedBy: id }, data: { performedBy: null } as any }),
        tx.hotelStayTimeline.updateMany({ where: { performedBy: id }, data: { performedBy: null } as any }),
        tx.hotelStayHealthLog.updateMany({ where: { performedBy: id }, data: { performedBy: null } as any }),
        tx.attendanceRecord.updateMany({ where: { reviewedBy: id }, data: { reviewedBy: null } }),
        tx.leaveRequest.updateMany({ where: { approvedBy: id }, data: { approvedBy: null } }),
        tx.payrollPeriod.updateMany({ where: { approvedBy: id }, data: { approvedBy: null } }),
        tx.stockCountSession.updateMany({ where: { createdBy: id }, data: { createdBy: null } as any }),
        tx.stockCountSession.updateMany({ where: { approvedBy: id }, data: { approvedBy: null } }),
        tx.stockCountShiftSession.updateMany({ where: { countedBy: id }, data: { countedBy: null } }),
        tx.storedAsset.updateMany({ where: { uploadedById: id }, data: { uploadedById: null } }),
        tx.equipment.updateMany({ where: { createdById: id }, data: { createdById: null } }),
        tx.equipment.updateMany({ where: { updatedById: id }, data: { updatedById: null } }),
        tx.equipmentHistory.updateMany({ where: { actorId: id }, data: { actorId: null } }),
        tx.payrollSlip.deleteMany({ where: { userId: id } }),
        tx.staffSchedule.deleteMany({ where: { userId: id } }),
        tx.shiftSession.updateMany({ where: { staffId: id }, data: { staffId: null } as any }),
      ])

      return tx.user.delete({
        where: { id },
        select: { id: true, username: true },
      })
    })
  }

  async bulkHardDelete(ids: unknown, workspaceId?: string | null) {
    const normalizedIds = normalizeBulkDeleteIds(ids)
    return runBulkDelete(normalizedIds, (id) => this.hardDelete(id, workspaceId))
  }

  async bulkUpdate(ids: unknown, dto: BulkUpdateStaffDto, workspaceId?: string | null) {
    const normalizedIds = normalizeBulkDeleteIds(ids)
    const data: Record<string, unknown> = {}

    if ('branchId' in dto) data.branchId = dto.branchId || null
    if ('shiftStart' in dto) data.shiftStart = dto.shiftStart || null
    if ('shiftEnd' in dto) data.shiftEnd = dto.shiftEnd || null
    if ('baseSalary' in dto) data.baseSalary = dto.baseSalary === null || dto.baseSalary === undefined ? null : Number(dto.baseSalary)
    if ('employmentType' in dto) data.employmentType = dto.employmentType as EmploymentType

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Không co thong tin cần cập nhật')
    }

    await this.assertWorkspaceBranches(workspaceId, [dto.branchId])

    const result = await this.db.user.updateMany({
      where: { id: { in: normalizedIds }, ...this.workspaceUserScope(workspaceId) },
      data: data as any,
    })

    return { success: true, updatedIds: normalizedIds, count: result.count }
  }

  private async findByIdWithClient(client: Pick<DatabaseService, 'user'>, idOrUsername: string, workspaceId?: string | null) {
    const user = await client.user.findFirst({
      where: {
        OR: [{ id: idOrUsername }, { username: idOrUsername }],
        ...this.workspaceUserScope(workspaceId),
      },
      select: { id: true, username: true },
    })
    if (!user) throw new NotFoundException('Không tim thay nhân viên')
    return user
  }

  private async assertAssignableRole(roleId: string | undefined, username: string) {
    if (!roleId) return
    const role = await this.db.role.findUnique({ where: { id: roleId }, select: { code: true } })
    if (!role) throw new NotFoundException('Vai trò không tồn tại')
    if (role.code === 'SUPER_ADMIN' && username !== ROOT_SYSTEM_USERNAME) {
      throw new BadRequestException('Chủ cửa hàng chỉ dành cho tài khoản superadmin')
    }
  }

  // =========================================================================
  // Document Management
  // =========================================================================

  async getDocuments(userId: string, workspaceId?: string | null) {
    await this.findById(userId, workspaceId) // Ensure user exists

    return this.db.employeeDocument.findMany({
      where: { userId, isActive: true },
      orderBy: { uploadedAt: 'desc' },
    })
  }

  async uploadDocument(
    userId: string,
    uploadedBy: string,
    file: Express.Multer.File,
    dto: { type: DocumentType; description?: string; expiresAt?: Date },
    workspaceId?: string | null,
  ) {
    await this.findById(userId, workspaceId) // Ensure user exists

    validateUploadedFile(file, {
      allowedMimeTypes: DOCUMENT_UPLOAD_MIME_TYPES,
      allowedExtensions: DOCUMENT_UPLOAD_EXTENSIONS,
      maxFileSize: 10 * 1024 * 1024,
      errorMessage: 'Invalid file type. Only images (JPEG, PNG, WebP) and PDFs are allowed',
    })

    const fileUrl = (file as any).storageAssetUrl || `documents/${userId}/${file.filename}`

    return this.db.employeeDocument.create({
      data: {
        userId,
        uploadedBy,
        type: dto.type,
        fileName: file.originalname,
        fileUrl,
        fileSize: file.size,
        mimeType: file.mimetype,
        description: dto.description || null,
        expiresAt: dto.expiresAt || null,
      },
    })
  }

  async deleteDocument(userId: string, documentId: string, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)
    const doc = await this.db.employeeDocument.findFirst({
      where: { id: documentId, userId },
    })

    if (!doc) {
      throw new NotFoundException('Document not found')
    }

    // Soft delete
    return this.db.employeeDocument.update({
      where: { id: documentId },
      data: { isActive: false },
    })
  }

  async getDocumentById(userId: string, documentId: string, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)
    const doc = await this.db.employeeDocument.findFirst({
      where: { id: documentId, userId, isActive: true },
    })

    if (!doc) {
      throw new NotFoundException('Document not found')
    }

    return doc
  }

  async getActivityLogs(userId: string, limit = 50, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)

    return this.db.activityLog.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 50, 1), 100),
      select: {
        id: true,
        userId: true,
        action: true,
        target: true,
        targetId: true,
        details: true,
        ipAddress: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, username: true } },
      },
    })
  }

  // =========================================================================
  // Attendance / Timekeeping
  // =========================================================================

  async getAttendance(userId: string, month?: number, year?: number, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)

    const targetMonth = month || new Date().getMonth() + 1
    const targetYear = year || new Date().getFullYear()

    // Get all shift sessions for this user in the specified month
    const startDate = new Date(targetYear, targetMonth - 1, 1)
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999)

    const shiftSessions = await this.db.shiftSession.findMany({
      where: {
        staffId: userId,
        openedAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { openedAt: 'asc' },
      select: {
        id: true,
        openedAt: true,
        closedAt: true,
        status: true,
        branchId: true,
        orderCount: true,
        collectedAmount: true,
        differenceAmount: true,
        reviewStatus: true,
      },
    })

    // Calculate stats
    const totalShifts = shiftSessions.length
    const completedShifts = shiftSessions.filter((s) => s.closedAt).length
    const openShifts = shiftSessions.filter((s) => !s.closedAt && s.status === 'OPEN').length

    // Calculate total hours worked (only for closed shifts)
    let totalHours = 0
    const dailyHours: Record<string, number> = {}

    shiftSessions.forEach((session) => {
      if (session.closedAt && session.openedAt) {
        const hours =
          (new Date(session.closedAt).getTime() - new Date(session.openedAt).getTime()) /
          (1000 * 60 * 60)
        totalHours += hours

        const dateStr = new Date(session.openedAt).toISOString()
        const dayKey = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.slice(0, 10)
        if (dayKey) {
          dailyHours[dayKey] = (dailyHours[dayKey] || 0) + hours
        }
      }
    })

    // Total revenue from orders during shifts
    const totalRevenue = shiftSessions.reduce((sum, s) => sum + (s.collectedAmount || 0), 0)

    // Calculate working days (unique days with at least one shift)
    const workingDays = new Set(
      shiftSessions.map((s) => {
        const dateStr = new Date(s.openedAt).toISOString()
        return dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.slice(0, 10)
      }),
    ).size

    return {
      month: targetMonth,
      year: targetYear,
      totalShifts,
      completedShifts,
      openShifts,
      totalHours: Math.round(totalHours * 100) / 100,
      workingDays,
      totalRevenue: Math.round(totalRevenue),
      dailyHours,
      shifts: shiftSessions,
    }
  }

  // =========================================================================
  // Salary Calculation
  // =========================================================================

  async getSalary(userId: string, month?: number, year?: number, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)

    const targetMonth = month || new Date().getMonth() + 1
    const targetYear = year || new Date().getFullYear()

    // Get user base info
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        baseSalary: true,
        spaCommissionRate: true,
        employmentType: true,
      },
    })

    // Get attendance data
    const attendance = await this.getAttendance(userId, targetMonth, targetYear, workspaceId)

    // Calculate base salary (pro-rated by working days)
    const baseSalary = user?.baseSalary || 0
    const expectedWorkingDays = 26 // Standard working days per month
    const actualWorkingDays = attendance.workingDays
    const proRatedBaseSalary =
      actualWorkingDays > 0
        ? Math.round((baseSalary / expectedWorkingDays) * actualWorkingDays)
        : 0

    // Calculate commission from grooming sessions
    const startDate = new Date(targetYear, targetMonth - 1, 1)
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999)

    const groomingSessions = await this.db.groomingSession.findMany({
      where: {
        staffId: userId,
        status: 'COMPLETED',
        startTime: {
          gte: startDate,
          lte: endDate,
        },
      },
      select: {
        price: true,
        startTime: true,
      },
    })

    const totalGroomingRevenue = groomingSessions.reduce(
      (sum, g) => sum + (g.price || 0),
      0,
    )
    const commissionRate = user?.spaCommissionRate || 0
    const commissionAmount = Math.round(
      (totalGroomingRevenue * commissionRate) / 100,
    )

    // Calculate bonuses
    // Bonus for completing all shifts on time
    const fullAttendanceBonus =
      attendance.totalShifts > 0 &&
        attendance.completedShifts === attendance.totalShifts
        ? 500000
        : 0

    // Bonus for high revenue (if totalRevenue > 50M)
    const revenueBonus = attendance.totalRevenue > 50000000 ? 1000000 : 0

    // Total bonuses
    const totalBonuses = fullAttendanceBonus + revenueBonus

    // Deductions
    // Penalty for late shifts (differenceAmount < 0 means shortage)
    const shortages = attendance.shifts
      .filter((s) => s.differenceAmount && s.differenceAmount < 0)
      .reduce((sum, s) => sum + Math.abs(s.differenceAmount || 0), 0)

    const totalDeductions = Math.round(shortages)

    // Net salary
    const netSalary = proRatedBaseSalary + commissionAmount + totalBonuses - totalDeductions

    return {
      month: targetMonth,
      year: targetYear,
      baseSalary: Math.round(baseSalary),
      proRatedBaseSalary,
      actualWorkingDays,
      expectedWorkingDays,
      commission: {
        rate: commissionRate,
        groomingRevenue: Math.round(totalGroomingRevenue),
        amount: commissionAmount,
        sessionCount: groomingSessions.length,
      },
      bonuses: {
        fullAttendance: fullAttendanceBonus,
        revenue: revenueBonus,
        total: totalBonuses,
      },
      deductions: {
        shortages: totalDeductions,
        total: totalDeductions,
      },
      netSalary,
      attendance: {
        totalShifts: attendance.totalShifts,
        completedShifts: attendance.completedShifts,
        workingDays: attendance.workingDays,
        totalHours: attendance.totalHours,
      },
    }
  }

  // =========================================================================
  // Performance Metrics
  // =========================================================================

  async getPerformanceMetrics(userId: string, month?: number, year?: number, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)

    const targetMonth = month || new Date().getMonth() + 1
    const targetYear = year || new Date().getFullYear()

    // Get orders count for this staff in the month
    const startDate = new Date(targetYear, targetMonth - 1, 1)
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999)

    const [orderStats, groomingStats] = await Promise.all([
      // Orders stats
      this.db.order.aggregate({
        where: {
          staffId: userId,
          status: 'COMPLETED',
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
        },
        _count: { id: true },
        _sum: { total: true },
      }),

      // Grooming/Spa sessions stats
      this.db.groomingSession.aggregate({
        where: {
          staffId: userId,
          status: 'COMPLETED',
          startTime: {
            gte: startDate,
            lte: endDate,
          },
        },
        _count: { id: true },
      }),
    ])

    // Generate real 6-month chart data
    const chartData = await Promise.all(Array.from({ length: 6 }, async (_, index) => {
      const i = 5 - index
      // Create a date corresponding to i months ago (based on target year & month)
      // JS Date will automatically handle month underflows correctly (e.g., month -1 becomes previous year)
      const dStart = new Date(targetYear, targetMonth - 1 - i, 1)
      const dEnd = new Date(targetYear, targetMonth - i, 0, 23, 59, 59, 999)

      const m = dStart.getMonth() + 1
      const y = dStart.getFullYear()

      const [mOrders, mGrooming] = await Promise.all([
        this.db.order.aggregate({
          where: { staffId: userId, status: 'COMPLETED', createdAt: { gte: dStart, lte: dEnd } },
          _count: { id: true }, _sum: { total: true },
        }),
        this.db.groomingSession.aggregate({
          where: { staffId: userId, status: 'COMPLETED', startTime: { gte: dStart, lte: dEnd } },
          _count: { id: true },
        }),
      ])

      return {
        month: m,
        year: y,
        revenue: Math.round(mOrders._sum.total || 0),
        orders: mOrders._count.id || 0,
        spaSessions: mGrooming._count.id || 0,
      }
    }))

    return {
      monthlyRevenue: Math.round(orderStats._sum.total || 0),
      monthlySpaSessions: groomingStats._count.id || 0,
      monthlyOrders: orderStats._count.id || 0,
      month: targetMonth,
      year: targetYear,
      chartData,
    }
  }

  async getBranchRoles(userId: string, workspaceId?: string | null) {
    await this.findById(userId, workspaceId)

    // TODO: Implement when UserBranchRole model is created
    // For now, return placeholder data based on user's branch
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { branch: { select: { name: true } }, role: { select: { name: true } } },
    })

    if (!user?.branch || !user?.role) {
      return []
    }

    return [{ role: user.role.name, branch: user.branch.name }]
  }
}
