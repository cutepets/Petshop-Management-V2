'use client';

import type { CSSProperties } from 'react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Script from 'next/script';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { API_URL } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { useAuthStore } from '@/stores/auth.store';

type GoogleAuthStatus = {
  enabled: boolean;
  configured: boolean;
  clientId: string | null;
  allowedDomain: string | null;
  webAppBaseUrl: string;
  callbackUrl: string;
};

type GoogleCodeResponse = {
  code?: string;
  error?: string;
};

type GoogleCodeClient = {
  requestCode: () => void;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initCodeClient: (config: {
            client_id: string;
            scope: string;
            ux_mode: 'popup';
            callback: (response: GoogleCodeResponse) => void;
            error_callback?: (error: unknown) => void;
          }) => GoogleCodeClient;
        };
      };
    };
  }
}

export function LoginForm() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isGoogleScriptReady, setIsGoogleScriptReady] = useState(false);
  const [isGooglePending, setIsGooglePending] = useState(false);
  const [googlePopupError, setGooglePopupError] = useState<string | null>(null);

  const { login, error, clearError, isLoading } = useAuthStore();
  const searchParams = useSearchParams();
  const redirect = searchParams.get('redirect') ?? '/dashboard';
  const googleError = searchParams.get('error');
  const googleMessage = searchParams.get('message');
  const googleStatusQuery = useQuery({
    queryKey: ['auth', 'google-status'],
    queryFn: async () => {
      const response = await fetch(`${API_URL}/api/auth/google/status`, {
        credentials: 'include',
      });
      const payload = await response.json();
      return (payload?.data ?? {
        enabled: false,
        configured: false,
        clientId: null,
        allowedDomain: null,
        webAppBaseUrl: '',
        callbackUrl: '',
      }) as GoogleAuthStatus;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const externalError = useMemo(() => {
    if (googleError !== 'google_auth_failed') {
      return null;
    }
    return googleMessage || 'Đăng nhập Google thất bại';
  }, [googleError, googleMessage]);

  const googleStatus = googleStatusQuery.data;
  const canUseGoogleLogin = Boolean(googleStatus?.enabled && googleStatus?.configured);
  const canUseGooglePopup = Boolean(
    canUseGoogleLogin && googleStatus?.clientId && isGoogleScriptReady,
  );
  const loading = isLoading || isGooglePending;
  const visibleError = error || externalError || googlePopupError;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    clearError();

    try {
      await login(username, password);
      toast.success('Đăng nhập thành công');
      window.location.href = redirect;
    } catch {
      // store handles the error message
    }
  };

  const startGoogleRedirectLogin = () => {
    const target = `${API_URL}/api/auth/google?redirect=${encodeURIComponent(redirect)}`;
    window.location.href = target;
  };

  const handleGoogleLogin = () => {
    setGooglePopupError(null);

    if (!googleStatus?.clientId || !window.google?.accounts?.oauth2) {
      startGoogleRedirectLogin();
      return;
    }

    setIsGooglePending(true);
    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: googleStatus.clientId,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: async (response) => {
        if (!response.code) {
          setIsGooglePending(false);
          setGooglePopupError(response.error || 'Google popup did not return a login code');
          return;
        }

        try {
          const result = await fetch(`${API_URL}/api/auth/google/code`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XmlHttpRequest',
            },
            body: JSON.stringify({
              code: response.code,
              redirect,
            }),
          });
          const payload = await result.json().catch(() => null);

          if (!result.ok || !payload?.success) {
            throw new Error(payload?.message || payload?.error || 'Google login failed');
          }

          toast.success('Đăng nhập Google thành công');
          window.location.href = payload.redirect || redirect;
        } catch (popupError: any) {
          setIsGooglePending(false);
          setGooglePopupError(popupError?.message || 'Google login failed');
        }
      },
      error_callback: (popupError) => {
        setIsGooglePending(false);
        setGooglePopupError(
          popupError instanceof Error ? popupError.message : 'Google popup was closed or blocked',
        );
      },
    });

    client.requestCode();
  };

  return (
    <>
      {canUseGoogleLogin ? (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => setIsGoogleScriptReady(true)}
          onError={() => {
            setIsGoogleScriptReady(false);
            setGooglePopupError(
              'Không tải được Google Identity script, có thể dùng redirect flow.',
            );
          }}
        />
      ) : null}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2 }}
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 420,
          borderRadius: 24,
          padding: 40,
        }}
      >
        <div
          style={{
            marginBottom: 32,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
          }}
        >
          <motion.div
            whileHover={{ scale: 1.05, rotate: 5 }}
            whileTap={{ scale: 0.95 }}
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background:
                'linear-gradient(135deg, var(--color-primary-500), var(--color-primary-700))',
              boxShadow: '0 8px 16px color-mix(in srgb, var(--color-primary-500) 40%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 26,
              marginBottom: 20,
            }}
          >
            P
          </motion.div>
          <h1
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: 'var(--color-foreground-base)',
              marginBottom: 0,
              letterSpacing: '-0.02em',
            }}
          >
            Đăng nhập
          </h1>
        </div>

        {visibleError && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
              background: 'color-mix(in srgb, var(--color-error) 10%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-error) 20%, transparent)',
              borderRadius: 12,
              padding: '12px 16px',
              marginBottom: 24,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
            role="alert"
          >
            <span style={{ fontSize: 16 }}>!</span>
            <span style={{ color: 'var(--color-error)', fontSize: 14, fontWeight: 500 }}>
              {visibleError}
            </span>
          </motion.div>
        )}

        {googleStatusQuery.isLoading ? (
          <div className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-border/60 bg-background-base px-4 py-3 text-sm text-foreground-muted">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-border/60 border-t-foreground-muted" />
            Đang tải Google login...
          </div>
        ) : canUseGoogleLogin ? (
          <>
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="mb-2 flex w-full items-center justify-center gap-3 rounded-xl border border-border/60 bg-background-base px-4 py-3 text-sm font-semibold text-foreground-base transition-colors hover:bg-background-elevated disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="text-base">G</span>
              {isGooglePending
                ? 'Đang mở Google...'
                : canUseGooglePopup
                  ? 'Đăng nhập với Google'
                  : 'Đăng nhập với Google (redirect)'}
            </button>
            <button
              type="button"
              onClick={startGoogleRedirectLogin}
              disabled={loading}
              className="mb-4 w-full text-center text-xs font-medium text-foreground-muted underline-offset-4 transition-colors hover:text-foreground-base hover:underline disabled:cursor-not-allowed disabled:opacity-60"
            >
              Dùng redirect flow nếu popup bị chặn
            </button>
          </>
        ) : (
          <div className="mb-4 rounded-xl border border-border/60 bg-background-base px-4 py-3 text-sm text-foreground-muted">
            Đăng nhập Google hiện chưa sẵn sàng.
            {googleStatus?.enabled && !googleStatus?.configured ? (
              <span className="mt-1 block">
                Admin cần hoàn tất client ID, client secret và redirect URI.
              </span>
            ) : null}
            {googleStatus?.allowedDomain ? (
              <span className="mt-1 block">Domain được phép: {googleStatus.allowedDomain}</span>
            ) : null}
          </div>
        )}

        <div className="mb-4 flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-foreground-muted">
          <span className="h-px flex-1 bg-border/50" />
          <span>Nội bộ</span>
          <span className="h-px flex-1 bg-border/50" />
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div style={{ marginBottom: 20 }}>
            <label
              htmlFor="username"
              style={{
                display: 'block',
                fontSize: 14,
                fontWeight: 600,
                color: 'var(--color-foreground-secondary)',
                marginBottom: 8,
              }}
            >
              Tên đăng nhập hoặc SĐT
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Nhập tên đăng nhập hoặc SĐT"
              autoComplete="username"
              required
              disabled={loading}
              style={inputStyle(loading)}
            />
          </div>

          <div style={{ marginBottom: 32 }}>
            <label
              htmlFor="password"
              style={{
                display: 'block',
                fontSize: 14,
                fontWeight: 600,
                color: 'var(--color-foreground-secondary)',
                marginBottom: 8,
              }}
            >
              Mật khẩu
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Nhập mật khẩu"
                autoComplete="current-password"
                required
                disabled={loading}
                style={{ ...inputStyle(loading), padding: '12px 48px 12px 16px' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--color-foreground-muted)',
                  fontSize: 16,
                  lineHeight: 1,
                  padding: 4,
                }}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !username || !password}
            className={!username || !password || loading ? '' : 'liquid-button'}
            style={{
              width: '100%',
              padding: '14px',
              background:
                loading || !username || !password
                  ? 'color-mix(in srgb, var(--color-primary-500) 40%, var(--color-background-tertiary))'
                  : undefined,
              color: 'white',
              border: 'none',
              borderRadius: 14,
              fontSize: 15,
              fontWeight: 700,
              cursor: loading || !username || !password ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            {loading ? (
              <>
                <span
                  style={{
                    width: 18,
                    height: 18,
                    border: '2.5px solid rgba(255,255,255,0.4)',
                    borderTopColor: 'white',
                    borderRadius: '50%',
                    display: 'inline-block',
                  }}
                  className="animate-spin"
                />
                Đang đăng nhập...
              </>
            ) : (
              'Đăng nhập hệ thống'
            )}
          </button>
        </form>

        {process.env.NODE_ENV === 'development' && (
          <div
            style={{
              marginTop: 32,
              padding: '14px 16px',
              background: 'color-mix(in srgb, var(--color-info) 5%, transparent)',
              border: '1px solid color-mix(in srgb, var(--color-info) 20%, transparent)',
              borderRadius: 12,
              fontSize: 13,
              color: 'var(--color-info)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span className="text-xl">DEV</span>
            <div>
              <strong>Dev accounts:</strong> <br />
              admin / Admin@123 - staff01 / Staff@123
            </div>
          </div>
        )}
      </motion.div>
    </>
  );
}

function inputStyle(loading: boolean): CSSProperties {
  return {
    width: '100%',
    padding: '12px 16px',
    border: '1.5px solid var(--color-border)',
    borderRadius: 12,
    fontSize: 15,
    outline: 'none',
    transition: 'all 0.2s',
    color: 'var(--color-foreground-base)',
    background: loading ? 'var(--color-background-tertiary)' : 'var(--color-background-base)',
    boxShadow: '0 2px 4px rgba(0,0,0,0.02) inset',
  };
}
