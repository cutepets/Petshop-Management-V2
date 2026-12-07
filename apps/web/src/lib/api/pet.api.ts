import { api } from '@/lib/api';
import type { ApiResponse, Pet } from '@petshop/shared';

export interface FindPetsParams {
  page?: number;
  limit?: number;
  q?: string;
  species?: string;
  gender?: string;
  customerId?: string;
}

export interface PetResponse {
  data: (Pet & { customer: { id: string; fullName: string; phone: string } })[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface BulkDeleteResult {
  success: boolean;
  deletedIds: string[];
  blocked: Array<{ id: string; reason: string }>;
}

export type CreatePetPayload = Omit<
  Pet,
  'id' | 'petCode' | 'createdAt' | 'updatedAt' | 'gender'
> & {
  gender?: 'MALE' | 'FEMALE' | 'UNKNOWN';
};
export type BulkUpdatePetPayload = Partial<CreatePetPayload>;

export interface AddVaccinationPayload {
  vaccineName: string;
  date: string;
  nextDueDate?: string;
  notes?: string;
}

export interface UpdateVaccinationPayload extends AddVaccinationPayload {}

const uploadErrorMessage = 'Upload thất bại';

async function readUploadResponse(res: Response) {
  const text = await res.text();

  try {
    return JSON.parse(text);
  } catch {
    return {
      success: false,
      message: text || uploadErrorMessage,
    };
  }
}

export const petApi = {
  getPets: async (params?: FindPetsParams) => {
    const res = await api.get<PetResponse & { success: boolean }>('/pets', { params });
    return res.data;
  },

  getPet: async (id: string) => {
    const res = await api.get<ApiResponse<Pet>>(`/pets/${id}`);
    return res.data.data;
  },

  getActivePetServices: async (petId: string) => {
    const res = await api.get(`/pets/${petId}/active-services`);
    return res.data?.data ?? res.data;
  },

  createPet: async (data: CreatePetPayload) => {
    const res = await api.post<ApiResponse<Pet>>('/pets', data);
    return res.data.data;
  },

  updatePet: async (data: Partial<CreatePetPayload> & { id: string }) => {
    const { id, ...payload } = data;
    const res = await api.put<ApiResponse<Pet>>(`/pets/${id}`, payload);
    return res.data.data;
  },

  deletePet: async (id: string) => {
    const res = await api.delete<ApiResponse<{ success: boolean }>>(`/pets/${id}`);
    return res.data.data;
  },

  bulkDeletePets: async (ids: string[]) => {
    const res = await api.post<BulkDeleteResult>('/pets/bulk-delete', { ids });
    return res.data;
  },

  bulkUpdatePets: async (ids: string[], updates: BulkUpdatePetPayload) => {
    const res = await api.put<{
      success: boolean;
      deletedIds: string[];
      blocked: Array<{ id: string; reason: string }>;
    }>('/pets/bulk-update', { ids, updates });
    return res.data;
  },

  addWeightLog: async (
    petId: string,
    payload: { weight: number; notes?: string; date?: string },
  ) => {
    const res = await api.post<ApiResponse<any>>(`/pets/${petId}/weight`, payload);
    return res.data.data;
  },

  addVaccination: async (petId: string, payload: AddVaccinationPayload) => {
    const res = await api.post<ApiResponse<any>>(`/pets/${petId}/vaccinations`, payload);
    return res.data.data;
  },

  updateVaccination: async (
    petId: string,
    vaccinationId: string,
    payload: UpdateVaccinationPayload,
  ) => {
    const res = await api.put<ApiResponse<any>>(
      `/pets/${petId}/vaccinations/${vaccinationId}`,
      payload,
    );
    return res.data.data;
  },

  uploadAvatar: async (id: string, file: File) => {
    const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(`${API_URL}/api/pets/${id}/avatar`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    const data = await readUploadResponse(res);
    if (!res.ok) throw new Error(data.message || uploadErrorMessage);
    return data.data;
  },

  replaceVaccinationBookPhotos: async (petId: string, files: File[]) => {
    const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    const res = await fetch(`${API_URL}/api/pets/${petId}/vaccination-book-photos`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    const data = await readUploadResponse(res);
    if (!res.ok) throw new Error(data.message || uploadErrorMessage);
    return data.data;
  },

  replaceVaccinationBookPhotoUrls: async (petId: string, photoUrls: string[]) => {
    const res = await api.put<ApiResponse<any>>(`/pets/${petId}/vaccination-book-photos`, {
      photoUrls,
    });
    return res.data.data;
  },

  syncAttribute: async (payload: {
    attribute: 'breed' | 'temperament';
    oldValue: string;
    newValue: string;
  }) => {
    const res = await api.post<ApiResponse<{ success: boolean; count: number }>>(
      '/pets/sync-attribute',
      payload,
    );
    return res.data.data;
  },
};
