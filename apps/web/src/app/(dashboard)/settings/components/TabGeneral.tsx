'use client';

import Image from 'next/image';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Copy,
  ExternalLink,
  KeyRound,
  ReceiptText,
  RefreshCw,
  Settings,
  Store,
  Upload,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { useAuthorization } from '@/hooks/useAuthorization';
import { API_URL, api, uploadApi } from '@/lib/api';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { StickyActionBar } from '@/components/ui/sticky-action-bar';
import { cn } from '@/lib/utils';

type SettingsFormData = {
  shopName: string;
  shopPhone: string;
  email: string;
  website: string;
  shopAddress: string;
  shopLogo: string;
  orderReturnWindowDays: string;
  storageProvider: 'LOCAL' | 'GOOGLE_DRIVE';
  googleAuthEnabled: boolean;
  googleAuthClientId: string;
  googleAuthClientSecret: string;
  googleAuthAllowedDomain: string;
  googleDriveEnabled: boolean;
  googleDriveAuthMode: 'SERVICE_ACCOUNT' | 'OAUTH';
  googleDriveServiceAccountJson: string;
  googleDriveClientEmail: string;
  googleDriveOAuthEmail: string;
  googleDriveSharedDriveId: string;
  googleDriveRootFolderId: string;
  googleDriveImageFolderId: string;
  googleDriveDocumentFolderId: string;
  googleDriveBackupFolderId: string;
};

type GoogleAuthStatus = {
  enabled: boolean;
  configured: boolean;
  allowedDomain: string | null;
  apiBaseUrl: string;
  webAppBaseUrl: string;
  callbackUrl: string;
  linkCallbackUrl: string;
};

const DEFAULT_FORM: SettingsFormData = {
  shopName: '',
  shopPhone: '',
  email: '',
  website: '',
  shopAddress: '',
  shopLogo: '',
  orderReturnWindowDays: '7',
  storageProvider: 'LOCAL',
  googleAuthEnabled: false,
  googleAuthClientId: '',
  googleAuthClientSecret: '',
  googleAuthAllowedDomain: '',
  googleDriveEnabled: false,
  googleDriveAuthMode: 'OAUTH',
  googleDriveServiceAccountJson: '',
  googleDriveClientEmail: '',
  googleDriveOAuthEmail: '',
  googleDriveSharedDriveId: '',
  googleDriveRootFolderId: '',
  googleDriveImageFolderId: '',
  googleDriveDocumentFolderId: '',
  googleDriveBackupFolderId: '',
};

function normalizeGoogleAllowedDomain(value: string) {
  const raw = value.trim();
  if (!raw) return '';

  try {
    const host = /^https?:\/\//i.test(raw) ? new URL(raw).hostname : raw;
    return host
      .toLowerCase()
      .replace(/\.$/, '')
      .replace(/^(app|www)\./, '');
  } catch {
    return raw.toLowerCase().replace(/^(app|www)\./, '');
  }
}

function mapServerDataToForm(data: any): SettingsFormData {
  const resolvedGoogleDriveAuthMode =
    data.googleDriveAuthMode === 'OAUTH'
      ? 'OAUTH'
      : data.googleDriveAuthMode === 'SERVICE_ACCOUNT' && data.googleDriveServiceAccountConfigured
        ? 'SERVICE_ACCOUNT'
        : 'OAUTH';

  return {
    shopName: data.shopName || '',
    shopPhone: data.shopPhone || '',
    email: data.email || '',
    website: data.website || '',
    shopAddress: data.shopAddress || '',
    shopLogo: data.shopLogo || '',
    orderReturnWindowDays: String(data.orderReturnWindowDays ?? 7),
    storageProvider: data.storageProvider || 'LOCAL',
    googleAuthEnabled: Boolean(data.googleAuthEnabled),
    googleAuthClientId: data.googleAuthClientId || '',
    googleAuthClientSecret: '',
    googleAuthAllowedDomain: normalizeGoogleAllowedDomain(data.googleAuthAllowedDomain || ''),
    googleDriveEnabled: Boolean(data.googleDriveEnabled),
    googleDriveAuthMode: resolvedGoogleDriveAuthMode,
    googleDriveServiceAccountJson: '',
    googleDriveClientEmail: data.googleDriveClientEmail || '',
    googleDriveOAuthEmail: data.googleDriveOAuthEmail || '',
    googleDriveSharedDriveId: data.googleDriveSharedDriveId || '',
    googleDriveRootFolderId: data.googleDriveRootFolderId || '',
    googleDriveImageFolderId: data.googleDriveImageFolderId || '',
    googleDriveDocumentFolderId: data.googleDriveDocumentFolderId || '',
    googleDriveBackupFolderId: data.googleDriveBackupFolderId || '',
  };
}

export function TabGeneral() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthorization();
  const canUpdateSettings = hasPermission('settings.app.update');

  const [isSaving, setIsSaving] = useState(false);
  const [savedState, setSavedState] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [formData, setFormData] = useState<SettingsFormData>(DEFAULT_FORM);
  const [initialForm, setInitialForm] = useState<SettingsFormData>(DEFAULT_FORM);
  const [showGoogleOAuthConfig, setShowGoogleOAuthConfig] = useState(false);
  const [showGoogleAuthConfig, setShowGoogleAuthConfig] = useState(false);
  const [showGoogleDriveConfig, setShowGoogleDriveConfig] = useState(false);
  const [driveTestError, setDriveTestError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['settings', 'configs'],
    queryFn: async () => {
      const response = await api.get('/settings/configs');
      return response.data?.data ?? {};
    },
    retry: 1,
    staleTime: 5 * 60 * 1000,
  });

  const googleAuthStatusQuery = useQuery({
    queryKey: ['auth', 'google-status'],
    queryFn: async () => {
      const response = await api.get('/auth/google/status');
      return (response.data?.data ?? null) as GoogleAuthStatus | null;
    },
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const driveStatus = params.get('google_drive');
    if (!driveStatus) return;

    const message = params.get('message') || '';
    if (driveStatus === 'success') {
      toast.success('Đã kết nối Google Drive thành công');
      queryClient.invalidateQueries({ queryKey: ['settings', 'configs'] });
    } else if (driveStatus === 'error') {
      toast.error(`Google Drive: ${message || 'Không kết nối được tài khoản Google'}`);
    }

    params.delete('google_drive');
    params.delete('message');
    const nextQuery = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`,
    );
  }, [queryClient]);

  useEffect(() => {
    if (!data) return;
    const mapped = mapServerDataToForm(data);
    setFormData(mapped);
    setInitialForm(mapped);
  }, [data]);

  const isDirty = useMemo(
    () => JSON.stringify(formData) !== JSON.stringify(initialForm),
    [formData, initialForm],
  );

  const mutation = useMutation({
    mutationFn: async (payload: Partial<SettingsFormData>) => {
      const response = await api.put('/settings/configs', payload);
      if (!response.data?.success) {
        throw new Error(response.data?.message || 'Lưu thất bại');
      }
      return response.data;
    },
    onMutate: () => setIsSaving(true),
    onSuccess: () => {
      setSavedState(true);
      setInitialForm(formData);
      toast.success('Đã lưu cấu hình hệ thống');
      queryClient.invalidateQueries({ queryKey: ['settings', 'configs'] });
      setTimeout(() => {
        setSavedState(false);
        setIsSaving(false);
      }, 2000);
    },
    onError: (mutationError: any) => {
      setIsSaving(false);
      const message =
        mutationError?.response?.data?.message || mutationError?.message || 'Lỗi không xác định';
      toast.error(`Lỗi khi lưu: ${message}`);
    },
  });

  const testConnectionMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/settings/google-drive/test');
      return response.data;
    },
    onMutate: () => {
      setDriveTestError(null);
    },
    onSuccess: () => {
      setDriveTestError(null);
      toast.success('Kết nối Google Drive thành công!');
    },
    onError: (mutationError: any) => {
      const message =
        mutationError?.response?.data?.message ||
        mutationError?.message ||
        'Không test được kết nối';
      setDriveTestError(message);
      toast.error(`Google Drive: ${message}`);
    },
  });

  const disconnectDriveOAuthMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/settings/google-drive/oauth/disconnect');
      return response.data;
    },
    onSuccess: () => {
      toast.success('Đã ngắt kết nối Google Drive');
      queryClient.invalidateQueries({ queryKey: ['settings', 'configs'] });
    },
    onError: (mutationError: any) => {
      const message =
        mutationError?.response?.data?.message ||
        mutationError?.message ||
        'Không ngắt kết nối được';
      toast.error(`Google Drive: ${message}`);
    },
  });

  const handleTextChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    if (!canUpdateSettings) return;
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const handleToggleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canUpdateSettings) return;
    const { name, checked } = event.target;
    setFormData((current) => ({ ...current, [name]: checked }));
  };

  const handleDriveOAuthConnect = () => {
    if (!canUpdateSettings) return;
    window.location.href = `${API_URL}/api/settings/google-drive/oauth/start`;
  };

  const handleCopy = async (value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Đã copy ${label}`);
    } catch {
      toast.error(`Không copy được ${label}`);
    }
  };

  const handleReset = () => {
    setFormData(initialForm);
  };

  const handleSave = () => {
    if (!canUpdateSettings) return;

    const payload: Record<string, unknown> = {
      shopName: formData.shopName,
      shopPhone: formData.shopPhone,
      email: formData.email,
      website: formData.website,
      shopAddress: formData.shopAddress,
      shopLogo: formData.shopLogo,
      orderReturnWindowDays: Number(formData.orderReturnWindowDays || 0),
      storageProvider: formData.storageProvider,
      googleAuthEnabled: formData.googleAuthEnabled,
      googleAuthClientId: formData.googleAuthClientId,
      googleAuthAllowedDomain: normalizeGoogleAllowedDomain(formData.googleAuthAllowedDomain),
      googleDriveEnabled: formData.googleDriveEnabled,
    };
    if (formData.googleDriveEnabled) {
      payload.googleDriveAuthMode = formData.googleDriveAuthMode;
      payload.googleDriveClientEmail = formData.googleDriveClientEmail;
      payload.googleDriveSharedDriveId = formData.googleDriveSharedDriveId;
      payload.googleDriveRootFolderId = formData.googleDriveRootFolderId;
      payload.googleDriveImageFolderId = formData.googleDriveImageFolderId;
      payload.googleDriveDocumentFolderId = formData.googleDriveDocumentFolderId;
      payload.googleDriveBackupFolderId = formData.googleDriveBackupFolderId;
    }
    if (!formData.googleAuthClientSecret.trim()) {
      delete payload.googleAuthClientSecret;
    } else {
      payload.googleAuthClientSecret = formData.googleAuthClientSecret;
    }
    if (!formData.googleDriveServiceAccountJson.trim()) {
      delete payload.googleDriveServiceAccountJson;
    } else if (formData.googleDriveEnabled && formData.googleDriveAuthMode === 'SERVICE_ACCOUNT') {
      payload.googleDriveServiceAccountJson = formData.googleDriveServiceAccountJson;
    }

    mutation.mutate(payload);
  };

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canUpdateSettings) return;
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('File quá lớn. Tối đa 5MB');
      return;
    }

    setUploadingLogo(true);
    try {
      const imageUrl = await uploadApi.uploadImage(file, {
        scope: 'settings',
        ownerType: 'SYSTEM_CONFIG',
        ownerId: 'global',
        fieldName: 'shopLogo',
        displayName: formData.shopName || 'system-logo',
      });
      setFormData((current) => ({ ...current, shopLogo: imageUrl }));
      toast.success('Tải logo thành công');
    } catch (uploadError: any) {
      const message = uploadError?.response?.data?.message || uploadError?.message || 'Lỗi upload';
      toast.error(`Không tải được logo: ${message}`);
    } finally {
      setUploadingLogo(false);
      event.target.value = '';
    }
  };

  const integrationBadges = useMemo(
    () => ({
      googleAuthSecret: Boolean(data?.googleAuthClientSecretConfigured),
      googleDriveSecret: Boolean(data?.googleDriveServiceAccountConfigured),
      googleDriveOAuth: Boolean(data?.googleDriveOAuthConnected),
    }),
    [data],
  );
  const hasGoogleAuthDraftSecret = formData.googleAuthClientSecret.trim().length > 0;
  const hasSavedGoogleOAuthClient =
    Boolean(formData.googleAuthClientId.trim()) && integrationBadges.googleAuthSecret;
  const hasGoogleDriveDraftSecret = formData.googleDriveServiceAccountJson.trim().length > 0;
  const hasGoogleDriveCredential =
    formData.googleDriveAuthMode === 'OAUTH'
      ? integrationBadges.googleDriveOAuth
      : integrationBadges.googleDriveSecret || hasGoogleDriveDraftSecret;
  const driveOAuthCallbackUrl = `${API_URL}/api/settings/google-drive/oauth/callback`;
  const googleDriveAccountLabel =
    formData.googleDriveAuthMode === 'OAUTH'
      ? integrationBadges.googleDriveOAuth
        ? formData.googleDriveOAuthEmail || formData.googleDriveClientEmail || 'Google account'
        : 'Chưa kết nối'
      : integrationBadges.googleDriveSecret || formData.googleDriveClientEmail
        ? formData.googleDriveClientEmail || 'Service account đã lưu'
        : 'Chưa có service account';

  if (isLoading) {
    return (
      <div className="border-border bg-background-secondary text-foreground-muted flex h-48 items-center justify-center gap-2.5 rounded-xl border text-sm">
        <span className="border-primary-500/30 border-t-primary-500 h-4 w-4 animate-spin rounded-full border-2" />
        Đang tải cấu hình...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-48 items-center justify-center gap-2.5 rounded-xl border border-red-500/25 bg-red-500/5 text-sm text-red-600 dark:text-red-400">
        <AlertCircle size={18} />
        Không thể tải cấu hình. Vui lòng kiểm tra kết nối API.
      </div>
    );
  }

  const isDisabled = !canUpdateSettings || isSaving;
  const returnDays = Number(formData.orderReturnWindowDays || 0);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Row 1: Store Identity (8 cols) + Order Policy Summary (4 cols) */}
      <FormGrid cols={12}>
        <FormSection
          className="lg:col-span-8"
          title="Thông tin cửa hàng & Liên hệ"
          description="Hiển thị trên thanh điều hướng, hóa đơn K80/A4 và cổng chăm sóc khách hàng."
          icon={<Store size={15} />}
          actions={
            !canUpdateSettings ? (
              <span className="badge-gray">Chế độ chỉ xem</span>
            ) : (
              <span className="badge-success">Đang hoạt động</span>
            )
          }
          bodyClassName="space-y-4"
        >
          {/* Identity top strip: Logo + Primary fields */}
          <div className="border-border flex flex-col gap-3.5 border-b pb-4 sm:flex-row sm:items-center">
            <div className="flex shrink-0 items-center gap-3">
              <div className="border-border bg-background-base relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border">
                {uploadingLogo ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  </div>
                ) : null}
                {formData.shopLogo ? (
                  <Image
                    src={formData.shopLogo}
                    alt="Logo cửa hàng"
                    className="h-full w-full object-contain"
                    width={64}
                    height={64}
                    unoptimized
                  />
                ) : (
                  <Store size={24} className="text-foreground-muted" />
                )}
              </div>

              <div className="space-y-1">
                <p className="text-foreground-secondary text-[12.5px] font-semibold">
                  Logo thương hiệu
                </p>
                <label
                  className={cn(
                    uiButtonSecondaryClass,
                    'h-8 px-3 text-xs',
                    !canUpdateSettings && 'pointer-events-none opacity-55',
                  )}
                >
                  <Upload size={13} />
                  {uploadingLogo ? 'Đang tải...' : 'Tải logo lên'}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/png, image/jpeg, image/webp"
                    onChange={handleLogoUpload}
                    disabled={!canUpdateSettings || uploadingLogo}
                  />
                </label>
                <p className="text-foreground-muted text-[11px]">PNG, JPG, WebP · tối đa 5MB</p>
              </div>
            </div>

            <div className="sm:border-border grid min-w-0 flex-1 grid-cols-1 gap-3 sm:border-l sm:pl-4 md:grid-cols-2">
              <FormField label="Tên cửa hàng" htmlFor="shopName" required>
                <input
                  id="shopName"
                  name="shopName"
                  value={formData.shopName}
                  onChange={handleTextChange}
                  disabled={isDisabled}
                  placeholder="VD: Cutepets"
                  className={uiInputClass}
                />
              </FormField>
              <FormField label="Số điện thoại hotline" htmlFor="shopPhone" required>
                <input
                  id="shopPhone"
                  name="shopPhone"
                  value={formData.shopPhone}
                  onChange={handleTextChange}
                  disabled={isDisabled}
                  placeholder="02871008888"
                  className={uiInputClass}
                />
              </FormField>
            </div>
          </div>

          {/* Contact details */}
          <FormGrid cols={2}>
            <FormField label="Email liên hệ" htmlFor="email">
              <input
                id="email"
                name="email"
                type="email"
                value={formData.email}
                onChange={handleTextChange}
                disabled={isDisabled}
                placeholder="cskh@cutepets.vn"
                className={uiInputClass}
              />
            </FormField>
            <FormField label="Website" htmlFor="website">
              <input
                id="website"
                name="website"
                type="url"
                value={formData.website}
                onChange={handleTextChange}
                disabled={isDisabled}
                placeholder="https://cutepets.vn"
                className={uiInputClass}
              />
            </FormField>
            <FormField label="Địa chỉ trụ sở chính" htmlFor="shopAddress" className="md:col-span-2">
              <input
                id="shopAddress"
                name="shopAddress"
                value={formData.shopAddress}
                onChange={handleTextChange}
                disabled={isDisabled}
                placeholder="Số nhà, tên đường, quận/huyện, thành phố"
                className={uiInputClass}
              />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection
          className="flex flex-col lg:col-span-4"
          title="Chính sách đổi trả & Hệ thống"
          description="Áp dụng chung cho toàn bộ chi nhánh."
          icon={<ReceiptText size={15} />}
          bodyClassName="flex flex-1 flex-col justify-between gap-4"
        >
          <FormField
            label="Thời hạn đổi/trả hàng"
            htmlFor="orderReturnWindowDays"
            hint="Nhập 0 nếu không cho phép đổi/trả sau khi thanh toán."
          >
            <div className="relative flex items-center">
              <input
                id="orderReturnWindowDays"
                name="orderReturnWindowDays"
                type="number"
                min={0}
                step={1}
                value={formData.orderReturnWindowDays}
                onChange={handleTextChange}
                disabled={isDisabled}
                className={cn(uiInputClass, 'pr-14 tabular-nums')}
              />
              <span className="text-foreground-muted pointer-events-none absolute right-3 text-xs font-medium">
                ngày
              </span>
            </div>
          </FormField>

          <div className="grid grid-cols-2 gap-2">
            <SummaryItem
              label="Chính sách hiện tại"
              value={returnDays > 0 ? `Đổi trả ${returnDays} ngày` : 'Không đổi trả'}
            />
            <SummaryItem
              label="Kho lưu trữ"
              value={formData.storageProvider === 'GOOGLE_DRIVE' ? 'Google Drive' : 'Server Local'}
            />
            <SummaryItem
              label="Google Login"
              value={formData.googleAuthEnabled ? 'Đang bật' : 'Đang tắt'}
            />
            <SummaryItem
              label="Google Drive"
              value={
                formData.googleDriveEnabled
                  ? hasGoogleDriveCredential
                    ? 'Đã kết nối'
                    : 'Chưa kết nối'
                  : 'Đang tắt'
              }
            />
          </div>
        </FormSection>
      </FormGrid>

      {/* Row 2: Google Integrations — 3-Column Scannable Strip */}
      <div className="space-y-2.5">
        <div className="px-0.5">
          <h2 className="text-foreground-base text-[14px] font-semibold">
            Tích hợp Google & Lưu trữ đám mây
          </h2>
          <p className="text-foreground-muted text-[12px]">
            Quản lý định danh OAuth, đăng nhập nhân sự và kho ảnh Google Drive trên cùng một hàng.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-3">
          {/* Card 1: Google OAuth Client */}
          <article className="border-border bg-background-secondary flex flex-col justify-between gap-3 rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
                    <KeyRound size={14} />
                  </div>
                  <div>
                    <h3 className="text-foreground-base text-[13.5px] font-semibold">
                      Google OAuth Client
                    </h3>
                    <p className="text-foreground-muted text-[11.5px]">
                      Credential dùng chung cho Login & Drive.
                    </p>
                  </div>
                </div>
                {integrationBadges.googleAuthSecret ? (
                  <span className="badge-success">Đã cấu hình</span>
                ) : hasGoogleAuthDraftSecret ? (
                  <span className="badge-info">Chưa lưu</span>
                ) : (
                  <span className="badge-warning">Thiếu key</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <SummaryItem label="Client ID" value={formData.googleAuthClientId || 'Chưa nhập'} />
                <SummaryItem
                  label="Secret"
                  value={
                    integrationBadges.googleAuthSecret
                      ? 'Đã lưu trong DB'
                      : hasGoogleAuthDraftSecret
                        ? 'Chưa lưu'
                        : 'Chưa có'
                  }
                />
              </div>
            </div>

            <div className="border-border flex items-center justify-between border-t pt-2.5">
              <span className="text-foreground-muted text-[11.5px]">
                Redirect: Login, Link, Drive
              </span>
              <button
                type="button"
                onClick={() => setShowGoogleOAuthConfig((v) => !v)}
                className={cn(uiButtonSecondaryClass, 'h-8 px-2.5 text-xs')}
              >
                <Settings size={13} />
                Cấu hình
                <ChevronDown
                  size={13}
                  className={cn('transition-transform', showGoogleOAuthConfig && 'rotate-180')}
                />
              </button>
            </div>
          </article>

          {/* Card 2: Google Login */}
          <article className="border-border bg-background-secondary flex flex-col justify-between gap-3 rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
                    <KeyRound size={14} />
                  </div>
                  <div>
                    <h3 className="text-foreground-base text-[13.5px] font-semibold">
                      Google Login
                    </h3>
                    <p className="text-foreground-muted text-[11.5px]">
                      Đăng nhập 1 chạm bằng email nhân sự.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={formData.googleAuthEnabled}
                  name="googleAuthEnabled"
                  onChange={handleToggleChange}
                  disabled={isDisabled}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <SummaryItem
                  label="Trạng thái"
                  value={
                    formData.googleAuthEnabled
                      ? hasSavedGoogleOAuthClient
                        ? 'Đang bật'
                        : 'Thiếu OAuth Client'
                      : 'Đang tắt'
                  }
                />
                <SummaryItem
                  label="Domain cho phép"
                  value={formData.googleAuthAllowedDomain || 'Tất cả domain'}
                />
              </div>
            </div>

            <div className="border-border flex items-center justify-between border-t pt-2.5">
              <span className="text-foreground-muted text-[11.5px]">
                {formData.googleAuthEnabled ? 'Áp dụng tại /login' : 'Bật công tắc để cấu hình'}
              </span>
              {formData.googleAuthEnabled ? (
                <button
                  type="button"
                  onClick={() => setShowGoogleAuthConfig((v) => !v)}
                  className={cn(uiButtonSecondaryClass, 'h-8 px-2.5 text-xs')}
                >
                  <Settings size={13} />
                  Cấu hình
                  <ChevronDown
                    size={13}
                    className={cn('transition-transform', showGoogleAuthConfig && 'rotate-180')}
                  />
                </button>
              ) : null}
            </div>
          </article>

          {/* Card 3: Google Drive */}
          <article className="border-border bg-background-secondary flex flex-col justify-between gap-3 rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
                    <Cloud size={14} />
                  </div>
                  <div>
                    <h3 className="text-foreground-base text-[13.5px] font-semibold">
                      Google Drive Storage
                    </h3>
                    <p className="text-foreground-muted text-[11.5px]">
                      Lưu ảnh & file lên Drive, DB chỉ giữ link.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={formData.googleDriveEnabled}
                  name="googleDriveEnabled"
                  onChange={handleToggleChange}
                  disabled={isDisabled}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <SummaryItem label="Tài khoản" value={googleDriveAccountLabel} />
                <SummaryItem
                  label="Root folder"
                  value={formData.googleDriveRootFolderId || 'Chưa nhập'}
                />
              </div>
            </div>

            <div className="border-border flex items-center justify-between gap-2 border-t pt-2.5">
              {formData.googleDriveEnabled ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowGoogleDriveConfig((v) => !v)}
                    className={cn(uiButtonSecondaryClass, 'h-8 px-2.5 text-xs')}
                  >
                    <Settings size={13} />
                    Cấu hình
                    <ChevronDown
                      size={13}
                      className={cn('transition-transform', showGoogleDriveConfig && 'rotate-180')}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => testConnectionMutation.mutate()}
                    disabled={isDisabled || testConnectionMutation.isPending}
                    className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-xs')}
                  >
                    {testConnectionMutation.isPending ? (
                      <RefreshCw size={13} className="animate-spin" />
                    ) : (
                      <Cloud size={13} />
                    )}
                    Kiểm tra
                  </button>
                </>
              ) : (
                <span className="text-foreground-muted text-[11.5px]">
                  Đang dùng lưu trữ cục bộ (Local)
                </span>
              )}
            </div>
          </article>
        </div>

        {/* Expanded Panel: Google OAuth Client */}
        {showGoogleOAuthConfig ? (
          <FormSection
            title="Chi tiết Google OAuth Client"
            description="Thông số Web Application Client từ Google Cloud Console."
            icon={<KeyRound size={15} />}
          >
            <FormGrid cols={2}>
              <FormField label="Google OAuth Client ID">
                <input
                  name="googleAuthClientId"
                  value={formData.googleAuthClientId}
                  onChange={handleTextChange}
                  placeholder="1507...apps.googleusercontent.com"
                  disabled={isDisabled}
                  className={uiInputClass}
                />
              </FormField>
              <FormField label="Google OAuth Client Secret">
                <input
                  type="password"
                  name="googleAuthClientSecret"
                  value={formData.googleAuthClientSecret}
                  onChange={handleTextChange}
                  placeholder={
                    integrationBadges.googleAuthSecret
                      ? 'Đã lưu secret. Nhập để thay mới.'
                      : 'Nhập client secret'
                  }
                  disabled={isDisabled}
                  className={uiInputClass}
                />
              </FormField>
              <CopyableReadonlyField
                label="Authorized JavaScript origin"
                value={googleAuthStatusQuery.data?.webAppBaseUrl || ''}
                onCopy={() =>
                  handleCopy(googleAuthStatusQuery.data?.webAppBaseUrl || '', 'JavaScript origin')
                }
              />
              <CopyableReadonlyField
                label="Google Login redirect URI"
                value={googleAuthStatusQuery.data?.callbackUrl || ''}
                onCopy={() =>
                  handleCopy(
                    googleAuthStatusQuery.data?.callbackUrl || '',
                    'Google Login redirect URI',
                  )
                }
              />
              <CopyableReadonlyField
                label="Google Link redirect URI"
                value={googleAuthStatusQuery.data?.linkCallbackUrl || ''}
                onCopy={() =>
                  handleCopy(
                    googleAuthStatusQuery.data?.linkCallbackUrl || '',
                    'Google Link redirect URI',
                  )
                }
              />
              <CopyableReadonlyField
                label="Google Drive redirect URI"
                value={driveOAuthCallbackUrl}
                onCopy={() => handleCopy(driveOAuthCallbackUrl, 'Google Drive redirect URI')}
              />
            </FormGrid>

            <div className="border-border bg-background-base text-foreground-muted mt-3 rounded-lg border p-3 text-xs">
              <p className="text-foreground-base font-semibold">Lưu ý cấu hình Google Cloud</p>
              <p className="mt-1">
                1. OAuth Client loại Web application · 2. Thêm Authorized JavaScript origin và 3
                redirect URI ở trên · 3. Nếu dùng Drive, thêm scope{' '}
                <code className="bg-background-tertiary text-foreground-base rounded px-1 py-0.5">
                  https://www.googleapis.com/auth/drive
                </code>
                .
              </p>
            </div>
          </FormSection>
        ) : null}

        {/* Expanded Panel: Google Login */}
        {formData.googleAuthEnabled && showGoogleAuthConfig ? (
          <FormSection
            title="Chi tiết Google Login"
            description="Giới hạn tên miền email nhân sự được phép đăng nhập."
            icon={<KeyRound size={15} />}
          >
            <FormGrid cols={2}>
              <FormField
                label="Domain email được phép"
                hint="Chỉ nhập domain email, không nhập URL app. Ví dụ: petshophanoi.com."
              >
                <input
                  name="googleAuthAllowedDomain"
                  value={formData.googleAuthAllowedDomain}
                  onChange={handleTextChange}
                  placeholder="petshophanoi.com"
                  disabled={isDisabled}
                  className={uiInputClass}
                />
              </FormField>
            </FormGrid>
          </FormSection>
        ) : null}

        {/* Expanded Panel: Google Drive */}
        {formData.googleDriveEnabled && showGoogleDriveConfig ? (
          <FormSection
            title="Chi tiết Google Drive & Lưu trữ"
            description="Chọn nơi lưu trữ mặc định, phương thức xác thực và ID thư mục Drive."
            icon={<Cloud size={15} />}
            bodyClassName="space-y-4"
          >
            <FormGrid cols={2}>
              <FormField label="Nơi lưu trữ file">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData((c) => ({ ...c, storageProvider: 'LOCAL' }))}
                    disabled={isDisabled}
                    className={cn(
                      'rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition-colors disabled:opacity-60',
                      formData.storageProvider === 'LOCAL'
                        ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300 font-semibold'
                        : 'border-input-border bg-background-base text-foreground-base hover:bg-background-tertiary',
                    )}
                  >
                    Server (Local)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData((c) => ({ ...c, storageProvider: 'GOOGLE_DRIVE' }))}
                    disabled={isDisabled}
                    className={cn(
                      'rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition-colors disabled:opacity-60',
                      formData.storageProvider === 'GOOGLE_DRIVE'
                        ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300 font-semibold'
                        : 'border-input-border bg-background-base text-foreground-base hover:bg-background-tertiary',
                    )}
                  >
                    Google Drive
                  </button>
                </div>
              </FormField>

              {formData.storageProvider === 'GOOGLE_DRIVE' ? (
                <FormField label="Kiểu kết nối Google Drive">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData((c) => ({ ...c, googleDriveAuthMode: 'OAUTH' }))}
                      disabled={isDisabled}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition-colors disabled:opacity-60',
                        formData.googleDriveAuthMode === 'OAUTH'
                          ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300 font-semibold'
                          : 'border-input-border bg-background-base text-foreground-base hover:bg-background-tertiary',
                      )}
                    >
                      Tài khoản Google
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((c) => ({ ...c, googleDriveAuthMode: 'SERVICE_ACCOUNT' }))
                      }
                      disabled={isDisabled}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition-colors disabled:opacity-60',
                        formData.googleDriveAuthMode === 'SERVICE_ACCOUNT'
                          ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300 font-semibold'
                          : 'border-input-border bg-background-base text-foreground-base hover:bg-background-tertiary',
                      )}
                    >
                      Service Account
                    </button>
                  </div>
                </FormField>
              ) : null}
            </FormGrid>

            {formData.googleDriveAuthMode === 'OAUTH' ? (
              <div className="border-primary-500/25 bg-primary-500/5 rounded-xl border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-foreground-base text-[13px] font-semibold">
                      Tài khoản Google Drive
                    </p>
                    <p className="text-foreground-muted mt-0.5 text-xs">
                      {integrationBadges.googleDriveOAuth
                        ? `Đã kết nối: ${formData.googleDriveOAuthEmail || formData.googleDriveClientEmail || 'Google account'}`
                        : 'Chưa kết nối tài khoản Google Drive.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDriveOAuthConnect}
                      disabled={isDisabled || !hasSavedGoogleOAuthClient}
                      className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-xs')}
                    >
                      <Cloud size={13} />
                      {integrationBadges.googleDriveOAuth ? 'Kết nối lại' : 'Kết nối Google Drive'}
                    </button>
                    {integrationBadges.googleDriveOAuth ? (
                      <button
                        type="button"
                        onClick={() => disconnectDriveOAuthMutation.mutate()}
                        disabled={isDisabled || disconnectDriveOAuthMutation.isPending}
                        className={cn(uiButtonSecondaryClass, 'h-8 px-3 text-xs')}
                      >
                        {disconnectDriveOAuthMutation.isPending ? (
                          <RefreshCw size={13} className="animate-spin" />
                        ) : null}
                        Ngắt kết nối
                      </button>
                    ) : null}
                  </div>
                </div>
                {!hasSavedGoogleOAuthClient ? (
                  <p className="mt-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                    Cần lưu Google OAuth Client ID/Secret ở mục Google OAuth Client trước khi kết
                    nối Drive.
                  </p>
                ) : null}
                <details className="border-border bg-background-secondary text-foreground-muted mt-3 rounded-lg border p-3 text-xs">
                  <summary className="text-foreground-base cursor-pointer select-none font-semibold">
                    Hướng dẫn tích hợp tài khoản Google cá nhân
                  </summary>
                  <ol className="mt-2.5 list-decimal space-y-1.5 pl-4">
                    <li>
                      Cấu hình Client ID và Client Secret trong mục Google OAuth Client rồi bấm lưu.
                    </li>
                    <li>
                      Trong{' '}
                      <a
                        href="https://console.cloud.google.com/apis/credentials/consent"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-600 dark:text-primary-400 inline-flex items-center gap-1 font-semibold underline"
                      >
                        OAuth consent screen
                        <ExternalLink size={11} />
                      </a>
                      , thêm scope{' '}
                      <code className="bg-background-tertiary text-foreground-base rounded px-1 py-0.5">
                        https://www.googleapis.com/auth/drive
                      </code>
                      .
                    </li>
                    <li>
                      Thêm redirect URI{' '}
                      <code className="bg-background-tertiary text-foreground-base rounded px-1 py-0.5">
                        {driveOAuthCallbackUrl}
                      </code>{' '}
                      vào OAuth Client rồi bấm Kết nối Google Drive.
                    </li>
                  </ol>
                </details>
              </div>
            ) : (
              <details className="border-border bg-background-base text-foreground-muted rounded-lg border p-3 text-xs">
                <summary className="text-foreground-base cursor-pointer select-none font-semibold">
                  Hướng dẫn kết nối Service Account
                </summary>
                <ol className="mt-2.5 list-decimal space-y-1.5 pl-4">
                  <li>
                    Tạo Service Account và tải key JSON tại Google Cloud Console, bật Google Drive
                    API.
                  </li>
                  <li>
                    Share thư mục Drive cho email service account{' '}
                    {formData.googleDriveClientEmail ? (
                      <code className="bg-primary-500/10 text-primary-700 dark:text-primary-300 rounded px-1 py-0.5">
                        {formData.googleDriveClientEmail}
                      </code>
                    ) : (
                      '(hiển thị sau khi lưu JSON)'
                    )}{' '}
                    với quyền Editor.
                  </li>
                  <li>
                    Copy Folder ID từ URL Drive và dán vào ô ID thư mục bên dưới, sau đó Lưu và Kiểm
                    tra kết nối.
                  </li>
                </ol>
              </details>
            )}

            {driveTestError ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3.5 text-xs">
                <div className="flex items-start gap-2">
                  <AlertCircle size={15} className="mt-0.5 shrink-0 text-red-500" />
                  <div className="space-y-1">
                    <p className="font-semibold text-red-600 dark:text-red-400">Kết nối thất bại</p>
                    <p className="text-foreground-secondary">{driveTestError}</p>
                  </div>
                </div>
              </div>
            ) : null}

            <FormGrid cols={2}>
              <FormField label="ID thư mục Google Drive" required className="md:col-span-2">
                <input
                  name="googleDriveRootFolderId"
                  value={formData.googleDriveRootFolderId}
                  onChange={handleTextChange}
                  placeholder="Dán Folder ID từ URL Drive: /folders/FOLDER_ID"
                  disabled={isDisabled}
                  className={uiInputClass}
                />
              </FormField>

              {formData.googleDriveAuthMode === 'SERVICE_ACCOUNT' ? (
                <FormField
                  label="Service Account JSON"
                  required
                  hint="JSON được mã hóa trong DB (cần env APP_SECRET_ENCRYPTION_KEY)."
                  className="md:col-span-2"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <label
                      className={cn(
                        uiButtonSecondaryClass,
                        'h-8 px-3 text-xs',
                        !canUpdateSettings && 'pointer-events-none opacity-55',
                      )}
                    >
                      <Upload size={13} />
                      Chọn file .json
                      <input
                        type="file"
                        className="hidden"
                        accept=".json,application/json"
                        disabled={!canUpdateSettings}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            const content = ev.target?.result as string;
                            setFormData((cur) => ({
                              ...cur,
                              googleDriveServiceAccountJson: content,
                            }));
                          };
                          reader.readAsText(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {integrationBadges.googleDriveSecret ? (
                      <span className="badge-success">
                        <CheckCircle2 size={12} />
                        Đã lưu JSON
                      </span>
                    ) : null}
                  </div>
                  <textarea
                    name="googleDriveServiceAccountJson"
                    value={formData.googleDriveServiceAccountJson}
                    onChange={handleTextChange}
                    placeholder={
                      integrationBadges.googleDriveSecret
                        ? 'Đã lưu service account. Chọn file mới để thay, hoặc bỏ trống để giữ nguyên.'
                        : 'Dán nội dung file JSON hoặc bấm "Chọn file .json" bên trên...'
                    }
                    disabled={isDisabled}
                    rows={4}
                    className={cn(uiTextareaClass, 'min-h-24 resize-y font-mono text-xs')}
                  />
                </FormField>
              ) : null}
            </FormGrid>

            <details className="border-border bg-background-base rounded-lg border">
              <summary className="text-foreground-secondary hover:text-foreground-base cursor-pointer select-none px-3.5 py-2.5 text-xs font-semibold">
                Cấu hình thư mục nâng cao (tùy chọn)
              </summary>
              <div className="border-border border-t p-3.5">
                <FormGrid cols={2}>
                  <FormField label="Image folder ID">
                    <input
                      name="googleDriveImageFolderId"
                      value={formData.googleDriveImageFolderId}
                      onChange={handleTextChange}
                      placeholder="Mặc định: dùng Root folder ID"
                      disabled={isDisabled}
                      className={uiInputClass}
                    />
                  </FormField>
                  <FormField label="Document folder ID">
                    <input
                      name="googleDriveDocumentFolderId"
                      value={formData.googleDriveDocumentFolderId}
                      onChange={handleTextChange}
                      placeholder="Mặc định: dùng Root folder ID"
                      disabled={isDisabled}
                      className={uiInputClass}
                    />
                  </FormField>
                  <FormField label="Backup folder ID">
                    <input
                      name="googleDriveBackupFolderId"
                      value={formData.googleDriveBackupFolderId}
                      onChange={handleTextChange}
                      placeholder="Mặc định: dùng Root folder ID"
                      disabled={isDisabled}
                      className={uiInputClass}
                    />
                  </FormField>
                  <FormField label="Shared Drive ID">
                    <input
                      name="googleDriveSharedDriveId"
                      value={formData.googleDriveSharedDriveId}
                      onChange={handleTextChange}
                      placeholder="Chỉ cần nếu dùng Shared Drive"
                      disabled={isDisabled}
                      className={uiInputClass}
                    />
                  </FormField>
                </FormGrid>
              </div>
            </details>
          </FormSection>
        ) : null}
      </div>

      {/* Sticky Bottom Action Bar */}
      <StickyActionBar
        isDirty={isDirty}
        isSaved={savedState}
        isSaving={isSaving}
        disabled={!canUpdateSettings}
        statusText={
          !canUpdateSettings
            ? 'Bạn đang ở chế độ chỉ xem'
            : savedState
              ? 'Đã lưu cấu hình cửa hàng'
              : isDirty
                ? 'Có thay đổi chưa lưu trong tab Cửa hàng'
                : 'Cấu hình đã đồng bộ với hệ thống'
        }
        onCancel={canUpdateSettings ? handleReset : undefined}
        onSave={canUpdateSettings ? handleSave : undefined}
      />
    </div>
  );
}

function CopyableReadonlyField({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: string;
  onCopy: () => void;
}) {
  return (
    <FormField label={label}>
      <div className="flex gap-1.5">
        <input value={value} readOnly className={cn(uiInputClass, 'font-mono text-xs')} />
        <button
          type="button"
          onClick={onCopy}
          className={cn(uiButtonSecondaryClass, 'shrink-0 px-3 text-xs')}
        >
          <Copy size={13} />
          Copy
        </button>
      </div>
    </FormField>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border bg-background-base min-w-0 rounded-lg border px-2.5 py-2">
      <p className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wide">
        {label}
      </p>
      <p className="text-foreground-base mt-0.5 truncate text-[12px] font-semibold" title={value}>
        {value}
      </p>
    </div>
  );
}

function ToggleSwitch({
  checked,
  name,
  onChange,
  disabled,
}: {
  checked: boolean;
  name: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  disabled: boolean;
}) {
  return (
    <label
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors',
        checked ? 'bg-primary-600' : 'bg-input-border',
        disabled && 'cursor-not-allowed opacity-55',
      )}
    >
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="sr-only"
      />
      <span
        className={cn(
          'shadow-xs absolute left-0.5 h-5 w-5 rounded-full bg-white transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </label>
  );
}
