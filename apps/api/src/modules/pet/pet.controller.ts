import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { FileInterceptor } from '@nestjs/platform-express';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { RequireModule } from '../../common/decorators/require-module.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { SuperAdminGuard } from '../../common/security/super-admin.guard.js';
import {
  normalizeBulkDeleteIds,
  normalizeBulkUpdateIds,
  runBulkDelete,
} from '../../common/utils/bulk-delete.util.js';
import { getRequestedBranchId } from '../../common/utils/request-branch.util.js';
import {
  createMemoryUploadOptions,
  IMAGE_UPLOAD_EXTENSIONS,
  validateUploadedFile,
} from '../../common/utils/upload.util.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { StorageService } from '../storage/storage.service.js';
import { AddVaccinationCommand } from './application/commands/add-vaccination/add-vaccination.command.js';
import { AddWeightLogCommand } from './application/commands/add-weight-log/add-weight-log.command.js';
import { CreatePetCommand } from './application/commands/create-pet/create-pet.command.js';
import { DeletePetCommand } from './application/commands/delete-pet/delete-pet.command.js';
import { ReplaceVaccinationBookPhotosCommand } from './application/commands/replace-vaccination-book-photos/replace-vaccination-book-photos.command.js';
import { SyncPetAttributeCommand } from './application/commands/sync-pet-attribute/sync-pet-attribute.command.js';
import { UpdatePetAvatarCommand } from './application/commands/update-pet-avatar/update-pet-avatar.command.js';
import { UpdatePetCommand } from './application/commands/update-pet/update-pet.command.js';
import { UpdateVaccinationCommand } from './application/commands/update-vaccination/update-vaccination.command.js';
import { FindPetQuery } from './application/queries/find-pet/find-pet.query.js';
import { FindPetsQuery } from './application/queries/find-pets/find-pets.query.js';
import { GetActivePetServicesQuery } from './application/queries/get-active-pet-services/get-active-pet-services.query.js';
import { AddVaccinationDto } from './dto/add-vaccination.dto.js';
import { AddWeightLogDto } from './dto/add-weight-log.dto.js';
import { CreatePetDto } from './dto/create-pet.dto.js';
import { FindPetsDto } from './dto/find-pets.dto.js';
import { SyncAttributeDto } from './dto/sync-attribute.dto.js';
import { UpdateVaccinationDto } from './dto/update-vaccination.dto.js';
import { UpdatePetDto } from './dto/update-pet.dto.js';

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

const MAX_IMAGE_UPLOAD_SIZE = 5 * 1024 * 1024;
const ALLOWED_PET_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const petImageUploadValidation = {
  allowedMimeTypes: ALLOWED_PET_IMAGE_MIME_TYPES,
  allowedExtensions: IMAGE_UPLOAD_EXTENSIONS,
  maxFileSize: MAX_IMAGE_UPLOAD_SIZE,
  errorMessage: 'Định dạng ảnh không hợp lệ',
};

@RequireModule('pet')
@Controller('pets')
@UseGuards(JwtGuard, PermissionsGuard)
export class PetController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly storageService: StorageService,
  ) {}

  @Post()
  @Permissions('pet.create')
  create(@Body() createPetDto: CreatePetDto, @Req() req: AuthenticatedRequest) {
    return this.commandBus.execute(
      new CreatePetCommand(createPetDto, req.user!, getRequestedBranchId(req)),
    );
  }

  @Get()
  @Permissions('pet.read')
  findAll(@Query() query: FindPetsDto, @Req() req: AuthenticatedRequest) {
    return this.queryBus.execute(
      new FindPetsQuery(
        {
          q: query.q,
          species: query.species,
          gender: query.gender,
          customerId: query.customerId,
          page: query.page,
          limit: query.limit,
        },
        req.user,
      ),
    );
  }

  @Post('bulk-delete')
  @UseGuards(SuperAdminGuard)
  @Permissions('pet.delete')
  bulkRemove(@Body() body: { ids?: string[] }, @Req() req: AuthenticatedRequest) {
    const ids = normalizeBulkDeleteIds(body.ids);
    return runBulkDelete(ids, (id) => this.commandBus.execute(new DeletePetCommand(id, req.user!)));
  }

  @Put('bulk-update')
  @Permissions('pet.update')
  bulkUpdate(
    @Body() body: { ids?: string[]; updates?: UpdatePetDto },
    @Req() req: AuthenticatedRequest,
  ) {
    const ids = normalizeBulkUpdateIds(body.ids);
    return runBulkDelete(ids, (id) =>
      this.commandBus.execute(
        new UpdatePetCommand(id, body.updates ?? {}, req.user!, getRequestedBranchId(req)),
      ),
    );
  }

  @Get(':id')
  @Permissions('pet.read')
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.queryBus.execute(new FindPetQuery(id, req.user));
  }

  @Put(':id')
  @Permissions('pet.update')
  update(
    @Param('id') id: string,
    @Body() updatePetDto: UpdatePetDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.commandBus.execute(
      new UpdatePetCommand(id, updatePetDto, req.user!, getRequestedBranchId(req)),
    );
  }

  @Delete(':id')
  @Permissions('pet.delete')
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.commandBus.execute(new DeletePetCommand(id, req.user!));
  }

  @Get(':id/active-services')
  @Permissions('pet.read')
  getActivePetServices(@Param('id') petId: string, @Req() req: AuthenticatedRequest) {
    return this.queryBus.execute(new GetActivePetServicesQuery(petId, req.user));
  }

  @Post(':id/weight')
  @Permissions('pet.update')
  addWeightLog(
    @Param('id') id: string,
    @Body() addWeightLogDto: AddWeightLogDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.commandBus.execute(new AddWeightLogCommand(id, addWeightLogDto, req.user));
  }

  @Post(':id/vaccinations')
  @Permissions('pet.update')
  addVaccination(
    @Param('id') id: string,
    @Body() addVaccinationDto: AddVaccinationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.commandBus.execute(new AddVaccinationCommand(id, addVaccinationDto, req.user));
  }

  @Put(':id/vaccinations/:vaccinationId')
  @Permissions('pet.update')
  updateVaccination(
    @Param('id') id: string,
    @Param('vaccinationId') vaccinationId: string,
    @Body() updateVaccinationDto: UpdateVaccinationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.commandBus.execute(
      new UpdateVaccinationCommand(id, vaccinationId, updateVaccinationDto, req.user),
    );
  }

  @Post(':id/avatar')
  @Permissions('pet.update')
  @UseInterceptors(
    FileInterceptor('file', {
      ...createMemoryUploadOptions({
        destination: 'uploads/pets',
        ...petImageUploadValidation,
      }),
    }),
  )
  async uploadAvatar(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file: Express.Multer.File,
  ) {
    validateUploadedFile(file, {
      ...petImageUploadValidation,
    });
    const asset = await this.storageService.uploadAsset({
      category: 'image',
      workspaceId: req.user?.workspaceId,
      scope: 'pets',
      ownerType: 'PET',
      ownerId: id,
      fieldName: 'avatar',
      displayName: await this.resolvePetDisplayName(id, req),
      uploadedById: req.user?.userId ?? null,
      file: {
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      },
    });

    try {
      return await this.commandBus.execute(new UpdatePetAvatarCommand(id, asset.url, req.user));
    } catch (error) {
      try {
        await this.storageService.unbindAssetReference({
          assetUrl: asset.url,
          entityType: 'PET',
          entityId: id,
          fieldName: 'avatar',
        });
      } catch {
        // Preserve the original domain error when cleanup fails.
      }
      throw error;
    }
  }

  @Post(':id/vaccinations/photo')
  @Permissions('pet.update')
  @UseInterceptors(
    FileInterceptor('file', {
      ...createMemoryUploadOptions({
        destination: 'uploads/vaccines',
        ...petImageUploadValidation,
      }),
    }),
  )
  async uploadVaccinePhoto(
    @Param('id') _id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req?: AuthenticatedRequest,
  ) {
    validateUploadedFile(file, {
      ...petImageUploadValidation,
    });
    const asset = await this.storageService.uploadAsset({
      category: 'image',
      workspaceId: req?.user?.workspaceId,
      scope: 'vaccines',
      ownerType: 'PET',
      ownerId: _id,
      fieldName: 'vaccinationPhoto',
      displayName: _id,
      file: {
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      },
    });
    return { photoUrl: asset.url, assetId: asset.id, reused: Boolean((asset as any).reused) };
  }

  @Post(':id/vaccination-book-photos')
  @Permissions('pet.update')
  @UseInterceptors(
    FilesInterceptor('files', 3, {
      ...createMemoryUploadOptions({
        destination: 'uploads/vaccines',
        ...petImageUploadValidation,
      }),
    }),
  )
  async uploadVaccinationBookPhotos(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!Array.isArray(files) || files.length === 0) {
      throw new BadRequestException('Can it nhat 1 anh so tiem');
    }
    if (files.length > 3) {
      throw new BadRequestException('Chi được tai len toi da 3 anh so tiem');
    }

    const existingPet = await this.queryBus.execute(new FindPetQuery(id, req.user));
    const previousPhotoUrls = this.extractVaccinationBookPhotos(existingPet?.data);

    const displayName = await this.resolvePetDisplayName(id, req);
    const uploadedAssets = await Promise.all(
      files.map((file, index) => {
        validateUploadedFile(file, {
          ...petImageUploadValidation,
        });
        return this.storageService.uploadAsset({
          category: 'image',
          workspaceId: req.user?.workspaceId,
          scope: 'vaccines',
          ownerType: 'PET',
          ownerId: id,
          fieldName: 'vaccinationBookPhotos',
          displayName: `${displayName}-vaccination-book-${index + 1}`,
          uploadedById: req.user?.userId ?? null,
          file: {
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            buffer: file.buffer,
          },
        });
      }),
    );

    try {
      const result = await this.commandBus.execute(
        new ReplaceVaccinationBookPhotosCommand(
          id,
          uploadedAssets.map((asset) => asset.url),
          req.user,
        ),
      );

      await Promise.all(
        previousPhotoUrls
          .filter((url) => !uploadedAssets.some((asset) => asset.url === url))
          .map((assetUrl) =>
            this.storageService.unbindAssetReference({
              assetUrl,
              entityType: 'PET',
              entityId: id,
              fieldName: 'vaccinationBookPhotos',
            }),
          ),
      );

      return result;
    } catch (error) {
      await Promise.all(
        uploadedAssets.map((asset) =>
          this.storageService
            .unbindAssetReference({
              assetUrl: asset.url,
              entityType: 'PET',
              entityId: id,
              fieldName: 'vaccinationBookPhotos',
            })
            .catch(() => undefined),
        ),
      );
      throw error;
    }
  }

  @Put(':id/vaccination-book-photos')
  @Permissions('pet.update')
  async replaceVaccinationBookPhotoUrls(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: { photoUrls?: string[] },
  ) {
    const photoUrls = Array.isArray(body?.photoUrls)
      ? body.photoUrls.map((url) => String(url ?? '').trim()).filter(Boolean)
      : [];

    if (photoUrls.length > 3) {
      throw new BadRequestException('Chi được luu toi da 3 anh so tiem');
    }

    const existingPet = await this.queryBus.execute(new FindPetQuery(id, req.user));
    const previousPhotoUrls = this.extractVaccinationBookPhotos(existingPet?.data);

    const result = await this.commandBus.execute(
      new ReplaceVaccinationBookPhotosCommand(id, photoUrls, req.user),
    );

    await Promise.all(
      previousPhotoUrls
        .filter((url) => !photoUrls.includes(url))
        .map((assetUrl) =>
          this.storageService.unbindAssetReference({
            assetUrl,
            entityType: 'PET',
            entityId: id,
            fieldName: 'vaccinationBookPhotos',
          }),
        ),
    );

    return result;
  }

  private async resolvePetDisplayName(id: string, req: AuthenticatedRequest) {
    try {
      const pet = await this.queryBus.execute(new FindPetQuery(id, req.user));
      return pet?.data?.name ?? pet?.name ?? id;
    } catch {
      return id;
    }
  }

  private extractVaccinationBookPhotos(pet: Record<string, unknown> | undefined | null) {
    const raw = (pet as any)?.vaccinationBookPhotos;
    if (Array.isArray(raw)) {
      return raw.filter((value) => typeof value === 'string' && value.trim());
    }
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? parsed.filter((value) => typeof value === 'string' && value.trim())
          : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  @Post('sync-attribute')
  @Permissions('settings.app.update')
  syncAttribute(@Body() syncDto: SyncAttributeDto, @Req() req: AuthenticatedRequest) {
    return this.commandBus.execute(new SyncPetAttributeCommand(syncDto, req.user));
  }
}
