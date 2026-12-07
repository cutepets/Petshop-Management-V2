import type { UpdateVaccinationDto } from '../../../dto/update-vaccination.dto.js';
import type { PetActor } from '../../policies/pet-access.policy.js';

export class UpdateVaccinationCommand {
  constructor(
    public readonly petId: string,
    public readonly vaccinationId: string,
    public readonly dto: UpdateVaccinationDto,
    public readonly actor?: PetActor,
  ) {}
}
