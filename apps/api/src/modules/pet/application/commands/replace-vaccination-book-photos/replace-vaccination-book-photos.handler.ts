import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Inject } from '@nestjs/common';
import { ReplaceVaccinationBookPhotosCommand } from './replace-vaccination-book-photos.command.js';
import { PetAccessPolicy } from '../../policies/pet-access.policy.js';
import {
  PET_MEDICAL_RECORDS,
  type IPetMedicalRecords,
} from '../../ports/pet-medical-records.port.js';

@CommandHandler(ReplaceVaccinationBookPhotosCommand)
export class ReplaceVaccinationBookPhotosHandler
  implements ICommandHandler<ReplaceVaccinationBookPhotosCommand>
{
  constructor(
    private readonly accessPolicy: PetAccessPolicy,
    @Inject(PET_MEDICAL_RECORDS)
    private readonly medicalRecords: IPetMedicalRecords,
  ) {}

  async execute({ petId, photoUrls, actor }: ReplaceVaccinationBookPhotosCommand) {
    const pet = await this.accessPolicy.getAccessiblePetOrThrow(petId, actor);
    const updatedPet = await this.medicalRecords.replaceVaccinationBookPhotos(pet.id, photoUrls);
    return {
      success: true,
      data: {
        ...updatedPet,
        vaccinationBookPhotos: photoUrls,
      },
    };
  }
}
