import type { PetActor } from '../../policies/pet-access.policy.js';

export class ReplaceVaccinationBookPhotosCommand {
  constructor(
    public readonly petId: string,
    public readonly photoUrls: string[],
    public readonly actor?: PetActor,
  ) {}
}
