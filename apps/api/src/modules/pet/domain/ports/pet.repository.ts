import type { PetEntity } from '../entities/pet.entity.js'

export interface PetFilter {
    q?: string
    species?: string
    gender?: string
    customerId?: string
    branchIds?: string[]
    workspaceId?: string | null
    page?: number
    limit?: number
}

export interface PetFindResult {
    data: PetEntity[]
    total: number
}

/**
 * Port (Output): Repository contract for the Pet domain.
 * Infrastructure layer MUST implement this interface.
 * Domain/Application layers depend ONLY on this interface — never on Prisma directly.
 */
export interface IPetRepository {
    findById(idOrCode: string, workspaceId?: string | null): Promise<PetEntity | null>
    findAll(filter: PetFilter): Promise<PetFindResult>
    save(pet: PetEntity, workspaceId?: string | null): Promise<PetEntity>
    update(pet: PetEntity, workspaceId?: string | null): Promise<PetEntity>
    delete(id: string, workspaceId?: string | null): Promise<void>
    nextCode(workspaceId?: string | null): Promise<string>
}

/** NestJS DI injection token (Symbol to avoid string collisions) */
export const PET_REPOSITORY = Symbol('IPetRepository')
