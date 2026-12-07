import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Inject } from '@nestjs/common';
import { UpdateVaccinationCommand } from './update-vaccination.command.js';
import { PetAccessPolicy } from '../../policies/pet-access.policy.js';
import {
  PET_MEDICAL_RECORDS,
  type IPetMedicalRecords,
} from '../../ports/pet-medical-records.port.js';

@CommandHandler(UpdateVaccinationCommand)
export class UpdateVaccinationHandler implements ICommandHandler<UpdateVaccinationCommand> {
  constructor(
    private readonly accessPolicy: PetAccessPolicy,
    @Inject(PET_MEDICAL_RECORDS)
    private readonly medicalRecords: IPetMedicalRecords,
  ) {}

  async execute({ petId, vaccinationId, dto, actor }: UpdateVaccinationCommand) {
    const pet = await this.accessPolicy.getAccessiblePetOrThrow(petId, actor);
    const vaccination = await this.medicalRecords.updateVaccination({
      petId: pet.id,
      vaccinationId,
      vaccineName: dto.vaccineName,
      date: new Date(dto.date),
      ...(dto.nextDueDate ? { nextDueDate: new Date(dto.nextDueDate) } : {}),
      ...(dto.notes ? { notes: dto.notes } : {}),
    });

    await this.medicalRecords.appendTimelineEntry({
      petId: pet.id,
      action: 'VACCINATION_UPDATED',
      metadata: {
        vaccinationId,
        vaccineName: dto.vaccineName,
        date: dto.date,
        notes: dto.notes ?? null,
      },
    });

    return { success: true, data: vaccination };
  }
}
