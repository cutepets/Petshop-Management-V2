import { Injectable } from '@nestjs/common'
import type { PetGender } from '@petshop/database'
import { DatabaseService } from '../../../../database/database.service.js'
import type { IPetRepository, PetFilter, PetFindResult } from '../../domain/ports/pet.repository.js'
import { PetEntity } from '../../domain/entities/pet.entity.js'
import { PetMapper } from '../mappers/pet.mapper.js'
import { getNextSequentialCode } from '../../../../common/utils/sequential-code.util.js'

/**
 * Infrastructure Adapter: Prisma implementation of IPetRepository.
 * This is the ONLY class that knows about Prisma for the Pet domain.
 * Swap this out for MongoDB, raw SQL, or in-memory without touching domain/app layers.
 */
@Injectable()
export class PrismaPetRepository implements IPetRepository {
    constructor(private readonly db: DatabaseService) { }

    async findById(idOrCode: string, workspaceId?: string | null): Promise<PetEntity | null> {
        const row = await this.db.pet.findFirst({
            where: {
                OR: [{ id: idOrCode }, { petCode: idOrCode }],
                ...(workspaceId ? { workspaceId } : {}),
            },
        })
        return row ? PetMapper.toDomain(row) : null
    }

    async findAll(filter: PetFilter): Promise<PetFindResult> {
        const { q, species, gender, customerId, branchIds, workspaceId, page = 1, limit = 10 } = filter
        const skip = (Number(page) - 1) * Number(limit)

        const where = {
            ...(workspaceId && { workspaceId }),
            ...(species && { species }),
            ...(gender && { gender: gender as PetGender }),
            ...(customerId && { customerId }),
            ...(branchIds?.length && { branchId: { in: branchIds } }),
            ...(q && {
                OR: [
                    { name: { contains: q, mode: 'insensitive' as const } },
                    { identification: { contains: q, mode: 'insensitive' as const } },
                    { petCode: { contains: q, mode: 'insensitive' as const } },
                    { microchipId: { contains: q, mode: 'insensitive' as const } },
                    { customer: { fullName: { contains: q, mode: 'insensitive' as const } } },
                    { customer: { phone: { contains: q, mode: 'insensitive' as const } } },
                ],
            }),
        }

        const [total, rows] = await Promise.all([
            this.db.pet.count({ where }),
            this.db.pet.findMany({
                where,
                skip,
                take: Number(limit),
                orderBy: { createdAt: 'desc' },
                include: {
                    customer: { select: { id: true, fullName: true, phone: true } },
                },
            }),
        ])

        return { data: rows.map(PetMapper.toDomain), total }
    }

    async save(pet: PetEntity, workspaceId?: string | null): Promise<PetEntity> {
        const payload = PetMapper.toCreatePayload(pet)
        const row = await this.db.pet.create({
            data: {
                workspaceId: workspaceId ?? 'workspace_default',
                id: payload.id,
                petCode: payload.petCode,
                name: payload.name,
                identification: payload.identification,
                species: payload.species,
                breed: payload.breed,
                gender: (payload.gender as PetGender) ?? undefined,
                dateOfBirth: payload.dateOfBirth,
                weight: payload.weight,
                color: payload.color,
                allergies: payload.allergies,
                temperament: payload.temperament,
                notes: payload.notes,
                avatar: payload.avatar,
                microchipId: payload.microchipId,
                branchId: payload.branchId,
                customerId: payload.customerId,
            } as any,
        })
        return PetMapper.toDomain(row)
    }

    async update(pet: PetEntity, workspaceId?: string | null): Promise<PetEntity> {
        const payload = PetMapper.toUpdatePayload(pet)
        const existing = await this.db.pet.findFirst({
            where: { id: pet.id, ...(workspaceId ? { workspaceId } : {}) },
            select: { id: true },
        })
        if (!existing) return Promise.reject(new Error('Pet not found'))
        const row = await this.db.pet.update({
            where: { id: pet.id },
            data: {
                name: payload.name,
                identification: payload.identification,
                species: payload.species,
                breed: payload.breed,
                gender: (payload.gender as PetGender) ?? undefined,
                dateOfBirth: payload.dateOfBirth,
                weight: payload.weight,
                color: payload.color,
                allergies: payload.allergies,
                temperament: payload.temperament,
                notes: payload.notes,
                avatar: payload.avatar,
                microchipId: payload.microchipId,
                branchId: payload.branchId,
                customerId: payload.customerId,
            } as any,
        })
        return PetMapper.toDomain(row)
    }

    async delete(id: string, workspaceId?: string | null): Promise<void> {
        await this.db.$transaction(async (tx) => {
            const pet = await (tx as any).pet.findFirst({
                where: { id, ...(workspaceId ? { workspaceId } : {}) },
                select: { id: true },
            })
            if (!pet) return
            const [groomingSessions, hotelStays] = await Promise.all([
                (tx as any).groomingSession.findMany({ where: { petId: id }, select: { id: true } }),
                (tx as any).hotelStay.findMany({ where: { petId: id }, select: { id: true } }),
            ])
            const groomingIds = groomingSessions.map((session: any) => session.id)
            const stayIds = hotelStays.map((stay: any) => stay.id)

            if (groomingIds.length > 0) {
                await (tx as any).groomingTimeline.deleteMany({ where: { groomingSessionId: { in: groomingIds } } })
            }
            if (stayIds.length > 0) {
                await (tx as any).hotelStayHealthLog.deleteMany({ where: { hotelStayId: { in: stayIds } } })
                await (tx as any).hotelStayTimeline.deleteMany({ where: { hotelStayId: { in: stayIds } } })
                await (tx as any).hotelStayChargeLine.deleteMany({ where: { hotelStayId: { in: stayIds } } })
                await (tx as any).hotelStayAdjustment.deleteMany({ where: { hotelStayId: { in: stayIds } } })
            }
            await (tx as any).orderItem.deleteMany({
                where: {
                    OR: [
                        { petId: id },
                        ...(groomingIds.length > 0 ? [{ groomingSessionId: { in: groomingIds } }] : []),
                        ...(stayIds.length > 0 ? [{ hotelStayId: { in: stayIds } }] : []),
                    ],
                },
            })
            await (tx as any).groomingSession.deleteMany({ where: { petId: id } })
            await (tx as any).hotelStay.deleteMany({ where: { petId: id } })
            await (tx as any).petWeightLog.deleteMany({ where: { petId: id } })
            await (tx as any).petVaccination.deleteMany({ where: { petId: id } })
            await (tx as any).petHealthNote.deleteMany({ where: { petId: id } })
            await (tx as any).petTimeline.deleteMany({ where: { petId: id } })
            await (tx as any).pet.delete({ where: { id } })
        })
    }

    async nextCode(workspaceId?: string | null): Promise<string> {
        return getNextSequentialCode(this.db, {
            table: 'pets',
            column: 'petCode',
            prefix: 'PET',
            workspaceId,
        })
    }
}
