import { api } from '../api';

export type ServicePrepaymentStatus = 'OPEN' | 'PARTIALLY_APPLIED' | 'FULLY_APPLIED' | 'CANCELLED';
export type ServicePrepaymentServiceType = 'HOTEL';

export interface ServicePrepaymentSummary {
  id: string;
  code: string;
  branchId: string;
  customerId: string;
  petId: string;
  orderId?: string | null;
  hotelStayId?: string | null;
  serviceType: ServicePrepaymentServiceType;
  status: ServicePrepaymentStatus;
  collectedAmount: number;
  appliedAmount: number;
  remainingAmount: number;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateServicePrepaymentPayload {
  branchId: string;
  customerId: string;
  petId: string;
  serviceType: ServicePrepaymentServiceType;
  amount: number;
  paymentMethod: string;
  paymentAccountId?: string;
  paymentAccountLabel?: string;
  notes?: string;
}

export interface ApplyServicePrepaymentPayload {
  orderId: string;
  amount: number;
  customerId: string;
  branchId: string;
  petId: string;
  serviceType: ServicePrepaymentServiceType;
  hotelStayId?: string;
}

export const servicePrepaymentApi = {
  create: (data: CreateServicePrepaymentPayload) =>
    api.post<ServicePrepaymentSummary>('/service-prepayments', data).then((res) => res.data),

  listOpen: (params: {
    branchId?: string;
    customerId?: string;
    petId?: string;
    serviceType?: ServicePrepaymentServiceType;
  }) =>
    api
      .get<ServicePrepaymentSummary[]>('/service-prepayments/open', { params })
      .then((res) => res.data),

  apply: (id: string, data: ApplyServicePrepaymentPayload) =>
    api
      .post<ServicePrepaymentSummary>(`/service-prepayments/${id}/apply`, data)
      .then((res) => res.data),

  cancel: (id: string, note?: string) =>
    api
      .post<ServicePrepaymentSummary>(`/service-prepayments/${id}/cancel`, { note })
      .then((res) => res.data),
};
